"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { authEnabled } from "@/lib/auth/auth";
import { requireOwnAccount } from "@/lib/auth/session";
import { getPool } from "@/lib/data/pg-store";
import { isNamedError } from "@/lib/data/types";
import { kickJobs } from "@/lib/jobs/kick";
import { createRequest, type IntegrationRequestError } from "@/lib/integration-requests/requests";

const PAGE = "/dashboard/integrations";
const done = (q: string): never => { revalidatePath(PAGE); redirect(`${PAGE}?request=${q}#custom`); };

/** B29: the signed-in host asks for a custom integration. Paid and quoted after review; nothing is charged here. */
export async function sendIntegrationRequest(form: FormData): Promise<void> {
  const user = await requireOwnAccount();
  if (!authEnabled()) done("demo");
  let result = "sent";
  try {
    await createRequest(getPool(process.env.DATABASE_URL as string), user.id, {
      what: String(form.get("what") ?? ""), details: String(form.get("details") ?? ""),
      contact: String(form.get("contact") ?? ""), phone: String(form.get("phone") ?? ""),
    }, new Date());
    kickJobs();
  } catch (error) {
    if (!isNamedError<IntegrationRequestError>(error, "IntegrationRequestError")) throw error;
    result = error.code === "too_many" ? "too_many" : "invalid";
  }
  done(result);
}
