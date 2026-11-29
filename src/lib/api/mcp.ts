// B26: a connector for AI assistants (Model Context Protocol). A host adds https://<site>/api/mcp to Claude, ChatGPT or
// any MCP client with one of their API keys (B14) as the bearer token, and the assistant can read their account: event
// types, bookings, open times, paid questions and product orders. Read-only by design: nothing here books, cancels or
// messages anyone. Stateless Streamable HTTP: every POST carries one JSON-RPC message and gets one JSON answer.
import type pg from "pg";
import { createRateLimiter, rateLimiter } from "../rate-limit";
import { API_LIMIT } from "./http";
import { authenticateApiKey } from "./keys";
import { BOOKING_STATUSES, getBooking, getMe, listBookings, listEventTypes, listOrdersApi, listQuestionsApi, MAX_LIMIT, ORDER_STATUSES, QUESTION_STATUSES, type ApiAnswer, type ApiContext } from "./v1";

export const MCP_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"] as const;
const LATEST = MCP_PROTOCOL_VERSIONS[0];
export const MCP_SERVER_INFO = { name: "hourhand", title: "Hourhand", version: "1.0.0" } as const;

const INSTRUCTIONS = "Read-only access to one Hourhand host's account. Times are ISO 8601 in UTC; the account's own time zone is in get_account. " +
  "Amounts are in minor units (paise for INR). Lists come a page at a time: pass next_cursor back as cursor for the next page.";

/** Finds open times on one of the key owner's own event types. The route wires it to the booking page's slot engine. */
export type OpenTimes = (ctx: ApiContext, args: { event: string; from: string; to: string; timezone: string | null; duration: number | null }) => Promise<ApiAnswer>;

export interface McpDeps {
  db: Pick<pg.Pool, "query"> | null;
  base: string;
  openTimes: OpenTimes;
  limiter?: Pick<ReturnType<typeof createRateLimiter>, "take">;
  now?: () => Date;
}

type Json = Record<string, unknown>;
interface Tool { name: string; title: string; description: string; inputSchema: Json; run: (ctx: ApiContext, args: Json, deps: McpDeps) => Promise<ApiAnswer> }

const str = (v: unknown) => (typeof v === "string" ? v : null);
const pageProps = { limit: { type: "integer", minimum: 1, maximum: MAX_LIMIT, description: "Rows per page (default 50)." }, cursor: { type: "string", description: "next_cursor from the previous page." } };

/** Arguments to the query string the read API already checks, so the assistant gets the same errors a script would. */
function params(args: Json, keys: string[]): URLSearchParams {
  const p = new URLSearchParams();
  for (const k of keys) {
    const v = args[k];
    if (typeof v === "string" || typeof v === "number") p.set(k, String(v));
  }
  return p;
}

const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

export const MCP_TOOLS: Tool[] = [
  {
    name: "get_account", title: "Account", description: "The host's name, booking page address and time zone.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }, run: (ctx) => getMe(ctx),
  },
  {
    name: "list_event_types", title: "Event types", description: "Every event type: name, slug, length, price, whether it's on or hidden, and its booking link.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }, run: (ctx) => listEventTypes(ctx),
  },
  {
    name: "list_bookings", title: "Bookings",
    description: "Bookings, earliest start first. Use status upcoming, past, cancelled or all, and from/to (ISO 8601) to pick a range, like today or next week.",
    inputSchema: {
      type: "object", additionalProperties: false,
      properties: { status: { type: "string", enum: [...BOOKING_STATUSES] }, from: { type: "string", description: "Start at or after this time (ISO 8601)." }, to: { type: "string", description: "Start before this time (ISO 8601)." }, ...pageProps },
    },
    run: (ctx, args) => listBookings(ctx, params(args, ["status", "from", "to", "limit", "cursor"])),
  },
  {
    name: "get_booking", title: "One booking", description: "One booking by its id, with the guest, answers, payment and status.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false },
    run: (ctx, args) => getBooking(ctx, str(args.id) ?? ""),
  },
  {
    name: "find_open_times", title: "Open times",
    description: "The times guests can book right now on one event type, between from and to (at most 62 days apart), as the booking page offers them.",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["event", "from", "to"],
      properties: {
        event: { type: "string", description: "The event type's slug (see list_event_types)." },
        from: { type: "string", description: "ISO 8601 time." }, to: { type: "string", description: "ISO 8601 time." },
        timezone: { type: "string", description: "IANA time zone for the answer, like Asia/Kolkata. Default: the host's." },
        duration: { type: "integer", description: "Length in minutes, for event types that offer several." },
      },
    },
    run: (ctx, args, deps) => deps.openTimes(ctx, {
      event: str(args.event) ?? "", from: str(args.from) ?? "", to: str(args.to) ?? "", timezone: str(args.timezone),
      duration: typeof args.duration === "number" && Number.isInteger(args.duration) ? args.duration : null,
    }),
  },
  {
    name: "list_questions", title: "Paid questions", description: "Written questions guests sent (free or paid), with their status, deadline and answer.",
    inputSchema: { type: "object", additionalProperties: false, properties: { status: { type: "string", enum: ["all", ...QUESTION_STATUSES] }, ...pageProps } },
    run: (ctx, args) => listQuestionsApi(ctx, params(args, ["status", "limit", "cursor"])),
  },
  {
    name: "list_orders", title: "Product orders", description: "Digital product orders: buyer, product, amount, status and downloads.",
    inputSchema: { type: "object", additionalProperties: false, properties: { status: { type: "string", enum: ["all", ...ORDER_STATUSES] }, ...pageProps } },
    run: (ctx, args) => listOrdersApi(ctx, params(args, ["status", "limit", "cursor"])),
  },
];

const toolList = () => MCP_TOOLS.map(({ name, title, description, inputSchema }) => ({ name, title, description, inputSchema, annotations: { title, ...readOnly } }));

export type JsonRpcId = string | number | null;
const result = (id: JsonRpcId, body: unknown) => ({ jsonrpc: "2.0", id, result: body });
const rpcError = (id: JsonRpcId, code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });

/** One JSON-RPC message for an authenticated key owner. Null for a notification, which gets no answer. */
export async function answerMcpMessage(message: unknown, ctx: ApiContext, deps: McpDeps): Promise<object | null> {
  if (!message || typeof message !== "object" || Array.isArray(message)) return rpcError(null, -32600, "Send one JSON-RPC 2.0 message per request.");
  const m = message as Json;
  const id = typeof m.id === "string" || typeof m.id === "number" ? m.id : null;
  // A client's answer to a request of ours: this server sends none, so there is nothing to match it to.
  if (m.method === undefined && ("result" in m || "error" in m)) return null;
  if (m.jsonrpc !== "2.0" || typeof m.method !== "string") return rpcError(id, -32600, "Not a JSON-RPC 2.0 request.");
  // A notification (no id) is acknowledged with no body: initialized, cancelled and the like change nothing here.
  if (!("id" in m)) return null;
  const p = (m.params && typeof m.params === "object" ? m.params : {}) as Json;
  switch (m.method) {
    case "initialize": {
      const asked = str(p.protocolVersion);
      const version = asked && (MCP_PROTOCOL_VERSIONS as readonly string[]).includes(asked) ? asked : LATEST;
      return result(id, { protocolVersion: version, capabilities: { tools: { listChanged: false } }, serverInfo: MCP_SERVER_INFO, instructions: INSTRUCTIONS });
    }
    case "ping":
      return result(id, {});
    case "tools/list":
      return result(id, { tools: toolList() });
    case "tools/call": {
      const tool = MCP_TOOLS.find((t) => t.name === p.name);
      if (!tool) return rpcError(id, -32602, `No tool called ${String(p.name)}.`);
      const args = (p.arguments && typeof p.arguments === "object" && !Array.isArray(p.arguments) ? p.arguments : {}) as Json;
      const a = await tool.run(ctx, args, deps);
      // A refusal (bad range, unknown id) goes back as a tool error the assistant can read and correct, not a protocol error.
      const isError = a.status >= 400;
      return result(id, { content: [{ type: "text", text: JSON.stringify(a.body) }], ...(isError ? {} : { structuredContent: a.body }), isError });
    }
    default:
      return rpcError(id, -32601, `Method ${m.method} isn't supported. This server offers tools only.`);
  }
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(body === null ? null : JSON.stringify(body), {
    status, headers: { ...(body === null ? {} : { "content-type": "application/json; charset=utf-8" }), "cache-control": "no-store", ...headers },
  });
}

/** POST /api/mcp: the bearer key (the same keys as /api/v1, the same per-key limit), then one message. */
export async function handleMcpRequest(request: Request, deps: McpDeps): Promise<Response> {
  if (!deps.db) return json(503, rpcError(null, -32603, "The connector isn't switched on for this server."));
  const now = (deps.now ?? (() => new Date()))();
  const auth = await authenticateApiKey(deps.db, request.headers.get("authorization"), now);
  if (!auth) {
    return json(401, rpcError(null, -32001, "Send an Hourhand API key as Authorization: Bearer <key>. Make one under Integrations."), { "www-authenticate": "Bearer" });
  }
  if (!(deps.limiter ?? rateLimiter).take(`api:${auth.keyId}`, API_LIMIT)) {
    return json(429, rpcError(null, -32002, `Up to ${API_LIMIT.max} requests a minute per key.`), { "retry-after": "60" });
  }
  let message: unknown;
  try {
    message = await request.json();
  } catch {
    return json(400, rpcError(null, -32700, "The body isn't valid JSON."));
  }
  const answer = await answerMcpMessage(message, { db: deps.db, userId: auth.userId, base: deps.base, now }, deps);
  return answer === null ? json(202, null) : json(200, answer);
}
