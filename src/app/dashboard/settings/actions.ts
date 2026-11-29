"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwnAccount } from "@/lib/auth/session";
import { store } from "@/lib/data";
import { isLocale } from "@/lib/i18n/guest";
import { isHostLocale } from "@/lib/i18n/host";
import { authEnabled } from "@/lib/auth/auth";
import { hostPlan } from "@/lib/billing/account";
import { LIMITS } from "@/lib/billing/plans";
import { getPool } from "@/lib/data/pg-store";
import { setPrep } from "@/lib/session-prep/prep";
import { GUARD_AFTER_CHOICES, parseGuardRupees, setNoShowGuard } from "@/lib/no-show-guard";
import { setCheckoutNudge } from "@/lib/checkout-nudge";

/** The language guests see on the host's booking pages unless they pick another. */
export async function setBookingLanguage(form: FormData): Promise<void> {
  const user = await requireOwnAccount();
  const locale = form.get("locale");
  if (!isLocale(locale)) redirect("/dashboard/settings");
  await store.setUserLocale(user.id, locale);
  revalidatePath(`/${user.slug}`, "layout");
  redirect("/dashboard/settings?saved=language");
}

/** Session prep briefs on or off. Turning on needs the box ticked that says what is sent to Anthropic. */
export async function setSessionPrep(form: FormData): Promise<void> {
  const user = await requireOwnAccount();
  if (!authEnabled()) redirect("/dashboard/settings");
  const on = form.get("enabled") === "on";
  if (on && form.get("agree") !== "on") redirect("/dashboard/settings?error=prep_agree#session-prep");
  const pool = getPool(process.env.DATABASE_URL as string);
  if (on && !LIMITS[await hostPlan(pool, user.id)].sessionPrep) redirect("/dashboard/settings?error=prep_plan#session-prep");
  await setPrep(pool, user.id, on, new Date());
  redirect(`/dashboard/settings?saved=${on ? "prep_on" : "prep_off"}#session-prep`);
}

/** The language of the host's own dashboard and the emails Hourhand sends them. Takes effect on the next page. */
export async function setDashboardLanguage(form: FormData): Promise<void> {
  const user = await requireOwnAccount();
  const locale = form.get("hostLocale");
  if (!isHostLocale(locale)) redirect("/dashboard/settings");
  await store.setUserHostLocale(user.id, locale);
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/settings?saved=dashboard-language");
}

/** B28: ask guests who missed this many sessions for a refundable deposit of this much, or turn it off. */
export async function saveNoShowGuard(form: FormData): Promise<void> {
  const user = await requireOwnAccount();
  if (!authEnabled()) redirect("/dashboard/settings");
  const pool = getPool(process.env.DATABASE_URL as string);
  if (form.get("off") === "1") {
    await setNoShowGuard(pool, user.id, null);
    redirect("/dashboard/settings?saved=guard_off#no-show-guard");
  }
  const after = Number(form.get("after"));
  const depositMinor = parseGuardRupees(form.get("amount"));
  if (!(GUARD_AFTER_CHOICES as readonly number[]).includes(after) || depositMinor === null) redirect("/dashboard/settings?error=guard_amount#no-show-guard");
  await setNoShowGuard(pool, user.id, { after, depositMinor });
  redirect("/dashboard/settings?saved=guard_on#no-show-guard");
}

/** B27: one email to a guest whose payment didn't finish, on or off. Off until the host turns it on. */
export async function setCheckoutFollowUp(form: FormData): Promise<void> {
  const user = await requireOwnAccount();
  if (!authEnabled()) redirect("/dashboard/settings");
  const on = form.get("enabled") === "on";
  await setCheckoutNudge(getPool(process.env.DATABASE_URL as string), user.id, on);
  redirect(`/dashboard/settings?saved=${on ? "nudge_on" : "nudge_off"}#checkout-follow-up`);
}
