import { NextResponse, type NextRequest } from "next/server";
import { authEnabled } from "@/lib/auth/auth";
import { getPool } from "@/lib/data/pg-store";
import { attachmentHeaders, guestFile } from "@/lib/questions/files";

export const dynamic = "force-dynamic";

/** A file on the guest's question (B32): their own, or the host's once the answer is sent. Always a download. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ token: string; file: string }> }) {
  const { token, file } = await params;
  const f = authEnabled() ? await guestFile(getPool(process.env.DATABASE_URL as string), token, file) : null;
  if (!f) return new NextResponse("Not found.", { status: 404 });
  return new NextResponse(new Uint8Array(f.data), { headers: attachmentHeaders(f) });
}
