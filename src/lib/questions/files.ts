import { createHash } from "node:crypto";
import type pg from "pg";
import { fileTypeFor } from "../products/products";

// Files with a question (B32, like Topmate's Priority DM attachments). The guest attaches up to 3 files to their question
// (from the ask form, or later from their private page while the question waits for an answer); the host attaches up to 3
// to their answer, and the guest sees those only once the answer is sent. Files are kept in Postgres like product files,
// with the same allowed types (the content must match the extension).

type Db = Pick<pg.Pool, "query">;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[0-9a-f]{48}$/;

export const MAX_QUESTION_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_FILES_PER_SIDE = 3;
/** All files on one host's questions, both sides. */
export const MAX_HOST_QUESTION_BYTES = 200 * 1024 * 1024;

export type FileSide = "guest" | "host";
export interface QuestionFile { id: string; questionId: string; side: FileSide; filename: string; mime: string; sizeBytes: number; createdAt: Date }
export type QuestionFileRefused = "not_found" | "closed" | "too_many" | "too_big" | "bad_type" | "host_full";

const toFile = (r: Record<string, unknown>): QuestionFile => ({
  id: r.id as string, questionId: r.question_id as string, side: r.side as FileSide, filename: r.filename as string, mime: r.mime as string,
  sizeBytes: r.size_bytes as number, createdAt: r.created_at as Date,
});
const META = "f.id, f.question_id, f.side, f.filename, f.mime, f.size_bytes, f.created_at";

/** Stores one file on a question that is still waiting, if the side has room and the host is under their limit. */
async function addFile(db: Db, q: { id: string; host_id: string }, side: FileSide, file: { filename: string; data: Uint8Array }): Promise<"saved" | QuestionFileRefused> {
  if (file.data.length > MAX_QUESTION_FILE_BYTES) return "too_big";
  const mime = fileTypeFor(file.filename, file.data);
  if (!mime) return "bad_type";
  const { rows: [{ n }] } = await db.query("select count(*)::int as n from question_files where question_id = $1 and side = $2", [q.id, side]);
  if (n >= MAX_FILES_PER_SIDE) return "too_many";
  // Files on questions that were never paid for are dropped (see dropUnpaidFiles), so they don't count here.
  const { rows: [{ used }] } = await db.query(
    `select coalesce(sum(f.size_bytes), 0)::bigint as used from question_files f join questions q on q.id = f.question_id
      where f.host_id = $1 and q.status <> 'failed'`, [q.host_id]);
  if (Number(used) + file.data.length > MAX_HOST_QUESTION_BYTES) return "host_full";
  const filename = file.filename.replace(/[\\/\r\n"]/g, "_").slice(-200) || "file";
  const sha = createHash("sha256").update(file.data).digest("hex");
  await db.query(
    `insert into question_files (question_id, host_id, side, filename, mime, size_bytes, data, sha256) values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [q.id, q.host_id, side, filename, mime, file.data.length, Buffer.from(file.data), sha]);
  return "saved";
}

/** The guest attaches a file, by their question's private token, before it is paid for or while it waits for an answer. */
export async function addGuestFile(db: Db, token: string, file: { filename: string; data: Uint8Array }): Promise<"saved" | QuestionFileRefused> {
  if (!TOKEN.test(token)) return "not_found";
  const { rows: [q] } = await db.query("select id, host_id, status from questions where token = $1", [token]);
  if (!q) return "not_found";
  if (q.status !== "pending" && q.status !== "open") return "closed";
  return addFile(db, q, "guest", file);
}

/** The host attaches a file to their answer, while the question is still open. */
export async function addHostFile(db: Db, hostId: string, questionId: string, file: { filename: string; data: Uint8Array }): Promise<"saved" | QuestionFileRefused> {
  if (!UUID.test(questionId) || !UUID.test(hostId)) return "not_found";
  const { rows: [q] } = await db.query("select id, host_id, status from questions where id = $1 and host_id = $2", [questionId, hostId]);
  if (!q) return "not_found";
  if (q.status !== "open") return "closed";
  return addFile(db, q, "host", file);
}

/** The host takes a file off their answer before sending it. */
export async function removeHostFile(db: Db, hostId: string, fileId: string): Promise<"removed" | "not_found" | "closed"> {
  if (!UUID.test(fileId) || !UUID.test(hostId)) return "not_found";
  const { rows: [f] } = await db.query(
    `select f.id, q.status from question_files f join questions q on q.id = f.question_id where f.id = $1 and f.host_id = $2 and f.side = 'host'`, [fileId, hostId]);
  if (!f) return "not_found";
  if (f.status !== "open") return "closed";
  await db.query("delete from question_files where id = $1", [fileId]);
  return "removed";
}

/** The files on a host's questions, by question id (both sides, without their content). */
export async function filesForQuestions(db: Db, hostId: string, questionIds: string[]): Promise<Map<string, QuestionFile[]>> {
  const ids = questionIds.filter((id) => UUID.test(id));
  const byQuestion = new Map<string, QuestionFile[]>();
  if (!ids.length || !UUID.test(hostId)) return byQuestion;
  const { rows } = await db.query(`select ${META} from question_files f where f.host_id = $1 and f.question_id = any($2::uuid[]) order by f.created_at`, [hostId, ids]);
  for (const f of rows.map(toFile)) byQuestion.set(f.questionId, [...(byQuestion.get(f.questionId) ?? []), f]);
  return byQuestion;
}

/** What the guest sees by their token: their own files always, the host's only once the answer is sent. */
export async function filesByToken(db: Db, token: string): Promise<QuestionFile[]> {
  if (!TOKEN.test(token)) return [];
  const { rows } = await db.query(
    `select ${META} from question_files f join questions q on q.id = f.question_id
      where q.token = $1 and (f.side = 'guest' or q.status = 'answered') order by f.side desc, f.created_at`, [token]);
  return rows.map(toFile);
}

export interface FileContent { filename: string; mime: string; data: Buffer }

/** One file for the guest, under the same rule as filesByToken. */
export async function guestFile(db: Db, token: string, fileId: string): Promise<FileContent | null> {
  if (!TOKEN.test(token) || !UUID.test(fileId)) return null;
  const { rows: [r] } = await db.query(
    `select f.filename, f.mime, f.data from question_files f join questions q on q.id = f.question_id
      where q.token = $1 and f.id = $2 and (f.side = 'guest' or q.status = 'answered')`, [token, fileId]);
  return r ? { filename: r.filename, mime: r.mime, data: r.data } : null;
}

/** One file on the host's own question, either side. */
export async function hostFile(db: Db, hostId: string, fileId: string): Promise<FileContent | null> {
  if (!UUID.test(hostId) || !UUID.test(fileId)) return null;
  const { rows: [r] } = await db.query("select filename, mime, data from question_files where id = $1 and host_id = $2", [fileId, hostId]);
  return r ? { filename: r.filename, mime: r.mime, data: r.data } : null;
}

/** Drops the files of a question that was never paid for (called when the job runner marks it failed). */
export async function dropUnpaidFiles(db: Db, questionId: string): Promise<void> {
  await db.query("delete from question_files f using questions q where q.id = f.question_id and q.id = $1 and q.status = 'failed'", [questionId]);
}

/** Headers for serving a stored file: always an attachment, never run in the page, never cached. */
export function attachmentHeaders(f: FileContent): Record<string, string> {
  const ascii = f.filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return {
    "content-type": f.mime, "content-length": String(f.data.length),
    "content-disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.filename)}`,
    "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "cache-control": "private, no-store",
  };
}
