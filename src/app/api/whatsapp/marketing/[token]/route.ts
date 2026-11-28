import { NextResponse, type NextRequest } from "next/server";
import { tokenKey } from "@/lib/crypto/seal";
import { getPool } from "@/lib/data/pg-store";
import { handleMarketingWebhook, verifyMarketingWebhook } from "@/lib/wa-marketing/marketing";

// B27: the webhook a host points their own WhatsApp Business app at, so STOP replies and delivery statuses for their
// campaigns reach Hourhand. The token in the path picks the host; every POST is checked against that host's app secret.
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ token: string }> };

export async function GET(request: NextRequest, { params }: Ctx) {
  if (!process.env.DATABASE_URL) return new NextResponse("not configured", { status: 503 });
  const q = request.nextUrl.searchParams;
  const challenge = await verifyMarketingWebhook(getPool(process.env.DATABASE_URL), (await params).token, q.get("hub.mode"), q.get("hub.verify_token"), q.get("hub.challenge"));
  return challenge === null ? new NextResponse("forbidden", { status: 403 }) : new NextResponse(challenge, { status: 200, headers: { "content-type": "text/plain" } });
}

export async function POST(request: Request, { params }: Ctx) {
  if (!process.env.DATABASE_URL) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  try {
    const ok = await handleMarketingWebhook(getPool(process.env.DATABASE_URL), tokenKey(), (await params).token, await request.text(), request.headers.get("x-hub-signature-256"), new Date());
    return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "forbidden" }, { status: 403 });
  } catch (error) {
    console.error("[whatsapp] campaign webhook failed; Meta will retry", error);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
