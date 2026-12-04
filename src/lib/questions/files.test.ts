// B32: files with a question, against real Postgres (only with TEST_DATABASE_URL; uses its own database <name>_qf, dropped
// and recreated on every run).
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../../../scripts/migrate";
import { seed } from "../../../scripts/seed";
import { createPgStore } from "../data/pg-store";
import type { User } from "../data/types";
import { renderQuestionMail } from "../mail/templates";
import { keyPairAuth } from "../payments/host-razorpay";
import { razorpayOrders } from "../payments/razorpay-orders";
import {
  addGuestFile, addHostFile, filesByToken, filesForQuestions, guestFile, hostFile, MAX_FILES_PER_SIDE, MAX_QUESTION_FILE_BYTES, removeHostFile,
} from "./files";
import { answerQuestion, declineQuestion, publicOffer, questionByToken, runQuestionJobs, saveOffer, startQuestion } from "./questions";

const BASE = process.env.TEST_DATABASE_URL;
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

describe.skipIf(!BASE)("files with a question (Postgres)", () => {
  let pool: pg.Pool;
  let priya: User;
  let arun: User;
  let n = 0;
  const ask = (o: Record<string, unknown> = {}) => ({ name: "Asha", email: "asha@example.in", question: "Can you look at my CV?", idempotencyKey: `qf-${n++}-${Math.random()}`, ...o });
  const free = { auth: null, orders: null };

  beforeAll(async () => {
    const u = new URL(BASE!);
    const name = `${u.pathname.slice(1)}_qf`;
    if (!/^[a-z0-9_]*test[a-z0-9_]*$/.test(name)) throw new Error(`TEST_DATABASE_URL must name a test database, got "${name}"`);
    u.pathname = `/${name}`;
    const root = new URL(BASE!);
    root.pathname = "/postgres";
    const c = new pg.Client({ connectionString: root.toString() });
    await c.connect();
    try {
      await c.query(`drop database if exists ${name} with (force)`);
      await c.query(`create database ${name}`);
    } finally {
      await c.end();
    }
    await migrate(u.toString());
    await seed(u.toString());
    pool = new pg.Pool({ connectionString: u.toString() });
    const store = createPgStore(pool);
    priya = (await store.getUserBySlug("priya"))!;
    arun = (await store.getUserBySlug("arun"))!;
    await saveOffer(pool, priya.id, { active: true, priceMinor: 0, responseDays: 3, intro: "" });
  });

  afterAll(async () => {
    await pool?.end();
  });

  it("lets the guest attach up to 3 allowed files while the question waits, and nobody else open them", async () => {
    const found = (await publicOffer(pool, "priya"))!;
    const a = await startQuestion({ pool, ...free }, found, ask(), new Date());
    expect(await addGuestFile(pool, a.token, { filename: "cv.pdf", data: PDF })).toBe("saved");
    expect(await addGuestFile(pool, a.token, { filename: "cv.exe", data: PDF })).toBe("bad_type");
    expect(await addGuestFile(pool, a.token, { filename: "fake.pdf", data: PNG })).toBe("bad_type");
    expect(await addGuestFile(pool, a.token, { filename: "big.pdf", data: new Uint8Array(MAX_QUESTION_FILE_BYTES + 1) })).toBe("too_big");
    expect(await addGuestFile(pool, "0".repeat(48), { filename: "cv.pdf", data: PDF })).toBe("not_found");
    expect(await addGuestFile(pool, a.token, { filename: "shot.png", data: PNG })).toBe("saved");
    expect(await addGuestFile(pool, a.token, { filename: "a/b\\c\".pdf", data: PDF })).toBe("saved");
    expect(await addGuestFile(pool, a.token, { filename: "four.pdf", data: PDF })).toBe("too_many");

    const files = await filesByToken(pool, a.token);
    expect(files.map((f) => [f.side, f.filename, f.mime])).toEqual([
      ["guest", "cv.pdf", "application/pdf"], ["guest", "shot.png", "image/png"], ["guest", "a_b_c_.pdf", "application/pdf"],
    ]);
    const q = (await questionByToken(pool, a.token))!;
    expect((await filesForQuestions(pool, priya.id, [q.id])).get(q.id)).toHaveLength(MAX_FILES_PER_SIDE);
    expect((await filesForQuestions(pool, arun.id, [q.id])).size).toBe(0);
    const got = await guestFile(pool, a.token, files[0].id);
    expect(new Uint8Array(got!.data)).toEqual(PDF);
    expect(await hostFile(pool, priya.id, files[0].id)).toMatchObject({ filename: "cv.pdf" });
    expect(await hostFile(pool, arun.id, files[0].id)).toBeNull();
    expect(await guestFile(pool, "1".repeat(48), files[0].id)).toBeNull();
  });

  it("keeps the host's files from the guest until the answer is sent, and sends a link with it", async () => {
    const found = (await publicOffer(pool, "priya"))!;
    const a = await startQuestion({ pool, ...free }, found, ask({ question: "What should I read first?" }), new Date());
    const q = (await questionByToken(pool, a.token))!;
    expect(await addHostFile(pool, arun.id, q.id, { filename: "notes.pdf", data: PDF })).toBe("not_found");
    expect(await addHostFile(pool, priya.id, q.id, { filename: "notes.pdf", data: PDF })).toBe("saved");
    expect(await addHostFile(pool, priya.id, q.id, { filename: "extra.pdf", data: PDF })).toBe("saved");
    const [notes, extra] = (await filesForQuestions(pool, priya.id, [q.id])).get(q.id)!;
    expect(await filesByToken(pool, a.token)).toEqual([]);
    expect(await guestFile(pool, a.token, notes.id)).toBeNull();
    expect(await removeHostFile(pool, arun.id, extra.id)).toBe("not_found");
    expect(await removeHostFile(pool, priya.id, extra.id)).toBe("removed");

    // An answer of files and a link alone is fine; a link must be https.
    expect(await answerQuestion(pool, priya.id, q.id, "", new Date(), "http://loom.example.com/v")).toBe("bad_link");
    expect(await answerQuestion(pool, priya.id, q.id, "", new Date(), "https://loom.example.com/v/1")).toBe("answered");
    expect(await questionByToken(pool, a.token)).toMatchObject({ status: "answered", answer: null, answerLink: "https://loom.example.com/v/1" });
    expect((await filesByToken(pool, a.token)).map((f) => [f.side, f.filename])).toEqual([["host", "notes.pdf"]]);
    expect(await guestFile(pool, a.token, notes.id)).toMatchObject({ filename: "notes.pdf" });
    // Once it's answered, nothing more can be attached or taken off.
    expect(await addHostFile(pool, priya.id, q.id, { filename: "late.pdf", data: PDF })).toBe("closed");
    expect(await addGuestFile(pool, a.token, { filename: "late.pdf", data: PDF })).toBe("closed");
    expect(await removeHostFile(pool, priya.id, notes.id)).toBe("closed");
  });

  it("refuses an empty answer unless the host attached a file", async () => {
    const found = (await publicOffer(pool, "priya"))!;
    const a = await startQuestion({ pool, ...free }, found, ask(), new Date());
    const q = (await questionByToken(pool, a.token))!;
    expect(await answerQuestion(pool, priya.id, q.id, "  ", new Date())).toBe("empty");
    await addHostFile(pool, priya.id, q.id, { filename: "plan.pdf", data: PDF });
    expect(await answerQuestion(pool, priya.id, q.id, "  ", new Date())).toBe("answered");
    // A declined question's files stay for the host, and the guest still sees only their own.
    const b = await startQuestion({ pool, ...free }, found, ask(), new Date());
    await addGuestFile(pool, b.token, { filename: "cv.pdf", data: PDF });
    const qb = (await questionByToken(pool, b.token))!;
    await addHostFile(pool, priya.id, qb.id, { filename: "draft.pdf", data: PDF });
    expect(await declineQuestion(pool, priya.id, qb.id, new Date())).toBe("declined");
    expect((await filesByToken(pool, b.token)).map((f) => f.side)).toEqual(["guest"]);
  });

  it("drops the files of a question that was never paid for", async () => {
    await saveOffer(pool, priya.id, { active: true, priceMinor: 49_900, responseDays: 3, intro: "" });
    const found = (await publicOffer(pool, "priya"))!;
    const auth = keyPairAuth("rzp_test_QuestionFiles1", "qf-secret");
    const fetchImpl = (async (url: string, init: RequestInit) => {
      const path = new URL(url).pathname;
      if ((init.method ?? "GET") === "POST" && path === "/v1/orders") {
        const body = JSON.parse(String(init.body));
        return new Response(JSON.stringify({ id: `order_qf${Math.random().toString(36).slice(2, 8)}`, amount: body.amount, currency: body.currency, status: "created" }));
      }
      return new Response(JSON.stringify({ items: [] }));
    }) as unknown as typeof fetch;
    const orders = razorpayOrders(auth, { baseUrl: "https://rp.fake", fetchImpl });
    const unpaid = await startQuestion({ pool, auth, orders }, found, ask(), new Date());
    expect(await addGuestFile(pool, unpaid.token, { filename: "cv.pdf", data: PDF })).toBe("saved");
    expect(await runQuestionJobs({ pool, authFor: async () => auth, ordersFor: () => orders }, new Date(Date.now() + 2 * 86_400_000))).toMatchObject({ failed: 1 });
    expect((await questionByToken(pool, unpaid.token))?.status).toBe("failed");
    expect(await filesByToken(pool, unpaid.token)).toEqual([]);
    await saveOffer(pool, priya.id, { active: true, priceMinor: 0, responseDays: 3, intro: "" });
  });
});

describe("question emails with files", () => {
  const base = {
    hostName: "Priya", hostEmail: "priya@example.in", guestName: "Asha", guestEmail: "asha@example.in", question: "Can you look at my CV?", answer: null,
    priceMinor: 0, dueAt: null, timezone: "Asia/Kolkata", guestUrl: "https://h/q/t", dashboardUrl: "https://h/dashboard/questions",
  };
  it("tells the guest about the link and the files, and the host how many files came", () => {
    const answer = renderQuestionMail("question_answer_guest", { ...base, answerLink: "https://loom.example.com/v/1", answerFiles: 2 });
    expect(answer.text).toContain("https://loom.example.com/v/1");
    expect(answer.text).toContain("2 files, on your page");
    expect(answer.text).toContain("https://h/q/t");
    expect(renderQuestionMail("question_host", { ...base, guestFiles: 3 }).text).toContain("Files attached");
    expect(renderQuestionMail("question_host", base).text).not.toContain("Files attached");
  });
});
