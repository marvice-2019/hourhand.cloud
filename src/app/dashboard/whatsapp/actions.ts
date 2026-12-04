"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { authEnabled } from "@/lib/auth/auth";
import { requireHost } from "@/lib/auth/session";
import { tokenKey } from "@/lib/crypto/seal";
import { getPool } from "@/lib/data/pg-store";
import { isNamedError } from "@/lib/data/types";
import {
  connectAccount, disconnectAccount, importContacts, acceptTerms, listTemplates, startCampaign, termsAccepted, type MarketingError,
} from "@/lib/wa-marketing/marketing";
import { setBookingsEnabled } from "@/lib/wa-marketing/bookings";

// WhatsApp campaigns (B27). Each action checks the session itself, and every query takes the signed-in host's id.

const back = (params: Record<string, string | number>, anchor = ""): never => {
  revalidatePath("/dashboard/whatsapp");
  const q = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  redirect(`/dashboard/whatsapp?${q}${anchor}`);
};

const pool = () => getPool(process.env.DATABASE_URL as string);

/** MarketingError → the page's result key. Anything else is a real failure and is thrown. */
function resultOf(error: unknown): string {
  if (!isNamedError<MarketingError>(error, "MarketingError")) throw error;
  if (error.code === "invalid") {
    const m = error.message;
    return m === "consent" ? "consent" : m === "empty" ? "empty" : m === "tooMany" ? "tooMany" : m === "full" ? "full" : m === "params" ? "params" : "invalid";
  }
  return { terms: "terms", not_connected: "notConnected", no_contacts: "noContacts", meta: "meta" }[error.code];
}

export async function connectAction(form: FormData): Promise<void> {
  const user = await requireHost();
  if (!authEnabled()) back({ result: "demo" });
  if (!(await termsAccepted(pool(), user.id))) back({ result: "terms" });
  let result = "connected";
  try {
    await connectAccount(pool(), tokenKey(), user.id, {
      wabaId: String(form.get("wabaId") ?? ""), phoneNumberId: String(form.get("phoneNumberId") ?? ""),
      accessToken: String(form.get("accessToken") ?? ""), appSecret: String(form.get("appSecret") ?? ""),
    });
  } catch (error) {
    result = resultOf(error);
  }
  back({ result }, "#number");
}

/** The host agrees to the WhatsApp terms (the number-block disclaimer) before using campaigns. */
export async function acceptTermsAction(form: FormData): Promise<void> {
  const user = await requireHost();
  if (!authEnabled()) back({ result: "demo" });
  if (form.get("agree") !== "on") back({ result: "terms" }, "#terms");
  await acceptTerms(pool(), user.id, new Date());
  back({ result: "termsAccepted" }, "#list");
}

export async function disconnectAction(): Promise<void> {
  const user = await requireHost();
  if (!authEnabled()) back({ result: "demo" });
  await disconnectAccount(pool(), user.id, new Date());
  back({ result: "disconnected" }, "#number");
}

export async function importAction(form: FormData): Promise<void> {
  const user = await requireHost();
  if (!authEnabled()) back({ result: "demo" });
  try {
    const r = await importContacts(pool(), user.id, String(form.get("lines") ?? ""), form.get("consent") === "on", new Date());
    back({ result: "imported", added: r.added, already: r.already, invalid: r.invalid }, "#list");
  } catch (error) {
    if (isNamedError(error, "MarketingError")) back({ result: resultOf(error) }, "#list");
    throw error;
  }
}

export async function sendAction(form: FormData): Promise<void> {
  const user = await requireHost();
  if (!authEnabled()) back({ result: "demo" });
  const name = String(form.get("template") ?? ""), language = String(form.get("language") ?? "");
  let result: Record<string, string | number> = { result: "template" };
  try {
    const template = (await listTemplates(pool(), tokenKey(), user.id)).find((t) => t.name === name && t.language === language);
    if (template) {
      const params = Array.from({ length: template.params }, (_, i) => String(form.get(`p${i + 1}`) ?? ""));
      const started = await startCampaign(pool(), user.id, template, params, new Date());
      result = { result: "started", n: started.recipients };
    }
  } catch (error) {
    result = { result: resultOf(error) };
  }
  back(result, "#campaigns");
}

/** B36: booking messages from the host's own number. On rechecks the three templates with Meta first. */
export async function bookingsAction(form: FormData): Promise<void> {
  const user = await requireHost();
  if (!authEnabled()) back({ result: "demo" });
  const on = form.get("on") === "1";
  let result = on ? "bookingsNotReady" : "bookingsOff";
  try {
    const r = await setBookingsEnabled(pool(), tokenKey(), user.id, on, new Date());
    if (r.enabled) result = "bookingsOn";
  } catch (error) {
    result = resultOf(error);
  }
  back({ result }, "#bookings");
}
