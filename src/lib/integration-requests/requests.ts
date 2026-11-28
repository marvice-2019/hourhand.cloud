import type pg from "pg";
import { audit, can, envSuperAdmins, listStaff, type Actor } from "../admin/roles";

// B29: a host asks Hourhand's team for a custom integration (any API we don't connect out of the box). It is a paid
// service, quoted after the team reviews the request; nothing here charges anyone. A new request emails every super
// admin; a status change emails the host. Both go through the notifications outbox and are rendered when sent.

type Db = Pick<pg.Pool, "query">;
type Env = Record<string, string | undefined>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const REQUEST_STATUSES = ["new", "quoted", "accepted", "declined", "done"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
/** Requests a host can have waiting for the team at once. */
export const MAX_OPEN = 5;
export const LIMITS = { what: 200, details: 2000, contact: 200, phone: 30, note: 2000 } as const;

export class IntegrationRequestError extends Error {
  constructor(readonly code: "invalid" | "too_many" | "not_found" | "not_allowed", message: string = code) {
    super(message);
    this.name = "IntegrationRequestError";
  }
}

export interface RequestInput { what: string; details: string; contact: string; phone?: string | null }

export interface IntegrationRequest {
  id: string; hostId: string; what: string; details: string; contact: string; phone: string | null;
  status: RequestStatus; adminNote: string | null; createdAt: Date; updatedAt: Date;
}
export interface AdminRequestRow extends IntegrationRequest { hostName: string | null; hostEmail: string }

const toRequest = (r: Record<string, unknown>): IntegrationRequest => ({
  id: r.id as string, hostId: r.host_id as string, what: r.what as string, details: r.details as string,
  contact: r.contact as string, phone: (r.phone as string | null) ?? null, status: r.status as RequestStatus,
  adminNote: (r.admin_note as string | null) ?? null, createdAt: r.created_at as Date, updatedAt: r.updated_at as Date,
});

/** Trims a field; refuses it when required and empty, or longer than its limit. */
function field(value: string | null | undefined, max: number, required: boolean, name: string): string | null {
  const v = (value ?? "").trim();
  if (!v) {
    if (required) throw new IntegrationRequestError("invalid", name);
    return null;
  }
  if (v.length > max) throw new IntegrationRequestError("invalid", name);
  return v;
}

/** Everyone who hears about a new request: the super admins fixed by the server, and those granted in the app. */
export async function superAdminEmails(db: Db, env: Env = process.env): Promise<string[]> {
  const all = new Set(envSuperAdmins(env));
  for (const s of await listStaff(db, env)) if (s.role === "super_admin") all.add(String(s.email).toLowerCase());
  return [...all].sort();
}

/**
 * Saves a host's request and queues one email to each super admin. Refused past MAX_OPEN requests still `new`; the
 * count and the insert are one statement, so two quick submits can't both slip past the cap.
 */
export async function createRequest(db: Db, hostId: string, input: RequestInput, now: Date, env: Env = process.env): Promise<IntegrationRequest> {
  if (!UUID.test(hostId)) throw new IntegrationRequestError("not_found");
  const what = field(input.what, LIMITS.what, true, "what")!;
  const details = field(input.details, LIMITS.details, true, "details")!;
  const contact = field(input.contact, LIMITS.contact, true, "contact")!;
  const phone = field(input.phone, LIMITS.phone, false, "phone");
  const { rows: [r] } = await db.query(
    `insert into integration_requests (host_id, what, details, contact, phone, created_at, updated_at)
     select $1, $2, $3, $4, $5, $6, $6
     where (select count(*) from integration_requests where host_id = $1 and status = 'new') < $7
     returning *`,
    [hostId, what, details, contact, phone, now, MAX_OPEN]);
  if (!r) throw new IntegrationRequestError("too_many");
  for (const email of await superAdminEmails(db, env)) {
    await db.query(
      `insert into notifications (booking_id, user_id, channel, kind, recipient, send_at, dedupe_key)
       values (null, $1, 'email', 'integration_request_admin', $2, $3, $4) on conflict (dedupe_key) do nothing`,
      [hostId, email, now, `integration_request_admin:${r.id}:${email}`]);
  }
  return toRequest(r);
}

/** The signed-in host's own requests, newest first. */
export async function listForHost(db: Db, hostId: string): Promise<IntegrationRequest[]> {
  if (!UUID.test(hostId)) return [];
  const { rows } = await db.query("select * from integration_requests where host_id = $1 order by created_at desc limit 50", [hostId]);
  return rows.map(toRequest);
}

/** Every request for the admin page, newest first, optionally one status. */
export async function listAll(db: Db, status?: string): Promise<AdminRequestRow[]> {
  const filter = status && (REQUEST_STATUSES as readonly string[]).includes(status) ? status : null;
  const { rows } = await db.query(
    `select r.*, u.name as host_name, u.email as host_email from integration_requests r join users u on u.id = r.host_id
     where ($1::text is null or r.status = $1) order by r.created_at desc limit 200`, [filter]);
  return rows.map((r) => ({ ...toRequest(r), hostName: r.host_name ?? null, hostEmail: r.host_email }));
}

export async function getRequest(db: Db, id: string): Promise<IntegrationRequest | null> {
  if (!UUID.test(id)) return null;
  const { rows: [r] } = await db.query("select * from integration_requests where id = $1", [id]);
  return r ? toRequest(r) : null;
}

/**
 * A super admin moves a request on and leaves a note. The host is emailed when the status changes (a note alone
 * doesn't email them), and the change is written to the audit log.
 */
export async function updateRequest(db: Db, actor: Actor, id: string, status: string, note: string | null | undefined, now: Date): Promise<IntegrationRequest> {
  if (!can(actor.role, "manage_requests")) throw new IntegrationRequestError("not_allowed");
  if (!(REQUEST_STATUSES as readonly string[]).includes(status)) throw new IntegrationRequestError("invalid", "status");
  const before = await getRequest(db, id);
  if (!before) throw new IntegrationRequestError("not_found");
  const adminNote = field(note, LIMITS.note, false, "note");
  const { rows: [r] } = await db.query(
    "update integration_requests set status = $2, admin_note = $3, updated_at = $4 where id = $1 returning *",
    [id, status, adminNote, now]);
  await audit(db, actor, "integration_request.update", "integration_request", id, { status, from: before.status });
  if (before.status !== status) {
    const { rows: [u] } = await db.query("select email from users where id = $1 and deleted_at is null", [before.hostId]);
    if (u) {
      await db.query(
        `insert into notifications (booking_id, user_id, channel, kind, recipient, send_at, dedupe_key)
         values (null, $1, 'email', 'integration_request_host', $2, $3, $4) on conflict (dedupe_key) do nothing`,
        [before.hostId, u.email, now, `integration_request_host:${id}:${status}:${now.toISOString()}`]);
    }
  }
  return toRequest(r);
}

/** Reads the request id (and, for the host's email, the status it was sent for) back out of an outbox dedupe key. */
export function parseRequestKey(key: string): { kind: "admin" | "host"; id: string; status: RequestStatus | null } | null {
  const admin = /^integration_request_admin:([0-9a-f-]{36}):/.exec(key);
  if (admin) return { kind: "admin", id: admin[1], status: null };
  const host = /^integration_request_host:([0-9a-f-]{36}):(new|quoted|accepted|declined|done):/.exec(key);
  if (host) return { kind: "host", id: host[1], status: host[2] as RequestStatus };
  return null;
}
