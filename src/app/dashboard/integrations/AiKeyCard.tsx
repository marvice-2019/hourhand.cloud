import Link from "next/link";
import type pg from "pg";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { focusRing } from "@/components/ui/focus";
import { Input, Label } from "@/components/ui/Input";
import type { Plan } from "@/lib/billing/plans";
import { tokenKey } from "@/lib/crypto/seal";
import type { HostKey } from "@/lib/i18n/host";
import { getHostI18n } from "@/lib/i18n/host/server";
import { AI_PROVIDERS, hostKeyStatus, maskKey, modelsForSavedKey, PROVIDER_NAMES } from "@/lib/session-prep/host-key";
import { removeAiKey, saveAiKey, saveAiModel } from "./ai-key-actions";

const NOTICE: Record<string, { key: HostKey; ok: boolean }> = {
  saved: { key: "byo.rSaved", ok: true },
  removed: { key: "byo.rRemoved", ok: true },
  model_saved: { key: "byo.rModel", ok: true },
  invalid: { key: "byo.rInvalid", ok: false },
  refused: { key: "byo.rRefused", ok: false },
  unreachable: { key: "byo.rUnreachable", ok: false },
  model: { key: "byo.rModelBad", ok: false },
  not_set: { key: "byo.rNotSet", ok: false },
  plan: { key: "byo.needsPlan", ok: false },
  demo: { key: "byo.rDemo", ok: false },
};
const select = `mt-1 block h-11 w-full rounded-md border border-border-input bg-card px-3 text-base text-text ${focusRing}`;

/**
 * B28: the host's own Claude or ChatGPT key for session prep. Shows only the provider and the key's last 4 characters;
 * for OpenAI, a model picker filled from the models the key can use.
 */
export async function AiKeyCard({ pool, hostId, plan, notice }: { pool: pg.Pool | null; hostId: string; plan: Plan | null; notice?: string }) {
  const { t } = await getHostI18n();
  const ready = pool !== null && Boolean(process.env.TOKEN_ENCRYPTION_KEY);
  const status = ready ? await hostKeyStatus(pool, hostId) : null;
  let models: string[] | null = [];
  if (ready && status?.provider === "openai") models = await modelsForSavedKey(pool, tokenKey(), hostId).catch(() => null);
  const paid = plan !== null && plan !== "free";
  const n = notice && Object.hasOwn(NOTICE, notice) ? NOTICE[notice] : null;

  return (
    <Card className="mt-6 max-w-2xl" id="ai-key">
      <h2 className="font-semibold text-text">{t("byo.aiTitle")}</h2>
      <p className="mt-1 text-text-muted">{t("byo.aiBody")}</p>
      {n && <p role={n.ok ? "status" : "alert"} className={`mt-3 ${n.ok ? "text-success" : "text-danger"}`}>{t(n.key)}</p>}
      {!paid && (
        <p className="mt-3 text-sm text-text-muted">
          {t("byo.needsPlan")} <Link href="/dashboard/plan" className="font-semibold text-accent underline">{t("byo.seePlans")}</Link>
        </p>
      )}
      {!ready ? (
        <p className="mt-4 text-sm text-text-muted">{t("byo.rDemo")}</p>
      ) : status ? (
        <div className="mt-4 grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-mono text-text">{t("byo.current", { provider: PROVIDER_NAMES[status.provider], mask: maskKey(status.last4) })}</span>
            <form action={removeAiKey}><Button type="submit" variant="secondary" size="sm">{t("byo.remove")}</Button></form>
          </div>
          {status.lastError === "refused" && <p role="alert" className="text-sm text-danger">{t("byo.refused", { provider: PROVIDER_NAMES[status.provider] })}</p>}
          {status.lastError === "quota" && <p role="alert" className="text-sm text-danger">{t("byo.quota", { provider: PROVIDER_NAMES[status.provider] })}</p>}
          {status.provider === "openai" && (
            models === null ? <p className="text-sm text-danger">{t("byo.modelsFailed")}</p> : (
              <form action={saveAiModel} className="grid max-w-md gap-3">
                {!status.model && <p className="text-sm text-danger">{t("byo.modelNeeded")}</p>}
                <div>
                  <label htmlFor="ai-model" className="block text-sm font-semibold text-text">{t("byo.model")}</label>
                  <select id="ai-model" name="model" required defaultValue={status.model ?? ""} className={select}>
                    <option value="" disabled>{t("byo.chooseModel")}</option>
                    {models.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
                <div><Button type="submit" size="sm">{t("byo.saveModel")}</Button></div>
              </form>
            )
          )}
        </div>
      ) : paid ? (
        <form action={saveAiKey} className="mt-4 grid max-w-md gap-4">
          <div>
            <label htmlFor="ai-provider" className="block text-sm font-semibold text-text">{t("byo.provider")}</label>
            <select id="ai-provider" name="provider" required defaultValue="anthropic" className={select}>
              {AI_PROVIDERS.map((p) => <option key={p} value={p}>{PROVIDER_NAMES[p]}</option>)}
            </select>
          </div>
          <div>
            <Label htmlFor="ai-key-input">{t("byo.key")}</Label>
            <Input id="ai-key-input" name="apiKey" type="password" autoComplete="off" required />
          </div>
          <div><Button type="submit">{t("byo.save")}</Button></div>
        </form>
      ) : null}
    </Card>
  );
}
