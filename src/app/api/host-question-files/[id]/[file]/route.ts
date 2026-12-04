import { NextResponse, type NextRequest } from "next/server";
import { authEnabled } from "@/lib/auth/auth";
import { requireHost } from "@/lib/auth/session";
import { getPool } from "@/lib/data/pg-store";
import { attachmentHeaders, hostFile } from "@/lib/questions/files";

export const dynamic = "force-dynamic";

/** A file on one of the signed-in host's questions (B32), either side. Always a download. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string; file: string }> }) {
  const { file } = await params;
  const host = await requireHost();
  const f = authEnabled() ? await hostFile(getPool(process.env.DATABASE_URL as string), host.id, file) : null;
  if (!f) return new NextResponse("Not found.", { status: 404 });
  return new NextResponse(new Uint8Array(f.data), { headers: attachmentHeaders(f) });
}
