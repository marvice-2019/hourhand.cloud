import Anthropic from "@anthropic-ai/sdk";
import type pg from "pg";
import { seal, unseal } from "../crypto/seal";
import { hostPlan } from "../billing/account";

// B28: a host on a paid plan (Solo, Duo or Clinic) brings their own AI key for session prep (Anthropic's Claude or OpenAI's ChatGPT). Their
// briefs then go through their key and their account's bill instead of Hourhand's. The key is sealed at rest, never
// shown again after saving (only its last 4 characters), never logged, and never shown to Hourhand staff. A key the
// provider refuses is recorded for the host to see; their briefs never fall back to Hourhand's key.

type Db = Pick<pg.Pool, "query">;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const AI_PROVIDERS = ["anthropic", "openai"] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];
export const PROVIDER_NAMES: Record<AiProvider, string> = { anthropic: "Claude (Anthropic)", openai: "ChatGPT (OpenAI)" };

const MODELS_URL: Record<AiProvider, string> = { anthropic: "https://api.anthropic.com/v1/models", openai: "https://api.openai.com/v1/models" };
export const OPENAI_CHAT_URL = "https://api.openai.com/v1/chat/completions";
const KEY_SHAPE = /^[A-Za-z0-9_\-.]{20,300}$/;
const MODEL_SHAPE = /^[A-Za-z0-9._:\-/]{1,100}$/;
const TIMEOUT_MS = 15_000;

export class HostKeyError extends Error {
  constructor(readonly code: "plan" | "invalid" | "refused" | "unreachable" | "not_set" | "model") {
    super(code);
    this.name = "HostKeyError";
  }
}

const aad = (hostId: string) => `ai_key:${hostId}`;

/** What the host and their dashboard may see about their key: never the key itself. */
export interface HostKeyStatus { provider: AiProvider; last4: string; model: string | null; lastError: string | null; verifiedAt: Date }

export const maskKey = (last4: string) => `…${last4}`;

function authHeaders(provider: AiProvider, apiKey: string): Record<string, string> {
  return provider === "anthropic"
    ? { "x-api-key": apiKey, "anthropic-version": "2023-06-01" }
    : { authorization: `Bearer ${apiKey}` };
}

/**
 * Lists the models the key can use, which also proves the key works. Refused (401/403) and unreachable are kept apart
 * so the host is told the right thing. The key goes only to the provider's own address.
 */
export async function listProviderModels(provider: AiProvider, apiKey: string, fetchFn: typeof fetch = fetch): Promise<string[]> {
  let res: Response;
  try {
    res = await fetchFn(MODELS_URL[provider], { headers: authHeaders(provider, apiKey), signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new HostKeyError("unreachable");
  }
  if (res.status === 401 || res.status === 403) throw new HostKeyError("refused");
  if (!res.ok) throw new HostKeyError("unreachable");
  const body = (await res.json().catch(() => null)) as { data?: { id?: unknown }[] } | null;
  return (body?.data ?? []).map((m) => m.id).filter((id): id is string => typeof id === "string" && MODEL_SHAPE.test(id)).sort();
}

async function paidPlan(db: Db, hostId: string): Promise<boolean> {
  return (await hostPlan(db, hostId)) !== "free";
}

/** Checks the key with the provider, then saves it sealed. Replaces any key the host had. Returns the models it can use. */
export async function saveHostKey(db: Db, sealKey: Buffer, hostId: string, provider: string, rawKey: string, now: Date, fetchFn: typeof fetch = fetch): Promise<string[]> {
  if (!UUID.test(hostId)) throw new HostKeyError("invalid");
  if (!(await paidPlan(db, hostId))) throw new HostKeyError("plan");
  if (!(AI_PROVIDERS as readonly string[]).includes(provider)) throw new HostKeyError("invalid");
  const apiKey = rawKey.trim();
  if (!KEY_SHAPE.test(apiKey)) throw new HostKeyError("invalid");
  const models = await listProviderModels(provider as AiProvider, apiKey, fetchFn);
  await db.query(
    `insert into host_ai_keys (host_id, provider, key_sealed, key_last4, model, last_error, verified_at, updated_at)
     values ($1, $2, $3, $4, null, null, $5, $5)
     on conflict (host_id) do update set provider = $2, key_sealed = $3, key_last4 = $4, model = null, last_error = null, verified_at = $5, updated_at = $5`,
    [hostId, provider, seal(sealKey, apiKey, aad(hostId)), apiKey.slice(-4), now]);
  return models;
}

export async function hostKeyStatus(db: Db, hostId: string): Promise<HostKeyStatus | null> {
  if (!UUID.test(hostId)) return null;
  const { rows: [r] } = await db.query("select provider, key_last4, model, last_error, verified_at from host_ai_keys where host_id = $1", [hostId]);
  return r ? { provider: r.provider, last4: r.key_last4, model: r.model, lastError: r.last_error, verifiedAt: r.verified_at } : null;
}

/** The host's key, unsealed, for sending a brief. Never returned to a page or an API route. */
export async function loadHostKey(db: Db, sealKey: Buffer, hostId: string): Promise<{ provider: AiProvider; apiKey: string; model: string | null } | null> {
  const { rows: [r] } = await db.query("select provider, key_sealed, model from host_ai_keys where host_id = $1", [hostId]);
  return r ? { provider: r.provider, apiKey: unseal<string>(sealKey, r.key_sealed, aad(hostId)), model: r.model } : null;
}

/** The models the saved key can use now, for the OpenAI model picker. */
export async function modelsForSavedKey(db: Db, sealKey: Buffer, hostId: string, fetchFn: typeof fetch = fetch): Promise<string[]> {
  const k = await loadHostKey(db, sealKey, hostId);
  if (!k) throw new HostKeyError("not_set");
  return listProviderModels(k.provider, k.apiKey, fetchFn);
}

/** Picks the OpenAI model the host's briefs use, from those their key can use. */
export async function setHostModel(db: Db, sealKey: Buffer, hostId: string, model: string, now: Date, fetchFn: typeof fetch = fetch): Promise<void> {
  if (!UUID.test(hostId)) throw new HostKeyError("not_set");
  if (!(await paidPlan(db, hostId))) throw new HostKeyError("plan");
  const available = await modelsForSavedKey(db, sealKey, hostId, fetchFn);
  if (!available.includes(model)) throw new HostKeyError("model");
  await db.query("update host_ai_keys set model = $2, updated_at = $3 where host_id = $1", [hostId, model, now]);
}

export async function removeHostKey(db: Db, hostId: string): Promise<void> {
  if (!UUID.test(hostId)) return;
  await db.query("delete from host_ai_keys where host_id = $1", [hostId]);
}

/** Records why the host's key failed, in words for the host; cleared by the next working brief or a new key. */
export async function recordKeyError(db: Db, hostId: string, error: string | null): Promise<void> {
  await db.query("update host_ai_keys set last_error = $2 where host_id = $1 and last_error is distinct from $2", [hostId, error]);
}

/** An SDK client on the host's own Anthropic key. */
export const anthropicWithKey = (apiKey: string) => new Anthropic({ apiKey, maxRetries: 1, timeout: 60_000 });
