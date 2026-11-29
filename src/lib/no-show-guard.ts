// B28: repeat no-shows. A host can ask any guest who has missed N of their sessions to pay a refundable deposit before
// booking a free time again. It uses the deposit machinery that already exists: the deposit goes back a day after the
// session unless the host marks another no-show, and back at once when the guest cancels in time.
import type pg from "pg";
import type { Invitee } from "./data/types";

type WithInvitee = { invitee: Pick<Invitee, "email" | "noShowAt"> };

type Db = Pick<pg.Pool, "query">;

export const GUARD_AFTER_CHOICES = [1, 2, 3, 4, 5] as const;
export const GUARD_MIN_MINOR = 100;
export const GUARD_MAX_MINOR = 10_000_000;

export interface NoShowGuard { after: number; depositMinor: number }

export async function noShowGuardFor(db: Db, hostId: string): Promise<NoShowGuard | null> {
  const { rows: [r] } = await db.query("select no_show_guard_after, no_show_guard_deposit_minor from users where id = $1", [hostId]);
  return r?.no_show_guard_after && r.no_show_guard_deposit_minor ? { after: Number(r.no_show_guard_after), depositMinor: Number(r.no_show_guard_deposit_minor) } : null;
}

export async function setNoShowGuard(db: Db, hostId: string, guard: NoShowGuard | null): Promise<void> {
  await db.query("update users set no_show_guard_after = $2, no_show_guard_deposit_minor = $3 where id = $1",
    [hostId, guard?.after ?? null, guard?.depositMinor ?? null]);
}

/** How many of this host's sessions the guest (by email, any case) was marked as not turning up to. */
export function noShowCount(bookings: WithInvitee[], email: string): number {
  const e = email.trim().toLowerCase();
  return bookings.filter((b) => b.invitee.email.trim().toLowerCase() === e && b.invitee.noShowAt !== null).length;
}

/** The deposit this guest must pay, or null when the guard is off or they haven't missed enough sessions. */
export function guardDeposit(guard: NoShowGuard | null, bookings: WithInvitee[], email: string): number | null {
  return guard && noShowCount(bookings, email) >= guard.after ? guard.depositMinor : null;
}

/** Rupees typed by the host into paise, or null when the amount isn't one we accept. */
export function parseGuardRupees(raw: unknown): number | null {
  if (typeof raw !== "string" || !/^\d{1,6}(\.\d{1,2})?$/.test(raw.trim())) return null;
  const minor = Math.round(Number(raw.trim()) * 100);
  return minor >= GUARD_MIN_MINOR && minor <= GUARD_MAX_MINOR ? minor : null;
}
