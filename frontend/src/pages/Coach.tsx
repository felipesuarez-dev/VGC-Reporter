import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { listen } from "@tauri-apps/api/event";
import {
  Bot,
  Check,
  ChevronRight,
  Loader2,
  Plus,
  Save,
  Send,
  Square,
  Trash2,
  User,
} from "lucide-react";
import { ipc } from "../lib/ipc";
import { queryKeys } from "../lib/queryKeys";
import type {
  CoachConversation,
  CoachDelta,
  CoachDone,
  CoachError,
  CoachMessage,
  CoachToolCall,
} from "../lib/types";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { SearchSelect } from "../components/ui/SearchSelect";
import { PokemonSprite } from "../components/pokemon/PokemonSprite";
import { showdownSpriteFor } from "../lib/spriteUrl";
import { useTeamBuilder } from "../stores/teamBuilderStore";
import { auditTeam } from "../lib/competitive/audit";
import { finalStat } from "../lib/competitive/stats";
import { canonicalSpeciesId } from "../lib/types";

export function Coach() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const draft = useTeamBuilder((s) => s.team);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [keyInput, setKeyInput] = useState("");
  const [model, setModel] = useState("");
  const [effort, setEffort] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [streamContent, setStreamContent] = useState("");
  const [streamReasoning, setStreamReasoning] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CoachConversation | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const toolHandlerRef = useRef<(tool: CoachToolCall) => void>(() => {});

  const status = useQuery({
    queryKey: queryKeys.coach.status,
    queryFn: () => ipc.coachStatus(),
  });
  const usage = useQuery({
    queryKey: ["coach", "usage"],
    queryFn: () => ipc.coachUsage(),
    enabled: status.data?.has_key === true,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const models = useQuery({
    queryKey: queryKeys.coach.models,
    queryFn: () => ipc.coachModels(),
    enabled: status.data?.has_key === true,
    staleTime: 60 * 60 * 1000,
  });
  const conversations = useQuery({
    queryKey: queryKeys.coach.conversations,
    queryFn: () => ipc.coachListConversations(),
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
    if (!activeId && conversations.data && conversations.data.length > 0) {
      setActiveId(conversations.data[0].id);
    }
  }, [activeId, conversations.data]);

  useEffect(() => {
    if (!status.data) return;
    if (!model && status.data.model) setModel(status.data.model);
    if (status.data.effort) setEffort(status.data.effort);
    if (!model && models.data && models.data.length > 0) {
      setModel(models.data[0].id);
    }
  }, [status.data, models.data, model]);

  useEffect(() => {
    if (!activeId) return;
    let disposed = false;
    const unlisteners: (() => void)[] = [];
    (async () => {
      unlisteners.push(
        await listen<CoachDelta>("coach:delta", (event) => {
          if (event.payload.conversation_id !== activeId) return;
          if (event.payload.kind === "reasoning") {
            setStreamReasoning((current) => current + event.payload.text);
          } else {
            setStreamContent((current) => current + event.payload.text);
          }
        }),
      );
      unlisteners.push(
        await listen<CoachDone>("coach:done", (event) => {
          if (event.payload.conversation_id !== activeId) return;
          setBusy(false);
          setStreamContent("");
          setStreamReasoning("");
          void qc.invalidateQueries({
            queryKey: queryKeys.coach.conversation(activeId),
          });
          void qc.invalidateQueries({
            queryKey: queryKeys.coach.conversations,
          });
        }),
      );
      unlisteners.push(
        await listen<CoachError>("coach:error", (event) => {
          if (event.payload.conversation_id !== activeId) return;
          setBusy(false);
          setError(event.payload.message);
        }),
      );
      unlisteners.push(
        await listen<CoachToolCall>("coach:tool", (event) => {
          toolHandlerRef.current(event.payload);
        }),
      );
    })();
    return () => {
      disposed = true;
      for (const off of unlisteners) off();
      void disposed;
    };
  }, [activeId, qc]);

  const selectedModel = models.data?.find((entry) => entry.id === model);
  const efforts = selectedModel?.efforts ?? [];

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

  const saveKey = async () => {
    setError(null);
    try {
      const next = await ipc.coachSetKey(keyInput);
      setKeyInput("");
      qc.setQueryData(queryKeys.coach.status, next);
      void qc.invalidateQueries({ queryKey: queryKeys.coach.models });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const deleteKey = async () => {
    try {
      const next = await ipc.coachDeleteKey();
      qc.setQueryData(queryKeys.coach.status, next);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const createConversation = async () => {
    try {
      const conversation = await ipc.coachCreateConversation(
        JSON.stringify(draft),
      );
      await qc.invalidateQueries({ queryKey: queryKeys.coach.conversations });
      setActiveId(conversation.id);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const send = async () => {
    if (!activeId || !input.trim() || busy || !model) return;
    const content = input.trim();
    setInput("");
    setBusy(true);
    setError(null);
    setStreamContent("");
    setStreamReasoning("");
    try {
      await ipc.coachSend(activeId, content, model, effort);
      await qc.invalidateQueries({
        queryKey: queryKeys.coach.conversation(activeId),
      });
    } catch (e) {
      setBusy(false);
      setError((e as Error).message);
    }
  };

  const abort = async () => {
    if (!activeId) return;
    await ipc.coachAbort(activeId);
    setBusy(false);
  };

  const handleTool = async (tool: CoachToolCall) => {
    let result: unknown = { error: `La herramienta ${tool.name} no está disponible.` };
    try {
      const args = JSON.parse(tool.arguments || "{}");
      if (tool.name === "speed_tiers") {
        const species: string[] = args.species ?? [];
        const list = species.map((name) => {
          const mon = pokedex.data?.find(
            (candidate) =>
              candidate.id === canonicalSpeciesId(name) ||
              candidate.name === name,
          );
          return mon
            ? {
                species: mon.name,
                base: mon.base_stats.spe,
                max: finalStat("spe", mon.base_stats.spe, 32, "Timid"),
                min: finalStat("spe", mon.base_stats.spe, 0, "Brave"),
              }
            : { species: name, error: "not found" };
        });
        result = { tiers: list };
      } else if (tool.name === "audit_team") {
        const team = args.team;
        const members = Array.isArray(team?.members) ? team.members : [];
        result = auditTeam(members);
      } else if (tool.name === "damage_calc" || tool.name === "matchup") {
        result = {
          error:
            "Para daño y matchup abre la Calculadora o el Laboratorio; allí se ejecutan con @smogon/calc.",
        };
      }
    } catch (e) {
      result = { error: (e as Error).message };
    }
    try {
      await ipc.coachToolResult(tool.id, result);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  toolHandlerRef.current = (tool) => {
    void handleTool(tool);
  };

  const messages = detail.data?.messages ?? [];
  const visible = useMemo(() => {
    if (!busy) return messages;
    return messages;
  }, [messages, busy]);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <Bot size={22} />
            {t("coach.title")}
          </h1>
          <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
            {t("coach.subtitle")}
          </p>
        </div>
        <button type="button" className="btn-primary h-9 text-xs" onClick={() => void createConversation()}>
          <Plus size={13} className="mr-1" />
          {t("coach.new_conversation")}
        </button>
      </header>

      {status.data && !status.data.has_key && (
        <section className="card max-w-2xl space-y-2">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text)" }}>
            {t("coach.connect_title")}
          </h2>
          <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
            {t("coach.connect_hint")}
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              type="password"
              className="input h-9 flex-1"
              placeholder={t("coach.api_key")}
              value={keyInput}
              onChange={(event) => setKeyInput(event.target.value)}
            />
            <button
              type="button"
              className="btn-primary h-9 text-xs"
              disabled={!keyInput.trim()}
              onClick={() => void saveKey()}
            >
              <Check size={13} className="mr-1" />
              {t("common.save")}
            </button>
          </div>
          <p className="text-[10px]" style={{ color: "var(--text-dim)" }}>
            {t("coach.key_privacy")}
          </p>
        </section>
      )}

      {status.data?.has_key && (
        <section className="card flex flex-wrap items-end gap-3">
          <div className="min-w-[14rem] flex-1">
            <label className="label">{t("coach.model")}</label>
            <SearchSelect
              value={selectedModel ?? null}
              options={models.data ?? []}
              onChange={(entry) => {
                if (!entry) return;
                const nextEffort = entry.efforts.includes(effort ?? "")
                  ? effort
                  : entry.efforts[0] ?? null;
                void savePreference(entry.id, nextEffort);
              }}
              getOptionLabel={(entry) => entry.name}
              getOptionKey={(entry) => entry.id}
              allowClear={false}
              className="mt-1"
            />
          </div>
          {efforts.length > 0 && (
            <div>
              <label className="label">{t("coach.effort")}</label>
              <select
                className="input mt-1 h-9"
                value={effort ?? ""}
                onChange={(event) =>
                  void savePreference(model, event.target.value || null)
                }
              >
                {efforts.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="text-[10px]" style={{ color: "var(--text-dim)" }}>
            {t("coach.key_store", { store: status.data.key_store })}
            <button type="button" className="ml-2 underline" onClick={() => void deleteKey()}>
              {t("coach.delete_key")}
            </button>
            {usage.data && (
              <span className="ml-2" style={{ color: "var(--text-muted)" }}>
                {t("coach.usage", { usage: usage.data })}
              </span>
            )}
          </div>
        </section>
      )}

      {error && (
        <div className="rounded-lg border px-3 py-2 text-xs" style={{ borderColor: "var(--danger)", color: "var(--danger)" }}>
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[15rem_minmax(0,1fr)_17rem]">
        <aside className="card space-y-2">
          <h2 className="text-xs font-semibold uppercase" style={{ color: "var(--text-dim)" }}>
            {t("coach.history")}
          </h2>
          <ul className="space-y-1">
            {(conversations.data ?? []).map((conversation) => (
              <li key={conversation.id}>
                <div
                  className="flex items-center gap-1 rounded-md px-2 py-1.5"
                  style={{
                    backgroundColor:
                      conversation.id === activeId ? "var(--accent-soft)" : "transparent",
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
                            .coachRenameConversation(conversation.id, renameValue.trim())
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
                      className="min-w-0 flex-1 truncate text-left text-[11px]"
                      style={{
                        color:
                          conversation.id === activeId ? "var(--accent)" : "var(--text)",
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
                    <Trash2 size={12} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {(conversations.data ?? []).length === 0 && (
            <p className="text-[11px]" style={{ color: "var(--text-dim)" }}>
              {t("coach.no_conversations")}
            </p>
          )}
        </aside>

        <section className="card flex min-h-[28rem] flex-col">
          <div className="flex-1 space-y-3 overflow-y-auto pr-1">
            {visible.length === 0 && !busy && (
              <div className="space-y-2 py-8 text-center">
                <Bot size={28} className="mx-auto" style={{ color: "var(--text-dim)" }} />
                <p className="text-sm font-medium" style={{ color: "var(--text)" }}>
                  {t("coach.empty_title")}
                </p>
                <p className="mx-auto max-w-sm text-[11px]" style={{ color: "var(--text-muted)" }}>
                  {t("coach.empty_hint")}
                </p>
              </div>
            )}
            {visible.map((message) =>
              message.role === "tool" ? null : (
                <MessageBubble key={message.id} message={message} />
              ),
            )}
            {(streamContent || streamReasoning) && (
              <div className="flex gap-2">
                <Bot size={16} className="mt-1 shrink-0" style={{ color: "var(--accent)" }} />
                <div className="min-w-0 space-y-1">
                  {streamReasoning && (
                    <details className="text-[10px]" style={{ color: "var(--text-dim)" }}>
                      <summary>{t("coach.reasoning")}</summary>
                      <pre className="whitespace-pre-wrap font-sans">{streamReasoning}</pre>
                    </details>
                  )}
                  <div className="whitespace-pre-wrap text-sm" style={{ color: "var(--text)" }}>
                    {streamContent || "…"}
                  </div>
                </div>
              </div>
            )}
            {busy && !streamContent && !streamReasoning && (
              <div className="flex items-center gap-2 text-xs" style={{ color: "var(--text-muted)" }}>
                <Loader2 size={14} className="animate-spin" />
                {t("coach.thinking")}
              </div>
            )}
          </div>
          <div className="mt-3 border-t pt-3" style={{ borderColor: "var(--border)" }}>
            <div className="flex items-end gap-2">
              <textarea
                className="input min-h-[2.6rem] flex-1 resize-none text-sm"
                rows={2}
                placeholder={t("coach.placeholder")}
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
                  disabled={!input.trim() || !activeId || !model}
                  onClick={() => void send()}
                >
                  <Send size={14} className="mr-1" />
                  {t("coach.send")}
                </button>
              )}
            </div>
          </div>
        </section>

        <aside className="card space-y-2">
          <h2 className="text-xs font-semibold uppercase" style={{ color: "var(--text-dim)" }}>
            {t("coach.team_draft")}
          </h2>
          <div className="space-y-1">
            {draft.members.map((member, index) => (
              <div
                key={index}
                className="flex items-center gap-2 rounded-md border px-2 py-1"
                style={{ borderColor: "var(--border)" }}
              >
                {member.species ? (
                  <PokemonSprite url={showdownSpriteFor(member.species)} name={member.species} size={24} />
                ) : (
                  <span className="h-6 w-6 rounded-full border border-dashed" style={{ borderColor: "var(--border)" }} />
                )}
                <span className="min-w-0 flex-1 truncate text-[11px]" style={{ color: "var(--text)" }}>
                  {member.species || "—"}
                </span>
                <span className="truncate text-[9px]" style={{ color: "var(--text-dim)" }}>
                  {member.item ?? ""}
                </span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              className="btn-ghost h-8 text-[10px]"
              onClick={() => navigate("/team-builder")}
            >
              <ChevronRight size={11} className="mr-1" />
              {t("coach.open_builder")}
            </button>
            <button
              type="button"
              className="btn-ghost h-8 text-[10px]"
              disabled={!draft.members.some((m) => m.species)}
              onClick={() =>
                void ipc
                  .saveTeam({ ...draft, name: draft.name || t("coach.draft_name") })
                  .then(() => setError(null))
                  .catch((e) => setError((e as Error).message))
              }
            >
              <Save size={11} className="mr-1" />
              {t("coach.save_team")}
            </button>
          </div>
        </aside>
      </div>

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
    </div>
  );
}

function MessageBubble({ message }: { message: CoachMessage }) {
  const { t } = useTranslation();
  const assistant = message.role === "assistant";
  return (
    <div className="flex gap-2">
      {assistant ? (
        <Bot size={16} className="mt-1 shrink-0" style={{ color: "var(--accent)" }} />
      ) : (
        <User size={16} className="mt-1 shrink-0" style={{ color: "var(--text-muted)" }} />
      )}
      <div className="min-w-0 space-y-1">
        {message.reasoning && (
          <details className="text-[10px]" style={{ color: "var(--text-dim)" }}>
            <summary>{t("coach.reasoning")}</summary>
            <pre className="whitespace-pre-wrap font-sans">{message.reasoning}</pre>
          </details>
        )}
        <div className="whitespace-pre-wrap text-sm" style={{ color: "var(--text)" }}>
          {message.content}
        </div>
      </div>
    </div>
  );
}
