import { NextResponse, type NextRequest } from "next/server";
import { authEnabled, publicUrl } from "@/lib/auth/auth";
import { requireHost } from "@/lib/auth/session";
import { getPool } from "@/lib/data/pg-store";
import { addHostFile, MAX_QUESTION_FILE_BYTES } from "@/lib/questions/files";

export const dynamic = "force-dynamic";

/**
 * The host attaches a file to their answer (B32) from the dashboard, then goes back to the question. Only the signed-in
 * host who owns the question; the session cookie is SameSite=Lax and the Origin must be ours. Not a server action, so the
 * 3 MB server-action limit stays.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const back = (result: string) => NextResponse.redirect(publicUrl(`/dashboard/questions?result=${result}#q-${encodeURIComponent(id)}`, request), 303);
  const origin = request.headers.get("origin");
  if (origin && origin !== publicUrl("/", request).origin) return new NextResponse("Forbidden.", { status: 403 });
  const host = await requireHost();
  if (!authEnabled()) return back("demo");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_QUESTION_FILE_BYTES + 64 * 1024) return back("file_too_big");
  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return back("file_bad_type");
  }
  if (!(file instanceof File) || file.size === 0) return back("file_none");
  if (file.size > MAX_QUESTION_FILE_BYTES) return back("file_too_big");
  const result = await addHostFile(getPool(process.env.DATABASE_URL as string), host.id, id, { filename: file.name, data: new Uint8Array(await file.arrayBuffer()) });
  return back(`file_${result}`);
}
