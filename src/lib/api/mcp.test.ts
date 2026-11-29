import { describe, expect, it, vi } from "vitest";
import { createRateLimiter } from "../rate-limit";
import { hashApiKey, newApiKey } from "./keys";
import { handleMcpRequest, MCP_TOOLS, type McpDeps, type OpenTimes } from "./mcp";

const SITE = "https://hourhand.test";
const key = newApiKey();

/** Just enough of Postgres for the key check and get_account; anything else is a test bug. */
function fakeDb() {
  return {
    query: vi.fn(async (sql: string, args: unknown[] = []) => {
      if (sql.includes("from api_keys k")) {
        return { rows: Buffer.compare(args[0] as Buffer, hashApiKey(key)) === 0 ? [{ id: "k1", user_id: "u1", last_used_at: new Date() }] : [] };
      }
      if (sql.startsWith("select id, name, slug, timezone from users")) {
        return { rows: args[0] === "u1" ? [{ id: "u1", name: "Priya Raman", slug: "priya", timezone: "Asia/Kolkata" }] : [] };
      }
      throw new Error(`unexpected query: ${sql}`);
    }),
  };
}

function deps(over: Partial<McpDeps> = {}): McpDeps {
  return { db: fakeDb() as unknown as McpDeps["db"], base: SITE, openTimes: vi.fn<OpenTimes>(), limiter: createRateLimiter(), ...over };
}

const post = (body: unknown, d: McpDeps, withKey = true) => handleMcpRequest(new Request(`${SITE}/api/mcp`, {
  method: "POST",
  headers: { "content-type": "application/json", ...(withKey ? { authorization: `Bearer ${key}` } : {}) },
  body: typeof body === "string" ? body : JSON.stringify(body),
}), d);

const call = (name: string, args: object = {}, id = 7) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });

describe("MCP connector for AI assistants (B26)", () => {
  it("refuses a request without a valid API key", async () => {
    const res = await post({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }, deps(), false);
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe("Bearer");
  });

  it("is off when the server has no database", async () => {
    const res = await post({ jsonrpc: "2.0", id: 1, method: "ping" }, deps({ db: null }));
    expect(res.status).toBe(503);
  });

  it("agrees a protocol version the client offers, or answers with the newest", async () => {
    const d = deps();
    const old = await (await post({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } }, d)).json();
    expect(old.result.protocolVersion).toBe("2025-03-26");
    expect(old.result.capabilities).toEqual({ tools: { listChanged: false } });
    expect(old.result.serverInfo.name).toBe("hourhand");
    const unknown = await (await post({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "1999-01-01" } }, d)).json();
    expect(unknown.result.protocolVersion).toBe("2025-06-18");
  });

  it("acknowledges a notification with an empty 202", async () => {
    const res = await post({ jsonrpc: "2.0", method: "notifications/initialized" }, deps());
    expect(res.status).toBe(202);
    expect(await res.text()).toBe("");
  });

  it("lists only read-only tools", async () => {
    const body = await (await post({ jsonrpc: "2.0", id: 3, method: "tools/list" }, deps())).json();
    const tools = body.result.tools as { name: string; annotations: { readOnlyHint: boolean; destructiveHint: boolean } }[];
    expect(tools.map((t) => t.name)).toEqual(MCP_TOOLS.map((t) => t.name));
    expect(tools.every((t) => t.annotations.readOnlyHint && !t.annotations.destructiveHint)).toBe(true);
  });

  it("answers a tool call with the key owner's own account", async () => {
    const body = await (await post(call("get_account"), deps())).json();
    expect(body.id).toBe(7);
    expect(body.result.isError).toBe(false);
    expect(body.result.structuredContent).toEqual({ id: "u1", name: "Priya Raman", slug: "priya", timezone: "Asia/Kolkata", booking_page: `${SITE}/priya` });
    expect(JSON.parse(body.result.content[0].text)).toEqual(body.result.structuredContent);
  });

  it("turns a bad argument into a tool error the assistant can read", async () => {
    const body = await (await post(call("list_bookings", { status: "someday" }), deps())).json();
    expect(body.result.isError).toBe(true);
    expect(JSON.parse(body.result.content[0].text)).toMatchObject({ error: "bad_request", param: "status" });
  });

  it("passes open-time questions to the slot engine with the arguments given", async () => {
    const openTimes = vi.fn<OpenTimes>(async () => ({ status: 200, body: { timezone: "Asia/Kolkata", slots: ["2032-01-06T04:00:00.000Z"] } }));
    const body = await (await post(call("find_open_times", { event: "coaching", from: "2032-01-06T00:00:00Z", to: "2032-01-07T00:00:00Z", duration: 45 }), deps({ openTimes }))).json();
    expect(openTimes).toHaveBeenCalledWith(expect.objectContaining({ userId: "u1" }), { event: "coaching", from: "2032-01-06T00:00:00Z", to: "2032-01-07T00:00:00Z", timezone: null, duration: 45 });
    expect(body.result.structuredContent.slots).toHaveLength(1);
  });

  it("says plainly what it can't do", async () => {
    const d = deps();
    expect((await (await post(call("cancel_booking"), d)).json()).error.code).toBe(-32602);
    expect((await (await post({ jsonrpc: "2.0", id: 4, method: "resources/list" }, d)).json()).error.code).toBe(-32601);
    expect((await (await post([{ jsonrpc: "2.0", id: 5, method: "ping" }], d)).json()).error.code).toBe(-32600);
    const broken = await post("{not json", d);
    expect(broken.status).toBe(400);
    expect((await broken.json()).error.code).toBe(-32700);
  });

  it("shares the per-key limit with the read API", async () => {
    const limiter = { take: vi.fn(() => false) };
    const res = await post({ jsonrpc: "2.0", id: 1, method: "ping" }, deps({ limiter }));
    expect(res.status).toBe(429);
    expect(limiter.take).toHaveBeenCalledWith("api:k1", expect.anything());
  });
});
