"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { authEnabled } from "@/lib/auth/auth";
import { requireHost } from "@/lib/auth/session";
import { refundEnrolment, saveCohort, type CohortInputError } from "@/lib/cohorts/cohorts";
import { getPool } from "@/lib/data/pg-store";
import { isNamedError } from "@/lib/data/types";
import { parseLocalTimes } from "@/lib/links-form";
import { requestPaymentDeps } from "@/lib/payments/request-deps";

// Cohorts (B31). Each action checks the session itself, and every query takes the signed-in host's id, so another host's
// cohort or place is simply not found.

const back = (result: string, anchor = ""): never => {
  revalidatePath("/dashboard/cohorts");
  redirect(`/dashboard/cohorts?result=${encodeURIComponent(result)}${anchor}`);
};

/** Whether the host may charge: a paid plan and an account that can take the money (theirs, or Hourhand's under B18). */
async function canCharge(hostId: string): Promise<boolean> {
  const payments = requestPaymentDeps();
  if (!payments || (await payments.planFor(hostId)) === "free") return false;
  return Boolean(await (payments.collectFor ?? payments.authFor)(hostId));
}

const whole = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim();
  return /^\d{1,6}$/.test(s) ? Number(s) : Number.NaN;
};

export async function saveCohortAction(form: FormData): Promise<void> {
  const user = await requireHost();
  if (!authEnabled()) back("demo");
  const id = String(form.get("id") ?? "") || undefined;
  const anchorFor = (cohortId: string | undefined) => (cohortId ? `#c-${cohortId}` : "");
  const times = parseLocalTimes(form.getAll("sessions").map(String), user.timezone);
  if (!times.ok) back("invalid_dates", anchorFor(id));
  const rupees = String(form.get("price") ?? "").trim() || "0";
  const priceMinor = /^\d{1,6}(\.\d{1,2})?$/.test(rupees) ? Math.round(Number(rupees) * 100) : Number.NaN;
  let result = "saved";
  let anchor = anchorFor(id);
  try {
    const c = await saveCohort(getPool(process.env.DATABASE_URL as string), user.id, {
      id, slug: String(form.get("slug") ?? ""), title: String(form.get("title") ?? ""), description: String(form.get("description") ?? ""),
      priceMinor, seatLimit: whole(form.get("seatLimit")), durationMinutes: whole(form.get("duration")),
      joinUrl: String(form.get("joinUrl") ?? ""), communityUrl: String(form.get("communityUrl") ?? ""), active: form.get("active") === "on",
      sessions: times.ok ? times.times : [],
    }, priceMinor > 0 ? await canCharge(user.id) : true, new Date());
    anchor = anchorFor(c.id);
  } catch (error) {
    if (!isNamedError<CohortInputError>(error, "CohortInputError")) throw error;
    result = `invalid_${Object.keys(error.fields)[0]}`;
  }
  back(result, anchor);
}

export async function refundEnrolmentAction(form: FormData): Promise<void> {
  const user = await requireHost();
  if (!authEnabled()) back("demo");
  back(await refundEnrolment(getPool(process.env.DATABASE_URL as string), user.id, String(form.get("id") ?? ""), new Date()), "#enrolments");
}
