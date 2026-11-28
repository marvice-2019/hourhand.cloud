"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { authEnabled } from "@/lib/auth/auth";
import { requireOwnAccount } from "@/lib/auth/session";
import { getPool } from "@/lib/data/pg-store";
import { isNamedError } from "@/lib/data/types";
import { addEndpoint, deleteEndpoint, MAX_HEADERS, queuePing, setEndpointHeaders, WEBHOOK_EVENTS } from "@/lib/webhooks/webhooks";
import { hostPlan } from "@/lib/billing/account";
import { kickJobs } from "@/lib/jobs/kick";

const PAGE = "/dashboard/integrations";
const done = (q: string) => { revalidatePath(PAGE); redirect(`${PAGE}?webhook=${q}#webhooks`); };

/** Adds a webhook for the signed-in host (their own account, not an assistant acting for them). */
export async function addWebhook(form: FormData): Promise<void> {
  const user = await requireOwnAccount();
  if (!authEnabled()) redirect(PAGE);
  const events = WEBHOOK_EVENTS.filter((e) => form.get(e) === "on");
  const r = await addEndpoint(getPool(process.env.DATABASE_URL as string), user.id, String(form.get("url") ?? ""), events);
  done(r.ok ? "added" : r.error);
}

/** Removes one of the host's own webhooks; anyone else's is "not found". */
export async function deleteWebhook(form: FormData): Promise<void> {
  const user = await requireOwnAccount();
  if (!authEnabled()) redirect(PAGE);
  try {
    await deleteEndpoint(getPool(process.env.DATABASE_URL as string), user.id, String(form.get("id") ?? ""));
  } catch (error) {
    if (!isNamedError(error, "NotFoundError")) throw error;
  }
  done("deleted");
}

/** Sends a test delivery to one of the host's own webhooks now. */
export async function pingWebhook(form: FormData): Promise<void> {
  const user = await requireOwnAccount();
  if (!authEnabled()) redirect(PAGE);
  try {
    await queuePing(getPool(process.env.DATABASE_URL as string), user.id, String(form.get("id") ?? ""), new Date());
    kickJobs();
  } catch (error) {
    if (!isNamedError(error, "NotFoundError")) throw error;
  }
  done("ping");
}

/**
 * B28: replaces one of the host's webhooks' custom headers (paid plans). Values are sealed and never shown again, so the
 * form sends every header the host wants to keep; a blank row drops one.
 */
export async function setWebhookHeaders(form: FormData): Promise<void> {
  const user = await requireOwnAccount();
  if (!authEnabled()) redirect(PAGE);
  const pool = getPool(process.env.DATABASE_URL as string);
  if ((await hostPlan(pool, user.id)) === "free") done("hdr_plan");
  const headers = Array.from({ length: MAX_HEADERS }, (_, i) => ({ name: String(form.get(`h${i + 1}name`) ?? ""), value: String(form.get(`h${i + 1}value`) ?? "") }));
  let result = "hdr_saved";
  try {
    const r = await setEndpointHeaders(pool, user.id, String(form.get("id") ?? ""), headers);
    if (!r.ok) result = `hdr_${r.error}`;
  } catch (error) {
    if (!isNamedError(error, "NotFoundError")) throw error;
    result = "deleted";
  }
  done(result);
}
