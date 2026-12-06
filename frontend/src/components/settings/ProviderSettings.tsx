import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Check, KeyRound, RefreshCw, Trash2 } from "lucide-react";
import { ipc } from "../../lib/ipc";
import { queryKeys } from "../../lib/queryKeys";
import { CoachUsageBars } from "../coach/CoachUsageBars";
import { SearchSelect } from "../ui/SearchSelect";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import type { CoachProviderInfo } from "../../lib/types";

function storeLabel(t: (key: string) => string, store: string): string {
  switch (store) {
    case "keychain":
      return t("coach.store_keychain");
    case "file":
      return t("coach.store_file");
    case "env":
      return t("coach.store_env");
    default:
      return t("coach.store_none");
  }
}

export function ProviderSettings() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [providerId, setProviderId] = useState("");
  const [keyInput, setKeyInput] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const status = useQuery({
    queryKey: queryKeys.coach.status,
    queryFn: () => ipc.coachStatus(),
  });
  const providers: CoachProviderInfo[] = status.data?.providers ?? [];
  // Connected providers first, in their catalog order, then the rest.
  const sortedProviders = [
    ...providers.filter((provider) => provider.connected),
    ...providers.filter((provider) => !provider.connected),
  ];
  const selected =
    providers.find((provider) => provider.id === providerId) ??
    providers.find((provider) => provider.id === status.data?.provider) ??
    providers[0] ??
    null;

  useEffect(() => {
    if (!providerId && status.data?.provider) setProviderId(status.data.provider);
  }, [providerId, status.data?.provider]);

  useEffect(() => {
    if (selected?.custom) {
      setBaseUrl(selected.base_url ?? "");
    }
  }, [selected?.id, selected?.base_url, selected?.custom]);

  const usage = useQuery({
    queryKey: queryKeys.coach.usage(status.data?.provider ?? ""),
    queryFn: () => ipc.coachUsage(),
    enabled:
      status.data?.has_key === true &&
      Boolean(providers.find((provider) => provider.id === status.data?.provider)?.usage_url),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const selectProvider = async (provider: CoachProviderInfo) => {
    setProviderId(provider.id);
    setKeyInput("");
    setError(null);
    if (provider.id === status.data?.provider) return;
    try {
      const next = await ipc.coachSetProvider(provider.id);
      qc.setQueryData(queryKeys.coach.status, next);
      void qc.invalidateQueries({ queryKey: queryKeys.coach.models });
      void qc.invalidateQueries({ queryKey: queryKeys.coach.usageAll });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const saveKey = async () => {
    if (!selected) return;
    setError(null);
    setNotice(null);
    setSaved(false);
    try {
      const next = await ipc.coachSetKey(selected.id, keyInput);
      setKeyInput("");
      setSaved(true);
      qc.setQueryData(queryKeys.coach.status, next);
      void qc.invalidateQueries({ queryKey: queryKeys.coach.models });
      void qc.invalidateQueries({ queryKey: queryKeys.coach.usageAll });
      window.setTimeout(() => setSaved(false), 2500);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const deleteKey = async () => {
    if (!selected) return;
    setError(null);
    setNotice(null);
    setSaved(false);
    try {
      const next = await ipc.coachDeleteKey(selected.id);
      qc.setQueryData(queryKeys.coach.status, next);
      setKeyInput("");
      void qc.invalidateQueries({ queryKey: queryKeys.coach.models });
      void qc.invalidateQueries({ queryKey: queryKeys.coach.usageAll });
      if (next.provider === selected.id && next.has_key) {
        setError(t("coach.delete_key_still_active"));
      } else {
        setNotice(t("coach.delete_key_done"));
      }
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const saveCustomBase = async () => {
    setError(null);
    try {
      await ipc.setSetting("coach_base_url", baseUrl.trim());
      const next = await ipc.coachSetProvider("custom");
      qc.setQueryData(queryKeys.coach.status, next);
      void qc.invalidateQueries({ queryKey: queryKeys.coach.models });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="space-y-3">
      <section className="card space-y-3">
        <div className="flex items-start gap-2">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
            style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
          >
            <KeyRound size={15} />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold" style={{ color: "var(--text)" }}>
              {t("coach.connect_title")}
            </h3>
            <p className="mt-0.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
              {t("coach.connect_hint")}
            </p>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
          <div>
            <label className="label">{t("coach.provider")}</label>
            <SearchSelect
              value={selected}
              options={sortedProviders}
              onChange={(provider) => {
                if (provider) void selectProvider(provider);
              }}
              getOptionLabel={(provider) => provider.name}
              getOptionGroup={(provider) =>
                provider.connected ? t("coach.providers_connected") : t("coach.providers_other")
              }
              renderOption={(provider) => (
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate">{provider.name}</span>
                  {provider.connected && (
                    <span
                      className="shrink-0 rounded-full px-1.5 py-px text-[9px] font-bold uppercase tracking-wide"
                      style={{
                        backgroundColor: "color-mix(in srgb, var(--success) 18%, transparent)",
                        color: "var(--success)",
                      }}
                    >
                      {t("coach.connected")}
                    </span>
                  )}
                </span>
              )}
              getOptionKey={(provider) => provider.id}
              allowClear={false}
              className="mt-1"
            />
          </div>
          <span
            className="mb-1 inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[9px] font-semibold"
            style={{
              borderColor: selected?.connected ? "var(--success)" : "var(--border)",
              color: selected?.connected ? "var(--success)" : "var(--text-dim)",
            }}
          >
            {selected?.connected ? t("coach.connected") : t("coach.disconnected")}
          </span>
        </div>
        <p className="text-[10px]" style={{ color: "var(--text-dim)" }}>
          {t("coach.provider_custom_hint")}
        </p>

        {selected?.custom && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-[18rem] flex-1">
              <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-dim)" }}>
                {t("coach.base_url")}
              </span>
              <input
                className="input h-9 font-mono text-[11px]"
                placeholder="https://api.openai.com/v1"
                value={baseUrl}
                onChange={(event) => setBaseUrl(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="btn-ghost h-9 text-xs"
              disabled={!baseUrl.trim()}
              onClick={() => void saveCustomBase()}
            >
              {t("coach.save_base_url")}
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-[16rem] flex-1">
            <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-dim)" }}>
              {selected ? t("coach.api_key_for", { provider: selected.name }) : t("coach.api_key")}
            </span>
            <input
              type="password"
              className="input h-9"
              placeholder={
                selected?.connected ? t("coach.replace_key") : t("coach.api_key")
              }
              value={keyInput}
              onChange={(event) => setKeyInput(event.target.value)}
            />
          </label>
          <button
            type="button"
            className="btn-primary h-9 text-xs"
            disabled={!selected || !keyInput.trim()}
            onClick={() => void saveKey()}
          >
            <Check size={13} className="mr-1" />
            {t("coach.save_key")}
          </button>
          {selected?.connected && (
            <button
              type="button"
              className="btn-ghost h-9 text-xs"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 size={13} className="mr-1" />
              {t("coach.delete_key")}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[10px]" style={{ color: "var(--text-dim)" }}>
          <span>{t("coach.key_privacy")}</span>
          {status.data?.has_key && (
            <span className="rounded-full border px-2 py-0.5" style={{ borderColor: "var(--border)" }}>
              {storeLabel(t, status.data.key_store)}
            </span>
          )}
        </div>

        {status.data?.key_store === "env" && (
          <p className="text-[10px]" style={{ color: "var(--warning)" }}>
            {t("coach.env_key_hint")}
          </p>
        )}
        {saved && (
          <p className="text-[10px]" style={{ color: "var(--success)" }}>
            {t("coach.key_saved")}
          </p>
        )}
        {notice && (
          <p className="text-[10px]" style={{ color: "var(--success)" }}>
            {notice}
          </p>
        )}
        {error && (
          <p className="text-[10px]" style={{ color: "var(--danger)" }}>
            {error}
          </p>
        )}
      </section>

      {status.data?.has_key && (
        <section className="card space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: "var(--text)" }}>
                {t("coach.usage_title")}
              </h3>
              <p className="mt-0.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
                {t("coach.usage_hint")}
              </p>
            </div>
            <button
              type="button"
              className="btn-ghost h-8 text-[10px]"
              onClick={() => void usage.refetch()}
              disabled={usage.isFetching}
            >
              <RefreshCw size={11} className={`mr-1 ${usage.isFetching ? "animate-spin" : ""}`} />
              {t("coach.usage_refresh")}
            </button>
          </div>
          {usage.isLoading && (
            <p className="text-[10px]" style={{ color: "var(--text-dim)" }}>
              {t("common.loading")}
            </p>
          )}
          {usage.data && <CoachUsageBars raw={usage.data} />}
          {!usage.isLoading && !usage.data && (
            <p className="text-[10px]" style={{ color: "var(--text-dim)" }}>
              {t("coach.usage_unavailable")}
            </p>
          )}
          {usage.isError && (
            <p className="text-[10px]" style={{ color: "var(--danger)" }}>
              {(usage.error as Error)?.message}
            </p>
          )}
        </section>
      )}

      <ConfirmDialog
        open={deleteOpen}
        title={t("coach.delete_key_confirm_title")}
        body={t("coach.delete_key_confirm_body", {
          provider: selected?.name ?? "",
        })}
        confirmLabel={t("coach.delete_key")}
        onCancel={() => setDeleteOpen(false)}
        danger
        onConfirm={() => {
          setDeleteOpen(false);
          void deleteKey();
        }}
      />
    </div>
  );
}
