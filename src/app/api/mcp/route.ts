import type { NextRequest } from "next/server";
import { liveApiDeps } from "@/lib/api/deps";
import { handleMcpRequest, type OpenTimes } from "@/lib/api/mcp";
import { handleGetSlots } from "@/lib/booking";
import { store } from "@/lib/data";

export const dynamic = "force-dynamic";

/** The key owner's own event type, through the same slot engine as their booking page. */
const openTimes: OpenTimes = async (ctx, a) => {
  const { rows: [u] } = await ctx.db.query("select slug from users where id = $1", [ctx.userId]);
  if (!u?.slug) return { status: 404, body: { error: "not_found", message: "No booking page on this account yet." } };
  const params = new URLSearchParams({ slug: u.slug, event: a.event, from: a.from, to: a.to });
  if (a.timezone) params.set("tz", a.timezone);
  if (a.duration !== null) params.set("duration", String(a.duration));
  const { status, body } = await handleGetSlots(store, params, ctx.now);
  return { status, body };
};

/** B26: the connector for AI assistants (MCP, Streamable HTTP, stateless, JSON answers). */
export async function POST(request: NextRequest) {
  return handleMcpRequest(request, { ...liveApiDeps(request), openTimes });
}

/** No server-sent event stream: this server never starts a message of its own. */
export async function GET() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}

export async function DELETE() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}
