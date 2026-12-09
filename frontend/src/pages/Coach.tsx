import { useEffect, useMemo, useRef, useState } from "react";
import { MarkdownText } from "../components/ui/MarkdownText";
import type { TFunction } from "i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useBlocker, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { listen } from "@tauri-apps/api/event";
import {
  AlertTriangle,
  Bot,
  Check,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Pencil,
  History,
  Loader2,
  Plus,
  Save,
  Send,
  Settings2,
  Square,
  Trash2,
  User,
  Wrench,
} from "lucide-react";
import { ipc } from "../lib/ipc";
import { queryKeys } from "../lib/queryKeys";
import type {
  CoachConversation,
  CoachDelta,
  CoachDone,
  CoachError,
  CoachMessage,
  Team,
} from "../lib/types";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { SearchSelect } from "../components/ui/SearchSelect";
import { SegmentedControl } from "../components/ui/FormControls";
import { TeamRoster } from "../components/coach/TeamRoster";
import { useTeamBuilder } from "../stores/teamBuilderStore";
import { conversationTeamAction, latestConversationTeam } from "../lib/coach/conversationTeam";
import { useCoachToolStore, type ToolStep } from "../stores/coachToolStore";
import { turnToolsBefore, type TurnTool } from "../lib/coach/turnTools";
import { useUiStore } from "../stores/uiStore";
import { useCoachHandoffStore } from "../stores/coachHandoffStore";
import { formatLabel } from "../lib/labels";
import { cn } from "../lib/cn";
import {
  formatCompactNumber,
  parseCoachMessageUsage,
} from "../lib/coachStats";
import { CoachUsageBars } from "../components/coach/CoachUsageBars";



const EFFORT_KEYS: Record<string, string> = {
  minimal: "coach.effort_minimal",
  low: "coach.effort_low",
  medium: "coach.effort_medium",
  high: "coach.effort_high",
  max: "coach.effort_max",
  none: "coach.effort_none",
};

function toolLabel(t: TFunction, name: string): string {
  return t(`coach.tools.${name}`, { defaultValue: name.replaceAll("_", " ") });
}

function FreeBadge({ label }: { label: string }) {
  return (
    <span
      className="shrink-0 rounded-full px-1.5 py-px text-[9px] font-bold uppercase tracking-wide"
      style={{
        backgroundColor: "color-mix(in srgb, var(--success) 18%, transparent)",
        color: "var(--success)",
      }}
    >
      {label}
    </span>
  );
}

function effortLabel(t: (key: string) => string, value: string): string {
  const key = EFFORT_KEYS[value];
  return key ? t(key) : value;
}

export function Coach() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const draft = useTeamBuilder((s) => s.team);
  const resetDraft = useTeamBuilder((s) => s.reset);
  const coachMode = useUiStore((s) => s.coachMode);
  const setCoachMode = useUiStore((s) => s.setCoachMode);
  const handoff = useCoachHandoffStore((s) => s.handoff);
  const consumeHandoff = useCoachHandoffStore((s) => s.consume);

  const [activeId, setActiveId] = useState<string | null>(null);
  /** User message being edited: sending replaces it and what followed. */
  const [editing, setEditing] = useState<CoachMessage | null>(null);
  const [teamCollapsed, setTeamCollapsed] = useState(false);
  const [input, setInput] = useState("");
  const [selectedTeamId, setSelectedTeamId] = useState<string>("draft");
  const [model, setModel] = useState("");
  const [effort, setEffort] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [streamContent, setStreamContent] = useState("");
  const [streamReasoning, setStreamReasoning] = useState("");
  const rawSteps = useCoachToolStore((s) => s.steps);
  const clearToolSteps = useCoachToolStore((s) => s.clear);
  const toolSteps = useMemo(
    () => rawSteps.map((step) => ({ ...step, label: toolLabel(t, step.name) })),
    [rawSteps, t],
  );
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CoachConversation | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [historyCollapsed, setHistoryCollapsed] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  const handoffStartedRef = useRef(false);
  const activeIdRef = useRef<string | null>(null);
  const busyRef = useRef(false);
  const startedAtRef = useRef<number | null>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  const status = useQuery({
    queryKey: queryKeys.coach.status,
    queryFn: () => ipc.coachStatus(),
  });
  const usage = useQuery({
    queryKey: queryKeys.coach.usage(status.data?.provider ?? ""),
    queryFn: () => ipc.coachUsage(),
    enabled:
      status.data?.has_key === true &&
      Boolean(
        status.data.providers.find(
          (provider) => provider.id === status.data?.provider,
        )?.usage_url,
      ),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const models = useQuery({
    queryKey: [...queryKeys.coach.models, status.data?.provider ?? ""],
    queryFn: () => ipc.coachModels(),
    enabled: status.data?.has_key === true,
    staleTime: 60 * 60 * 1000,
  });
  const conversations = useQuery({
    queryKey: queryKeys.coach.conversations,
    queryFn: () => ipc.coachListConversations(),
  });
  const teams = useQuery({
    queryKey: queryKeys.teams.list,
    queryFn: () => ipc.listTeams(),
  });
  const detail = useQuery({
    queryKey: queryKeys.coach.conversation(activeId ?? ""),
    queryFn: () => ipc.coachGetConversation(activeId as string),
    enabled: Boolean(activeId),
  });
  const pokedex = useQuery({
    queryKey: queryKeys.pokedex.all,
    queryFn: () => ipc.listPokemon(),
  });

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  // Leaving mid-answer stops it; ask first instead of cutting it silently.
  const leaveBlocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      busy && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    const element = chatScrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [detail.data?.messages, streamContent, streamReasoning, toolSteps, busy]);

  // Leaving the page must stop an in-flight generation. Otherwise it can stay
  // blocked on a frontend tool, and a later visit appends a second stream to
  // the same conversation.
  useEffect(() => {
    return () => {
      if (busyRef.current && activeIdRef.current) {
        void ipc.coachAbort(activeIdRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!activeId && conversations.data && conversations.data.length > 0) {
      setActiveId(conversations.data[0].id);
    }
  }, [activeId, conversations.data]);

  // Opening a conversation brings back the team it worked on (0.10.0).
  const restoredRef = useRef<string | null>(null);
  const [offeredTeam, setOfferedTeam] = useState<Team | null>(null);
  useEffect(() => {
    if (!activeId || busyRef.current || restoredRef.current === activeId) return;
    if (!conversations.data || !teams.data || detail.data?.conversation.id !== activeId) return;
    const conversation = conversations.data.find((entry) => entry.id === activeId);
    if (!conversation) return;
    restoredRef.current = activeId;
    setOfferedTeam(null);
    const action = conversationTeamAction(
      latestConversationTeam(conversation.team_json, detail.data.messages),
      useTeamBuilder.getState().team,
      teams.data,
    );
    if (action.kind === "select") setSelectedTeamId(String(action.id));
    if (action.kind === "load") {
      useTeamBuilder.getState().setTeam(action.team);
      setSelectedTeamId("draft");
    }
    if (action.kind === "offer") setOfferedTeam(action.team);
  }, [activeId, conversations.data, teams.data, detail.data]);

  // The backend persists model/effort per provider; hydrate the picker with
  // that value, never with the first catalog entry unless it is really gone.
  useEffect(() => {
    if (!status.data) return;
    setModel(status.data.model ?? "");
    setEffort(status.data.effort ?? null);
  }, [status.data?.provider, status.data?.model, status.data?.effort]);

  useEffect(() => {
    // Wait for the saved preference: the model list often arrives first, and
    // treating the still-empty `model` as "missing" saved the first model of
    // the catalog over the user's choice on every visit.
    if (!status.data || !models.data || models.data.length === 0) return;
    const saved = model || status.data.model || "";
    const current = models.data.find((entry) => entry.id === saved);
    if (!current) {
      // Not offered right now (catalog change, provider hiccup): show the
      // first one but keep the saved choice until the user picks another.
      const first = models.data[0];
      setModel(first.id);
      setEffort(first.efforts[0] ?? null);
      return;
    }
    if (current.id !== model) setModel(current.id);
    // Only the saved model's effort is repaired in storage; a stand-in shown
    // while the saved one is unavailable never overwrites the preference.
    const persist = (next: string | null) => {
      if (current.id !== status.data?.model) return;
      void ipc
        .coachSetPreference(current.id, next)
        .then(() => qc.invalidateQueries({ queryKey: queryKeys.coach.status }))
        .catch(() => {});
    };
    if (current.efforts.length === 0) {
      if (effort !== null) {
        setEffort(null);
        persist(null);
      }
      return;
    }
    if (!effort || !current.efforts.includes(effort)) {
      const next = current.efforts[0] ?? null;
      setEffort(next);
      persist(next);
    }
  }, [models.data, model, effort, qc, status.data]);

  useEffect(() => {
    if (!status.data?.provider) return;
    void qc.invalidateQueries({ queryKey: queryKeys.coach.models });
    void qc.invalidateQueries({ queryKey: queryKeys.coach.usageAll });
  }, [qc, status.data?.provider]);

  // One listener set for the whole page. Re-subscribing per conversation can
  // lose the first SSE events when the conversation was just created.
  useEffect(() => {
    let disposed = false;
    const unlisteners: (() => void)[] = [];
    const register = async () => {
      const offs = await Promise.all([
        listen<CoachDelta>("coach:delta", (event) => {
          if (event.payload.conversation_id !== activeIdRef.current) return;
          if (event.payload.kind === "reasoning") {
            setStreamReasoning((current) => current + event.payload.text);
          } else {
            setStreamContent((current) => current + event.payload.text);
          }
        }),
        listen<CoachDone>("coach:done", (event) => {
          if (event.payload.conversation_id !== activeIdRef.current) return;
          busyRef.current = false;
          startedAtRef.current = null;
          setBusy(false);
          setStreamContent("");
          setStreamReasoning("");
          clearToolSteps();
          void qc.invalidateQueries({
            queryKey: queryKeys.coach.conversation(event.payload.conversation_id),
          });
          void qc.invalidateQueries({
            queryKey: queryKeys.coach.conversations,
          });
        }),
        listen<CoachError>("coach:error", (event) => {
          if (event.payload.conversation_id !== activeIdRef.current) return;
          busyRef.current = false;
          startedAtRef.current = null;
          setBusy(false);
          setError(event.payload.message);
        }),
      ]);
      if (disposed) {
        // The page unmounted while the listeners were being registered.
        for (const off of offs) off();
        return;
      }
      unlisteners.push(...offs);
    };
    void register();
    return () => {
      disposed = true;
      for (const off of unlisteners) off();
    };
  }, [qc]);

  const selectedModel = models.data?.find((entry) => entry.id === model);
  // Free models first, so a user without credit finds them at once.
  const sortedModels = useMemo(
    () =>
      [...(models.data ?? [])].sort(
        (a, b) => Number(b.free) - Number(a.free) || a.name.localeCompare(b.name),
      ),
    [models.data],
  );
  const efforts = selectedModel?.efforts ?? [];
  const savedTeams = teams.data ?? [];
  const draftCount = draft.members.filter((member) => member.species).length;
  const teamOptions = [
    { id: "draft", team: draft },
    ...savedTeams.map((team) => ({ id: String(team.id), team })),
  ];
  const selectedTeamOption =
    teamOptions.find((option) => option.id === selectedTeamId) ?? teamOptions[0];
  const selectedTeam = selectedTeamOption.team;

  // The Coach's update_team writes the draft: show it, not a saved team.
  useEffect(() => {
    if (busyRef.current) setSelectedTeamId("draft");
  }, [draft]);

  useEffect(() => {
    if (selectedTeamId !== "draft" || draftCount > 0 || savedTeams.length !== 1) {
      return;
    }
    setSelectedTeamId(String(savedTeams[0].id));
  }, [selectedTeamId, draftCount, savedTeams]);

  const savePreference = async (nextModel: string, nextEffort: string | null) => {
    setModel(nextModel);
    setEffort(nextEffort);
    try {
      await ipc.coachSetPreference(nextModel, nextEffort);
      void qc.invalidateQueries({ queryKey: queryKeys.coach.status });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const createConversation = async (): Promise<string | null> => {
    try {
      const conversation = await ipc.coachCreateConversation(
        JSON.stringify(selectedTeam),
      );
      activeIdRef.current = conversation.id;
      setActiveId(conversation.id);
      await qc.invalidateQueries({ queryKey: queryKeys.coach.conversations });
      return conversation.id;
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  };

  const send = async () => {
    if (!input.trim() || busy) return;
    if (!status.data?.has_key) {
      setError(t("coach.providers_hint"));
      return;
    }
    const sendModel = model || models.data?.[0]?.id || status.data?.model || "";
    if (!sendModel) {
      setError(t("coach.no_model"));
      return;
    }
    const content = input.trim();
    const edited = editing;
    setError(null);
    busyRef.current = true;
    startedAtRef.current = Date.now();
    setBusy(true);
    setStreamContent("");
    setStreamReasoning("");
    clearToolSteps();
    setInput("");
    let conversationId = activeId;
    if (!conversationId) {
      conversationId = await createConversation();
      if (!conversationId) {
        busyRef.current = false;
        setBusy(false);
        return;
      }
    }
    try {
      if (sendModel !== model) setModel(sendModel);
      if (edited && conversationId === edited.conversation_id) {
        await ipc.coachTruncate(conversationId, Number(edited.id));
        setEditing(null);
      }
      await ipc.coachSend(
        conversationId,
        content,
        sendModel,
        effort,
        coachMode,
        i18n.language,
      );
      void qc.invalidateQueries({
        queryKey: queryKeys.coach.conversation(conversationId),
      });
    } catch (e) {
      busyRef.current = false;
      setBusy(false);
      setError((e as Error).message);
    }
  };

  const abort = async () => {
    if (!activeId) return;
    busyRef.current = false;
    startedAtRef.current = null;
    await ipc.coachAbort(activeId);
    setBusy(false);
  };


  const messages = detail.data?.messages ?? [];
  const selectedConversation = (conversations.data ?? []).find(
    (conversation) => conversation.id === activeId,
  );

  useEffect(() => {
    if (!handoff || handoffStartedRef.current) return;
    // A handoff only fills the composer. The user reviews the prompt and
    // presses Send; nothing is created or sent behind their back.
    handoffStartedRef.current = true;
    setInput(handoff.prompt);
    consumeHandoff();
    handoffStartedRef.current = false;
  }, [consumeHandoff, handoff]);

  const clearTeam = () => {
    resetDraft();
    setSelectedTeamId("draft");
    setClearOpen(false);
  };

  return (
    <div className="flex flex-col gap-3 xl:h-[calc(100dvh-5.75rem)] xl:overflow-hidden">
      <header className="flex shrink-0 flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <Bot size={22} />
            {t("coach.title")}
          </h1>
          <p className="mt-1 max-w-[78ch] text-xs" style={{ color: "var(--text-muted)" }}>
            {t("coach.subtitle")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className="rounded-full border px-2 py-1 text-[9px] font-semibold"
            style={{
              borderColor: "color-mix(in srgb, var(--accent) 35%, transparent)",
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent)",
            }}
          >
            {status.data?.provider_name ?? t("coach.provider_opencode")}
          </span>
          <span
            className="rounded-full border px-2 py-1 text-[9px]"
            style={{ borderColor: "var(--border)", color: "var(--text-dim)" }}
          >
            {selectedModel?.name ?? (model || t("coach.no_model"))}
          </span>
          <button
            type="button"
            className="btn-ghost h-8 text-[10px]"
            onClick={() => navigate("/settings")}
          >
            <Settings2 size={11} className="mr-1" />
            {t("coach.providers_link")}
          </button>
        </div>
      </header>

      {status.data?.has_key && (
        <section className="card shrink-0 p-3">
          <div className="grid gap-3 md:grid-cols-3 md:items-start">
            <div className="min-w-0">
              <span
                className="mb-1 block text-[10px] font-semibold uppercase tracking-wide"
                style={{ color: "var(--text-dim)" }}
              >
                {t("coach.model")}
              </span>
              {models.data && models.data.length > 0 ? (
                <SearchSelect
                  value={selectedModel ?? null}
                  options={sortedModels}
                  onChange={(entry) => {
                    if (!entry) return;
                    const nextEffort = entry.efforts.includes(effort ?? "")
                      ? effort
                      : entry.efforts[0] ?? null;
                    void savePreference(entry.id, nextEffort);
                  }}
                  getOptionLabel={(entry) => entry.name}
                  getOptionKey={(entry) => entry.id}
                  pinSelected
                  renderOption={(entry) => (
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate">{entry.name}</span>
                      {entry.free && <FreeBadge label={t("coach.free")} />}
                    </span>
                  )}
                  allowClear={false}
                  triggerClassName="h-9"
                />
              ) : (
                <input
                  className="input h-9 w-full font-mono text-[11px]"
                  placeholder={t("coach.model_id")}
                  value={model}
                  onChange={(event) => setModel(event.target.value)}
                  onBlur={() => {
                    if (model.trim()) void savePreference(model.trim(), effort);
                  }}
                />
              )}
              <p className="mt-1 flex items-center gap-1.5 text-[9px]" style={{ color: "var(--text-dim)" }}>
                {selectedModel?.free && <FreeBadge label={t("coach.free")} />}
                <span>{selectedModel?.free ? t("coach.free_hint") : t("coach.model_hint")}</span>
              </p>
            </div>
            <div className="min-w-0">
              <span
                className="mb-1 block text-[10px] font-semibold uppercase tracking-wide"
                style={{ color: "var(--text-dim)" }}
              >
                {t("coach.effort")}
              </span>
              {efforts.length > 0 ? (
                <SearchSelect<string>
                  value={effort ?? efforts[0]}
                  options={efforts}
                  onChange={(value) => {
                    if (value) void savePreference(model, value);
                  }}
                  getOptionLabel={(value) => effortLabel(t, value)}
                  getOptionKey={(value) => value}
                  pinSelected
                  allowClear={false}
                  triggerClassName="h-9"
                />
              ) : (
                <div
                  className="flex h-9 items-center rounded-lg border px-3 text-[11px]"
                  style={{
                    borderColor: "var(--border)",
                    backgroundColor: "var(--bg-elev)",
                    color: "var(--text-dim)",
                  }}
                >
                  {t("coach.no_efforts")}
                </div>
              )}
            </div>
            <div className="min-w-0">
              <span
                className="mb-1 block text-[10px] font-semibold uppercase tracking-wide"
                style={{ color: "var(--text-dim)" }}
              >
                {t("coach.mode")}
              </span>
              <SegmentedControl
                value={coachMode}
                onChange={setCoachMode}
                options={[
                  { value: "plan", label: t("coach.mode_plan") },
                  { value: "build", label: t("coach.mode_build") },
                ]}
                fullWidth
              />
              <p className="mt-1 text-[9px]" style={{ color: "var(--text-dim)" }}>
                {coachMode === "build"
                  ? t("coach.mode_build_hint")
                  : t("coach.mode_plan_hint")}
              </p>
            </div>
          </div>
        </section>
      )}

      {status.data && !status.data.has_key && (
        <section className="card flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold" style={{ color: "var(--text)" }}>
              {t("coach.connect_title")}
            </h2>
            <p className="mt-0.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
              {t("coach.providers_hint")}
            </p>
          </div>
          <button
            type="button"
            className="btn-primary h-9 text-xs"
            onClick={() => navigate("/settings")}
          >
            <Settings2 size={13} className="mr-1" />
            {t("coach.providers_link")}
          </button>
        </section>
      )}

      {handoff && (
        <div
          className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-[11px]"
          style={{
            borderColor: "color-mix(in srgb, var(--accent) 35%, transparent)",
            backgroundColor: "var(--accent-soft)",
            color: "var(--text)",
          }}
        >
          <Bot size={13} style={{ color: "var(--accent)" }} />
          <span className="min-w-0 flex-1">
            {status.data?.has_key
              ? t("coach.handoff_ready")
              : t("coach.handoff_waiting")}
          </span>
          {!status.data?.has_key && (
            <button
              type="button"
              className="btn-ghost h-7 text-[10px]"
              onClick={() => navigate("/settings")}
            >
              {t("coach.providers_link")}
            </button>
          )}
        </div>
      )}

      {error && (
        <div
          className="rounded-lg border px-3 py-2 text-xs"
          style={{ borderColor: "var(--danger)", color: "var(--danger)" }}
        >
          {error}
        </div>
      )}

      <div
        className={cn(
          "grid min-h-0 grid-cols-1 gap-3 xl:flex-1",
          historyCollapsed
            ? "xl:grid-cols-[minmax(0,1fr)_380px]"
            : "xl:grid-cols-[200px_minmax(0,1fr)_380px]",
        )}
      >
        {!historyCollapsed && (
          <aside className="card flex max-h-56 min-h-0 flex-col p-0 lg:max-h-none xl:h-full">
            <div
              className="flex items-center gap-2 border-b px-3 py-2.5"
              style={{ borderColor: "var(--border)" }}
            >
              <History size={13} style={{ color: "var(--accent)" }} />
              <h2 className="text-[11px] font-semibold" style={{ color: "var(--text)" }}>
                {t("coach.history")}
              </h2>
              <span className="ml-auto text-[9px]" style={{ color: "var(--text-dim)" }}>
                {(conversations.data ?? []).length}
              </span>
              <button
                type="button"
                className="p-1"
                title={t("coach.hide_history")}
                aria-label={t("coach.hide_history")}
                style={{ color: "var(--text-dim)" }}
                onClick={() => setHistoryCollapsed(true)}
              >
                <ChevronLeft size={13} />
              </button>
            </div>
            <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2">
              {(conversations.data ?? []).map((conversation) => (
                <div
                  key={conversation.id}
                  className="flex items-center gap-1 rounded-md px-1.5 py-1.5"
                  style={{
                    backgroundColor:
                      conversation.id === activeId
                        ? "var(--accent-soft)"
                        : "transparent",
                  }}
                >
                  {renaming === conversation.id ? (
                    <input
                      autoFocus
                      className="input h-7 min-w-0 flex-1 text-[11px]"
                      value={renameValue}
                      onChange={(event) => setRenameValue(event.target.value)}
                      onBlur={() => {
                        if (renameValue.trim()) {
                          void ipc
                            .coachRenameConversation(
                              conversation.id,
                              renameValue.trim(),
                            )
                            .then(() =>
                              qc.invalidateQueries({
                                queryKey: queryKeys.coach.conversations,
                              }),
                            );
                        }
                        setRenaming(null);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") event.currentTarget.blur();
                        if (event.key === "Escape") setRenaming(null);
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      className="min-w-0 flex-1 truncate text-left text-[10.5px]"
                      style={{
                        color:
                          conversation.id === activeId
                            ? "var(--accent)"
                            : "var(--text)",
                      }}
                      onClick={() => setActiveId(conversation.id)}
                      onDoubleClick={() => {
                        setRenaming(conversation.id);
                        setRenameValue(conversation.title);
                      }}
                      title={conversation.title}
                    >
                      {conversation.title}
                    </button>
                  )}
                  <button
                    type="button"
                    className="p-1"
                    style={{ color: "var(--text-dim)" }}
                    onClick={() => setDeleteTarget(conversation)}
                    aria-label={t("common.delete")}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
              {(conversations.data ?? []).length === 0 && (
                <p className="px-2 py-2 text-[10px]" style={{ color: "var(--text-dim)" }}>
                  {t("coach.no_conversations")}
                </p>
              )}
            </div>
            <div className="border-t p-2" style={{ borderColor: "var(--border)" }}>
              <button
                type="button"
                className="btn-primary h-9 w-full text-xs"
                onClick={() => void createConversation()}
              >
                <Plus size={13} className="mr-1" />
                {t("coach.new_conversation")}
              </button>
            </div>
          </aside>
        )}

        <section className="card flex h-[70dvh] min-h-[34rem] flex-col p-0 xl:h-full xl:min-h-0">
          <div
            className="flex flex-wrap items-center gap-2 border-b px-4 py-3"
            style={{ borderColor: "var(--border)" }}
          >
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold" style={{ color: "var(--text)" }}>
                {selectedConversation?.title ?? t("coach.conversation")}
              </h2>
              <p className="text-[9px]" style={{ color: "var(--text-dim)" }}>
                {t("coach.streaming_hint")}
              </p>
            </div>
            <div className="ml-auto flex items-center gap-1.5">
              {historyCollapsed && (
                <>
                  <button
                    type="button"
                    className="btn-ghost h-9 text-xs"
                    onClick={() => setHistoryCollapsed(false)}
                  >
                    <History size={13} className="mr-1" />
                    {t("coach.history")} ({(conversations.data ?? []).length})
                  </button>
                  <button
                    type="button"
                    className="btn-primary h-9 text-xs"
                    onClick={() => void createConversation()}
                  >
                    <Plus size={13} className="mr-1" />
                    {t("coach.new_conversation")}
                  </button>
                </>
              )}
            </div>
          </div>

          <div
            ref={chatScrollRef}
            className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4"
          >
            {messages.length === 0 && !busy && (
              <div className="flex h-full flex-col items-center justify-center py-8 text-center">
                <Bot size={30} style={{ color: "var(--text-dim)" }} />
                <p className="mt-2 text-sm font-medium" style={{ color: "var(--text)" }}>
                  {t("coach.empty_title")}
                </p>
                <p className="mt-1 max-w-md text-[11px]" style={{ color: "var(--text-muted)" }}>
                  {t("coach.empty_hint")}
                </p>
                <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                  {[
                    t("coach.suggestion_meta"),
                    t("coach.suggestion_lab"),
                    t("coach.suggestion_team"),
                  ].map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      className="rounded-full border px-2.5 py-1 text-[10px] hover:text-[var(--text)]"
                      style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
                      onClick={() => setInput(suggestion)}
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((message, index) =>
              message.role === "tool" ? (
                <ToolResultMessage key={message.id} message={message} />
              ) : (
                <MessageBubble
                  key={message.id}
                  message={message}
                  modelName={
                    selectedConversation?.model ??
                    selectedModel?.name ??
                    model
                  }
                  turnTools={turnToolsBefore(messages, index)}
                  onEdit={
                    message.role === "user" && !busy
                      ? () => {
                          setEditing(message);
                          setInput(message.content);
                        }
                      : undefined
                  }
                />
              ),
            )}
            {busy && (
              <ThinkingPanel
                reasoning={streamReasoning}
                content={streamContent}
                steps={toolSteps}
                startedAt={startedAtRef.current}
                modelName={selectedModel?.name ?? model}
                effort={effort}
                mode={coachMode}
              />
            )}
          </div>

          <div className="border-t p-3" style={{ borderColor: "var(--border)" }}>
            {editing && (
              <div
                className="mb-2 flex items-center gap-2 rounded-md border px-2 py-1 text-[10px]"
                style={{ borderColor: "var(--accent)", color: "var(--accent)" }}
              >
                <Pencil size={11} />
                <span className="min-w-0 flex-1 truncate">{t("coach.editing_hint")}</span>
                <button
                  type="button"
                  className="font-semibold hover:underline"
                  onClick={() => {
                    setEditing(null);
                    setInput("");
                  }}
                >
                  {t("common.cancel")}
                </button>
              </div>
            )}
            <div className="flex items-end gap-2">
              <textarea
                className="input min-h-[2.8rem] flex-1 resize-none text-sm"
                rows={2}
                placeholder={
                  status.data?.has_key
                    ? t("coach.placeholder")
                    : t("coach.placeholder_no_key")
                }
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void send();
                  }
                }}
              />
              {busy ? (
                <button type="button" className="btn-ghost h-10" onClick={() => void abort()}>
                  <Square size={14} className="mr-1" />
                  {t("coach.stop")}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-primary h-10"
                  disabled={!input.trim() || !status.data?.has_key}
                  onClick={() => void send()}
                >
                  <Send size={14} className="mr-1" />
                  {t("coach.send")}
                </button>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[9px]" style={{ color: "var(--text-dim)" }}>
              <span>{t("coach.composer_hint")}</span>
              <span className="truncate">
                {selectedTeam.name || t("lab.draft_team")} ·{" "}
                {selectedTeam.members.filter((member) => member.species).length}/6
              </span>
            </div>
          </div>
        </section>

        <aside className="flex min-h-0 flex-col gap-3 xl:h-full">
          <section className="card flex min-h-0 flex-1 flex-col gap-2 p-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase" style={{ color: "var(--text-dim)" }}>
                {t("coach.team_draft")}
              </h2>
              <div className="flex items-center gap-1">
                <span className="text-[9px] tabular-nums" style={{ color: "var(--text-dim)" }}>
                  {selectedTeam.members.filter((member) => member.species).length}/6
                </span>
                <button
                  type="button"
                  className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[9px] font-semibold hover:bg-[var(--bg-elev-strong)]"
                  title={t("coach.open_builder")}
                  style={{ color: "var(--accent)" }}
                  onClick={() => {
                    useTeamBuilder.getState().setPendingImport(draft);
                    navigate("/team-builder");
                  }}
                >
                  {t("coach.open_builder_short")}
                  <ArrowUpRight size={11} />
                </button>
                <button
                  type="button"
                  className="p-1"
                  title={teamCollapsed ? t("feed.expand") : t("feed.collapse")}
                  aria-label={teamCollapsed ? t("feed.expand") : t("feed.collapse")}
                  aria-expanded={!teamCollapsed}
                  style={{ color: "var(--text-dim)" }}
                  onClick={() => setTeamCollapsed((value) => !value)}
                >
                  {teamCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                </button>
              </div>
            </div>
            {!teamCollapsed && (
              <>
            <SearchSelect
              value={selectedTeamOption}
              options={teamOptions}
              onChange={(option) => {
                if (option) setSelectedTeamId(option.id);
              }}
              getOptionLabel={(option) =>
                `${option.team.name || t("lab.draft_team")} · ${option.team.members.filter((member) => member.species).length}/6`
              }
              getOptionKey={(option) => option.id}
              allowClear={false}
              triggerClassName="h-9"
            />
            <div className="flex flex-wrap items-center gap-1 text-[9.5px]" style={{ color: "var(--text-dim)" }}>
              <span className="truncate font-semibold" style={{ color: "var(--text-muted)" }}>
                {selectedTeam.name || t("lab.draft_team")}
              </span>
              <span>·</span>
              <span>{formatLabel(t, selectedTeam.format)}</span>
              {selectedTeam.updated_at && (
                <>
                  <span>·</span>
                  <span>{new Date(selectedTeam.updated_at).toLocaleDateString()}</span>
                </>
              )}
            </div>
            {offeredTeam && (
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-[10px]"
                style={{ borderColor: "color-mix(in srgb, var(--accent) 45%, var(--border))", color: "var(--text-muted)" }}
                data-testid="coach-offered-team"
              >
                <span className="min-w-0 flex-1">
                  {t("coach.conversation_team_offer", { name: offeredTeam.name || t("coach.draft_name") })}
                </span>
                <button
                  type="button"
                  className="btn-primary h-7 px-2 text-[10px]"
                  onClick={() => {
                    useTeamBuilder.getState().setTeam(offeredTeam);
                    setSelectedTeamId("draft");
                    setOfferedTeam(null);
                  }}
                >
                  {t("coach.conversation_team_load")}
                </button>
              </div>
            )}
            <div className="min-h-0 flex-1 xl:overflow-y-auto xl:pr-0.5">
              <TeamRoster
                members={selectedTeam.members}
                buildMode={selectedTeam.build_mode}
                pokedex={pokedex.data ?? []}
              />
            </div>
            <p
              className="truncate text-[8.5px] leading-snug"
              style={{ color: "var(--text-dim)" }}
              title={t("coach.team_fixed_hint")}
            >
              {t("coach.team_fixed_hint")}
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                className="btn-ghost h-9 min-w-0 text-xs"
                disabled={!draft.members.some((member) => member.species)}
                onClick={() =>
                  void ipc
                    .saveTeam({
                      ...draft,
                      name: draft.name || t("coach.draft_name"),
                    })
                    .then((savedId) => {
                      setError(null);
                      if (activeId) {
                        void ipc
                          .coachSetConversationTeam(
                            activeId,
                            JSON.stringify({ ...draft, id: savedId, name: draft.name || t("coach.draft_name") }),
                          )
                          .then(() => qc.invalidateQueries({ queryKey: queryKeys.coach.conversations }))
                          .catch(() => undefined);
                      }
                      // Link the draft to what was saved so the next save updates it.
                      useTeamBuilder.getState().setTeam({
                        ...draft,
                        id: savedId,
                        name: draft.name || t("coach.draft_name"),
                      });
                      void qc.invalidateQueries({ queryKey: queryKeys.teams.list });
                      setSelectedTeamId(String(savedId));
                    })
                    .catch((e) =>
                      setError(t("coach.save_failed", { reason: (e as Error).message })),
                    )
                }
              >
                <Save size={12} className="mr-1 shrink-0" />
                <span className="truncate">{t("coach.save_team")}</span>
              </button>
              <button
                type="button"
                className="btn-ghost h-9 min-w-0 text-xs"
                disabled={!draft.members.some((member) => member.species)}
                onClick={() => setClearOpen(true)}
              >
                <Trash2 size={12} className="mr-1 shrink-0" />
                <span className="truncate">{t("coach.clear_team")}</span>
              </button>
            </div>
              </>
            )}
          </section>

          <section className="card shrink-0 space-y-2 p-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase" style={{ color: "var(--text-dim)" }}>
                {t("coach.usage_title")}
              </h2>
              <span className="text-[9px]" style={{ color: "var(--text-dim)" }}>
                {status.data?.provider_name ?? t("coach.provider_opencode")}
              </span>
            </div>
            {status.data?.has_key ? (
              usage.isLoading ? (
                <p className="text-[10px]" style={{ color: "var(--text-dim)" }}>
                  {t("common.loading")}
                </p>
              ) : usage.data ? (
                <CoachUsageBars raw={usage.data} compact />
              ) : (
                <p className="text-[10px]" style={{ color: "var(--text-dim)" }}>
                  {t("coach.usage_unavailable")}
                </p>
              )
            ) : (
              <p className="text-[10px]" style={{ color: "var(--text-dim)" }}>
                {t("coach.usage_no_key")}
              </p>
            )}
            {usage.isError && (
              <p className="text-[9px]" style={{ color: "var(--text-dim)" }}>
                {t("coach.usage_unavailable")}
              </p>
            )}
          </section>
        </aside>
      </div>

      <ConfirmDialog
        open={leaveBlocker.state === "blocked"}
        title={t("coach.leave_title")}
        body={t("coach.leave_body")}
        confirmLabel={t("coach.leave_confirm")}
        onCancel={() => leaveBlocker.reset?.()}
        danger
        onConfirm={() => {
          void abort().finally(() => leaveBlocker.proceed?.());
        }}
      />
      <ConfirmDialog
        open={deleteTarget !== null}
        title={t("coach.delete_title")}
        body={t("coach.delete_body", { title: deleteTarget?.title ?? "" })}
        confirmLabel={t("common.delete")}
        onCancel={() => setDeleteTarget(null)}
        danger
        onConfirm={() => {
          const target = deleteTarget;
          setDeleteTarget(null);
          if (!target) return;
          void ipc.coachDeleteConversation(target.id).then(() => {
            if (activeId === target.id) setActiveId(null);
            void qc.invalidateQueries({ queryKey: queryKeys.coach.conversations });
          });
        }}
      />
      <ConfirmDialog
        open={clearOpen}
        title={t("coach.clear_team_title")}
        body={t("coach.clear_team_body")}
        confirmLabel={t("coach.clear_team")}
        onCancel={() => setClearOpen(false)}
        danger
        onConfirm={clearTeam}
      />
    </div>
  );
}

function ThinkingPanel({
  reasoning,
  content,
  steps,
  startedAt,
  modelName,
  effort,
  mode,
}: {
  reasoning: string;
  content: string;
  steps: (ToolStep & { label: string })[];
  startedAt: number | null;
  modelName: string;
  effort: string | null;
  mode: "plan" | "build";
}) {
  const { t } = useTranslation();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!startedAt) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [startedAt]);
  const seconds = startedAt ? Math.max(0, Math.round((now - startedAt) / 1000)) : null;
  return (
    <div
      className="rounded-xl border p-3"
      role="status"
      aria-live="polite"
      style={{
        borderColor: "color-mix(in srgb, var(--accent) 30%, var(--border))",
        background:
          "linear-gradient(135deg, color-mix(in srgb, var(--accent-soft) 55%, var(--bg-elev)), var(--bg-elev))",
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Loader2 size={13} className="animate-spin" style={{ color: "var(--accent)" }} />
        <span className="text-[11px] font-semibold" style={{ color: "var(--text)" }}>
          {t("coach.thinking")}
        </span>
        <span className="text-[9px]" style={{ color: "var(--text-dim)" }}>
          {t("coach.thinking_hint")}
        </span>
        {seconds !== null && (
          <span
            className="ml-auto rounded-full border px-2 py-0.5 text-[9px] tabular-nums"
            style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
          >
            {seconds}s
          </span>
        )}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[8.5px]">
        {modelName && (
          <span
            className="rounded-full border px-1.5 py-0.5"
            style={{ borderColor: "var(--border)", color: "var(--text-dim)" }}
          >
            {modelName}
          </span>
        )}
        {effort && (
          <span
            className="rounded-full border px-1.5 py-0.5"
            style={{ borderColor: "var(--border)", color: "var(--text-dim)" }}
          >
            {t("coach.effort")} {effort}
          </span>
        )}
        <span
          className="rounded-full border px-1.5 py-0.5"
          style={{
            borderColor: "color-mix(in srgb, var(--accent) 45%, var(--border))",
            color: "var(--accent)",
          }}
        >
          {t(mode === "build" ? "coach.mode_build" : "coach.mode_plan")}
        </span>
      </div>
      {reasoning && (
        <details className="mt-2 text-[10px]" style={{ color: "var(--text-muted)" }} open>
          <summary className="cursor-pointer text-[9px] uppercase tracking-wide" style={{ color: "var(--text-dim)" }}>
            {t("coach.reasoning")}
          </summary>
          <div className="mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap leading-relaxed">
            {reasoning}
          </div>
        </details>
      )}
      {steps.length > 0 && (
        <div className="mt-2 space-y-1">
          <div className="text-[8.5px] font-bold uppercase tracking-[0.14em]" style={{ color: "var(--text-dim)" }}>
            {t("coach.tools_title")}
          </div>
          {steps.map((step) => (
            <div
              key={step.id}
              className="flex items-center gap-2 rounded-md border px-2 py-1"
              style={{
                borderColor: "var(--border)",
                backgroundColor: "color-mix(in srgb, var(--bg-elev-strong) 80%, transparent)",
              }}
            >
              {step.status === "running" ? (
                <Loader2 size={10} className="animate-spin" style={{ color: "var(--accent)" }} />
              ) : step.status === "done" ? (
                <Check size={10} style={{ color: "var(--success)" }} />
              ) : (
                <AlertTriangle size={10} style={{ color: "var(--warning)" }} />
              )}
              <Wrench size={9} style={{ color: "var(--text-dim)" }} />
              <span className="min-w-0 truncate text-[10px]" style={{ color: "var(--text)" }}>
                {step.label}
              </span>
              {step.detail && (
                <span className="ml-auto max-w-[45%] truncate text-[8.5px]" style={{ color: "var(--text-dim)" }}>
                  {step.detail}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
      {content && (
        <div className="mt-2 text-sm" style={{ color: "var(--text)" }}>
          <MarkdownText text={content} />
        </div>
      )}
      {!reasoning && steps.length === 0 && !content && (
        <p className="mt-2 text-[10px]" style={{ color: "var(--text-dim)" }}>
          {t("coach.thinking_wait")}
        </p>
      )}
    </div>
  );
}

function toolCallsOf(raw: string | null): { name: string }[] {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw) as unknown;
    if (!Array.isArray(value)) return [];
    return value.flatMap((entry) => {
      const name = (entry as { function?: { name?: unknown } })?.function?.name;
      return typeof name === "string" && name ? [{ name }] : [];
    });
  } catch {
    return [];
  }
}

function ToolResultMessage({ message }: { message: CoachMessage }) {
  const { t } = useTranslation();
  const label = toolLabel(t, message.name ?? "");
  let text = message.content;
  try {
    text = JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    // Keep the raw text if the tool returned a non-JSON string.
  }
  return (
    <details
      className="ml-6 rounded-lg border px-2.5 py-1.5 text-[10px]"
      style={{ borderColor: "var(--border)", backgroundColor: "var(--bg-elev)" }}
    >
      <summary className="flex cursor-pointer flex-wrap items-center gap-2">
        <Check size={10} style={{ color: "var(--success)" }} />
        <Wrench size={10} style={{ color: "var(--text-dim)" }} />
        <span style={{ color: "var(--text)" }}>{label}</span>
        <span className="ml-auto text-[8.5px]" style={{ color: "var(--text-dim)" }}>
          {t("coach.tool_result")}
        </span>
      </summary>
      <pre
        className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap rounded-md p-2 text-[9px]"
        style={{ backgroundColor: "var(--bg-elev-strong)", color: "var(--text-muted)" }}
      >
        {text.length > 6000 ? `${text.slice(0, 6000)}…` : text}
      </pre>
    </details>
  );
}

function MessageBubble({
  message,
  modelName,
  turnTools = [],
  onEdit,
}: {
  message: CoachMessage;
  modelName: string;
  turnTools?: TurnTool[];
  onEdit?: () => void;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const assistant = message.role === "assistant";
  const calls = toolCallsOf(message.tool_calls_json);
  const stats = parseCoachMessageUsage(message.usage_json);
  const copy = async () => {
    if (!message.content) return;
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard is unavailable in some webviews; the text stays selectable.
    }
  };
  return (
    <div className={cn("flex gap-2.5", !assistant && "flex-row-reverse")}>
      {assistant ? (
        <Bot size={16} className="mt-1 shrink-0" style={{ color: "var(--accent)" }} />
      ) : (
        <User size={16} className="mt-1 shrink-0" style={{ color: "var(--text-muted)" }} />
      )}
      {/* The Coach's answers carry tables and long plans: give them the full
          width of the conversation; the user's messages stay compact. */}
      <div
        className={cn(
          "min-w-0 space-y-1",
          assistant ? "flex-1" : "max-w-[calc(100%-2rem)] items-end text-right",
        )}
      >
        {assistant && (message.reasoning || turnTools.length > 0) && (
          <details
            className="rounded-lg border px-2.5 py-1.5 text-[10px]"
            style={{ borderColor: "var(--border)", color: "var(--text-dim)" }}
          >
            <summary className="cursor-pointer">
              {t("coach.reasoning")}
              {turnTools.length > 0 && ` · ${t("coach.tools_used", { count: turnTools.length })}`}
            </summary>
            {turnTools.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {turnTools.map((tool, i) => (
                  <span
                    key={`${tool.name}-${i}`}
                    className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px]"
                    style={{
                      borderColor: "color-mix(in srgb, var(--accent) 35%, var(--border))",
                      color: "var(--text-muted)",
                    }}
                  >
                    <Wrench size={9} style={{ color: "var(--accent)" }} />
                    {toolLabel(t, tool.name)}
                    {tool.detail && <span style={{ color: "var(--text-dim)" }}>· {tool.detail}</span>}
                  </span>
                ))}
              </div>
            )}
            {message.reasoning && (
              <div className="mt-1 max-h-48 overflow-y-auto whitespace-pre-wrap leading-relaxed">
                {message.reasoning}
              </div>
            )}
          </details>
        )}
        {calls.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {calls.map((call, index) => (
              <span
                key={`${call.name}-${index}`}
                className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px]"
                style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
              >
                <Wrench size={9} />
                {toolLabel(t, call.name)}
              </span>
            ))}
          </div>
        )}
        {message.content && (
          // The tail lives on this wrapper: the bubble scrolls wide tables
          // horizontally and would clip it.
          <div
            data-testid={assistant ? "coach-bubble" : "user-bubble"}
            className={cn(
              assistant ? "chat-bubble chat-bubble-coach block" : "chat-bubble chat-bubble-user inline-block max-w-[78ch]",
            )}
          >
            <div
              className={cn(
                "rounded-2xl border px-4 py-3 text-left text-sm",
                assistant ? "block w-full overflow-x-auto rounded-tl-none" : "rounded-br-none",
              )}
              style={{
                backgroundColor: assistant ? "var(--bg-elev)" : "var(--accent-soft)",
                borderColor: assistant ? "var(--border)" : "transparent",
                color: "var(--text)",
              }}
            >
              {assistant ? (
                <MarkdownText text={message.content} />
              ) : (
                <div className="whitespace-pre-wrap">{message.content}</div>
              )}
            </div>
          </div>
        )}
        {onEdit && (
          <button
            type="button"
            className="inline-flex items-center gap-1 text-[9px] hover:underline"
            style={{ color: "var(--text-dim)" }}
            onClick={onEdit}
            title={t("coach.edit_message")}
          >
            <Pencil size={10} />
            {t("coach.edit_message")}
          </button>
        )}
        {assistant && (stats || message.content) && (
          <div
            className="flex flex-wrap items-center gap-2 text-[8.5px]"
            style={{ color: "var(--text-dim)" }}
          >
            {stats && (
              <>
                {stats.input !== null && (
                  <span>{t("coach.tokens_input")} {formatCompactNumber(stats.input)}</span>
                )}
                {stats.output !== null && (
                  <span>{t("coach.tokens_output")} {formatCompactNumber(stats.output)}</span>
                )}
                {stats.reasoning !== null && stats.reasoning > 0 && (
                  <span>{t("coach.tokens_reasoning")} {formatCompactNumber(stats.reasoning)}</span>
                )}
                {stats.tps !== null && (
                  <span style={{ color: "var(--accent)" }}>
                    {stats.tps.toFixed(1)} {t("coach.tokens_per_second")}
                  </span>
                )}
                {stats.cost !== null && stats.cost > 0 && (
                  <span>${stats.cost.toFixed(4)}</span>
                )}
              </>
            )}
            {modelName && <span className="truncate">{modelName}</span>}
            {message.content && (
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded px-1 py-0.5 hover:text-[var(--text)]"
                onClick={() => void copy()}
                title={t(copied ? "coach.copied" : "coach.copy")}
              >
                {copied ? <Check size={9} /> : <Copy size={9} />}
                {t(copied ? "coach.copied" : "coach.copy")}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
