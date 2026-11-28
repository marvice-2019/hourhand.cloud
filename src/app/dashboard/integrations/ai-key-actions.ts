"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { authEnabled } from "@/lib/auth/auth";
import { requireOwnAccount } from "@/lib/auth/session";
import { tokenKey } from "@/lib/crypto/seal";
import { getPool } from "@/lib/data/pg-store";
import { isNamedError } from "@/lib/data/types";
import { removeHostKey, saveHostKey, setHostModel, type HostKeyError } from "@/lib/session-prep/host-key";

// B28: the host's own AI key for session prep. Each action checks the session itself and touches only the signed-in
// host's row. The key never appears in a redirect, a log line or an error shown on the page.

const PAGE = "/dashboard/integrations";
const done = (q: string): never => { revalidatePath(PAGE); redirect(`${PAGE}?ai=${q}#ai-key`); };
const pool = () => getPool(process.env.DATABASE_URL as string);

/** HostKeyError → the page's notice; anything else is a real failure and is thrown. */
function noticeOf(error: unknown): string {
  if (!isNamedError<HostKeyError>(error, "HostKeyError")) throw error;
  return error.code;
}

export async function saveAiKey(form: FormData): Promise<void> {
  const user = await requireOwnAccount();
  if (!authEnabled()) done("demo");
  let notice = "saved";
  try {
    await saveHostKey(pool(), tokenKey(), user.id, String(form.get("provider") ?? ""), String(form.get("apiKey") ?? ""), new Date());
  } catch (error) {
    notice = noticeOf(error);
  }
  done(notice);
}

export async function saveAiModel(form: FormData): Promise<void> {
  const user = await requireOwnAccount();
  if (!authEnabled()) done("demo");
  let notice = "model_saved";
  try {
    await setHostModel(pool(), tokenKey(), user.id, String(form.get("model") ?? ""), new Date());
  } catch (error) {
    notice = noticeOf(error);
  }
  done(notice);
}

export async function removeAiKey(): Promise<void> {
  const user = await requireOwnAccount();
  if (!authEnabled()) done("demo");
  await removeHostKey(pool(), user.id);
  done("removed");
}
