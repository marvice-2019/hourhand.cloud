"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { authEnabled } from "@/lib/auth/auth";
import { requireHost } from "@/lib/auth/session";
import { getPool } from "@/lib/data/pg-store";
import { isNamedError } from "@/lib/data/types";
import { removeHostFile } from "@/lib/questions/files";
import { answerQuestion, declineQuestion, saveOffer, type QuestionInputError } from "@/lib/questions/questions";

// Ask a question (B19). Each action checks the session itself, and every query takes the signed-in host's id, so another
// host's question is simply not found.

const back = (result: string, id?: string): never => {
  revalidatePath("/dashboard/questions");
  redirect(`/dashboard/questions?result=${encodeURIComponent(result)}${id ? `#q-${encodeURIComponent(id)}` : ""}`);
};

export async function saveOfferAction(form: FormData): Promise<void> {
  const user = await requireHost();
  if (!authEnabled()) back("demo");
  const rupees = String(form.get("price") ?? "").trim() || "0";
  const priceMinor = /^\d{1,6}(\.\d{1,2})?$/.test(rupees) ? Math.round(Number(rupees) * 100) : Number.NaN;
  let result = "saved";
  try {
    await saveOffer(getPool(process.env.DATABASE_URL as string), user.id, {
      active: form.get("active") === "on", priceMinor, responseDays: Number(form.get("responseDays")), intro: String(form.get("intro") ?? ""),
    });
  } catch (error) {
    if (!isNamedError<QuestionInputError>(error, "QuestionInputError")) throw error;
    result = `invalid_${Object.keys(error.fields)[0]}`;
  }
  back(result);
}

export async function answerAction(form: FormData): Promise<void> {
  const user = await requireHost();
  if (!authEnabled()) back("demo");
  const id = String(form.get("id") ?? "");
  back(await answerQuestion(getPool(process.env.DATABASE_URL as string), user.id, id, String(form.get("answer") ?? ""), new Date(), String(form.get("link") ?? "")), id);
}

export async function declineAction(form: FormData): Promise<void> {
  const user = await requireHost();
  if (!authEnabled()) back("demo");
  back(await declineQuestion(getPool(process.env.DATABASE_URL as string), user.id, String(form.get("id") ?? ""), new Date()));
}

/** B32: takes a file off an answer that hasn't been sent yet. */
export async function removeFileAction(form: FormData): Promise<void> {
  const user = await requireHost();
  if (!authEnabled()) back("demo");
  const result = await removeHostFile(getPool(process.env.DATABASE_URL as string), user.id, String(form.get("file") ?? ""));
  back(result === "removed" ? "file_removed" : result === "closed" ? "not_open" : "not_found", String(form.get("id") ?? ""));
}
