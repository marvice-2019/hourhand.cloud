// B29: custom integration requests, against real Postgres (only with TEST_DATABASE_URL; uses its own database
// <name>_ireq, dropped and recreated on every run).
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migrate } from "../../../scripts/migrate";
import { seed } from "../../../scripts/seed";
import { createPgStore } from "../data/pg-store";
import type { User } from "../data/types";
import { renderIntegrationRequestAdminMail } from "../mail/templates";
import type { Actor } from "../admin/roles";
import { renderIntegrationRequest } from "./mail";
import { createRequest, IntegrationRequestError, LIMITS, listAll, listForHost, MAX_OPEN, parseRequestKey, superAdminEmails, updateRequest } from "./requests";

const BASE = process.env.TEST_DATABASE_URL;
const ENV = { SUPER_ADMIN_EMAILS: "Boss@Example.in, second@example.in" };
const input = { what: "Tally", details: "Push each paid booking into Tally as a sales voucher.", contact: "priya@example.in", phone: "+91 98450 00000" };

describe.skipIf(!BASE)("Custom integration requests (Postgres)", () => {
  let pool: pg.Pool;
  let priya: User;
  let arun: User;
  let superAdmin: Actor;
  const now = new Date("2031-05-01T04:00:00Z");
  const outbox = async (kind: string) =>
    (await pool.query("select recipient, user_id, dedupe_key from notifications where kind = $1 order by recipient", [kind])).rows;

  beforeAll(async () => {
    const u = new URL(BASE!);
    const name = `${u.pathname.slice(1)}_ireq`;
    if (!/^[a-z0-9_]*test[a-z0-9_]*$/.test(name)) throw new Error(`TEST_DATABASE_URL must name a test database, got "${name}"`);
    u.pathname = `/${name}`;
    const admin = new URL(BASE!);
    admin.pathname = "/postgres";
    const client = new pg.Client({ connectionString: admin.toString() });
    await client.connect();
    try {
      await client.query(`drop database if exists ${name} with (force)`);
      await client.query(`create database ${name}`);
    } finally {
      await client.end();
    }
    await migrate(u.toString());
    await seed(u.toString());
    pool = new pg.Pool({ connectionString: u.toString() });
    const store = createPgStore(pool);
    priya = (await store.getUserBySlug("priya"))!;
    arun = (await store.getUserBySlug("arun"))!;
    superAdmin = { id: arun.id, email: arun.email, role: "super_admin" };
  });
  afterAll(async () => {
    await pool?.end();
  });
  beforeEach(async () => {
    await pool.query("delete from integration_requests; delete from notifications; delete from admin_audit");
  });

  it("saves a request, trimmed, and emails every super admin once", async () => {
    const r = await createRequest(pool, priya.id, { ...input, what: "  Tally  " }, now, ENV);
    expect(r).toMatchObject({ hostId: priya.id, what: "Tally", status: "new", phone: "+91 98450 00000" });
    const mails = await outbox("integration_request_admin");
    expect(mails.map((m) => m.recipient)).toEqual(["boss@example.in", "second@example.in"]);
    expect(mails.every((m) => m.user_id === priya.id)).toBe(true);
    expect(parseRequestKey(mails[0].dedupe_key)).toEqual({ kind: "admin", id: r.id, status: null });
  });

  it("adds super admins granted in the app to the list", async () => {
    await pool.query("insert into staff_roles (user_id, role) values ($1, 'super_admin')", [priya.id]);
    try {
      expect(await superAdminEmails(pool, ENV)).toEqual(["boss@example.in", priya.email.toLowerCase(), "second@example.in"].sort());
    } finally {
      await pool.query("delete from staff_roles where user_id = $1", [priya.id]);
    }
  });

  it("refuses empty or overlong fields, and leaves phone optional", async () => {
    for (const bad of [{ what: " " }, { details: "" }, { contact: "" }, { what: "x".repeat(LIMITS.what + 1) }, { details: "x".repeat(LIMITS.details + 1) }, { phone: "9".repeat(LIMITS.phone + 1) }]) {
      await expect(createRequest(pool, priya.id, { ...input, ...bad }, now, ENV)).rejects.toMatchObject({ name: "IntegrationRequestError", code: "invalid" });
    }
    const r = await createRequest(pool, priya.id, { ...input, phone: "" }, now, ENV);
    expect(r.phone).toBeNull();
  });

  it(`allows at most ${MAX_OPEN} requests waiting at once, and frees a slot when one moves on`, async () => {
    const made = [];
    for (let i = 0; i < MAX_OPEN; i++) made.push(await createRequest(pool, priya.id, { ...input, what: `App ${i}` }, now, ENV));
    await expect(createRequest(pool, priya.id, input, now, ENV)).rejects.toBeInstanceOf(IntegrationRequestError);
    await expect(createRequest(pool, priya.id, input, now, ENV)).rejects.toMatchObject({ code: "too_many" });
    // Another host's cap is their own.
    await createRequest(pool, arun.id, input, now, ENV);
    await updateRequest(pool, superAdmin, made[0].id, "quoted", null, now);
    await createRequest(pool, priya.id, input, now, ENV);
  });

  it("shows a host only their own requests", async () => {
    await createRequest(pool, priya.id, input, now, ENV);
    await createRequest(pool, arun.id, { ...input, what: "Zoho Books" }, now, ENV);
    expect((await listForHost(pool, priya.id)).map((r) => r.what)).toEqual(["Tally"]);
    expect((await listForHost(pool, arun.id)).map((r) => r.what)).toEqual(["Zoho Books"]);
    expect(await listForHost(pool, "not-a-uuid")).toEqual([]);
    const all = await listAll(pool);
    expect(all).toHaveLength(2);
    expect(all.find((r) => r.hostId === priya.id)?.hostEmail).toBe(priya.email);
    expect((await listAll(pool, "quoted"))).toHaveLength(0);
  });

  it("lets only a super admin move a request on, logs it, and emails the host on a status change only", async () => {
    const r = await createRequest(pool, priya.id, input, now, ENV);
    await expect(updateRequest(pool, { ...superAdmin, role: "admin" }, r.id, "quoted", null, now)).rejects.toMatchObject({ code: "not_allowed" });
    await expect(updateRequest(pool, superAdmin, r.id, "maybe", null, now)).rejects.toMatchObject({ code: "invalid" });
    await expect(updateRequest(pool, superAdmin, "6f1c0e8e-0000-4000-8000-000000000000", "quoted", null, now)).rejects.toMatchObject({ code: "not_found" });

    const quoted = await updateRequest(pool, superAdmin, r.id, "quoted", "  ₹25,000 one-time, 2 weeks.  ", now);
    expect(quoted).toMatchObject({ status: "quoted", adminNote: "₹25,000 one-time, 2 weeks." });
    let host = await outbox("integration_request_host");
    expect(host).toHaveLength(1);
    expect(host[0].recipient).toBe(priya.email);
    expect(parseRequestKey(host[0].dedupe_key)).toEqual({ kind: "host", id: r.id, status: "quoted" });

    // A note alone doesn't email the host again.
    await updateRequest(pool, superAdmin, r.id, "quoted", "Updated note", new Date(now.getTime() + 60_000));
    host = await outbox("integration_request_host");
    expect(host).toHaveLength(1);
    const { rows: log } = await pool.query("select action, target_id, detail from admin_audit order by at");
    expect(log.map((l) => l.action)).toEqual(["integration_request.update", "integration_request.update"]);
    expect(log[0].detail).toMatchObject({ status: "quoted", from: "new" });
  });

  it("builds the admin email with the request text escaped, and the host email only while the status still holds", async () => {
    const r = await createRequest(pool, priya.id, { ...input, details: `<script>alert("x")</script> & more` }, now, ENV);
    const [admin] = await outbox("integration_request_admin");
    const mail = await renderIntegrationRequest(pool, admin, "https://hourhand.test");
    if ("skip" in mail) throw new Error(mail.skip);
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).toContain("&lt;script&gt;");
    expect(mail.text).toContain(`<script>alert("x")</script> & more`);
    expect(mail.html).toContain("https://hourhand.test/admin/requests");

    await updateRequest(pool, superAdmin, r.id, "declined", "Not possible with their API.", now);
    const [hostMail] = await outbox("integration_request_host");
    const sent = await renderIntegrationRequest(pool, hostMail, "https://hourhand.test");
    if ("skip" in sent) throw new Error(sent.skip);
    expect(sent.text).toContain("Not possible with their API.");
    expect(sent.text).toContain("https://hourhand.test/dashboard/integrations#custom");

    // Moved on again: the older status email is skipped, the newer one sends.
    await updateRequest(pool, superAdmin, r.id, "new", null, new Date(now.getTime() + 60_000));
    expect(await renderIntegrationRequest(pool, hostMail, "https://hourhand.test")).toEqual({ skip: "request is new" });
  });

  it("puts the host and every field in the admin email", () => {
    const mail = renderIntegrationRequestAdminMail({ hostName: "Priya", hostEmail: "p@example.in", what: "Tally", details: "Vouchers", contact: "c@example.in", phone: null, adminUrl: "https://x/admin/requests" });
    expect(mail.subject).toBe("Custom integration request from Priya");
    for (const s of ["Priya (p@example.in)", "Tally", "Vouchers", "c@example.in"]) expect(mail.text).toContain(s);
    expect(mail.text).not.toContain("Phone");
  });
});
