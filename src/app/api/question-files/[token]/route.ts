import { NextResponse, type NextRequest } from "next/server";
import { authEnabled, publicUrl } from "@/lib/auth/auth";
import { getPool } from "@/lib/data/pg-store";
import { addGuestFile, MAX_QUESTION_FILE_BYTES } from "@/lib/questions/files";

export const dynamic = "force-dynamic";

/**
 * The guest attaches a file to their question (B32), by its private token: from the ask form (fetch, answered with JSON) or
 * from their question page (a plain form, sent back to the page). Only from our own pages.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const wantsJson = (request.headers.get("accept") ?? "").includes("application/json");
  const answer = (result: string, status = 200) => wantsJson
    ? NextResponse.json({ result }, { status })
    : NextResponse.redirect(publicUrl(`/q/${encodeURIComponent(token)}?result=${result}#files`, request), 303);
  const origin = request.headers.get("origin");
  if (origin && origin !== publicUrl("/", request).origin) return new NextResponse("Forbidden.", { status: 403 });
  if (!authEnabled()) return answer("not_found", 404);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_QUESTION_FILE_BYTES + 64 * 1024) return answer("too_big", 413);
  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return answer("bad_type", 400);
  }
  if (!(file instanceof File) || file.size === 0) return answer("no_file", 400);
  if (file.size > MAX_QUESTION_FILE_BYTES) return answer("too_big", 413);
  const result = await addGuestFile(getPool(process.env.DATABASE_URL as string), token, { filename: file.name, data: new Uint8Array(await file.arrayBuffer()) });
  return answer(result, result === "saved" ? 200 : result === "not_found" ? 404 : 409);
}
