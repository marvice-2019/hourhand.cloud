"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/admin/session";
import { getPool } from "@/lib/data/pg-store";
import { isNamedError } from "@/lib/data/types";
import { kickJobs } from "@/lib/jobs/kick";
import { updateRequest, type IntegrationRequestError } from "@/lib/integration-requests/requests";

/** B29: a super admin moves a custom integration request on. Checked here, not only by the page. */
export async function updateRequestAction(form: FormData): Promise<void> {
  const staff = await requireStaff("manage_requests");
  let result = "saved";
  try {
    await updateRequest(getPool(process.env.DATABASE_URL as string), staff, String(form.get("id") ?? ""), String(form.get("status") ?? ""), String(form.get("note") ?? ""), new Date());
    kickJobs();
  } catch (error) {
    if (!isNamedError<IntegrationRequestError>(error, "IntegrationRequestError")) throw error;
    result = error.code;
  }
  revalidatePath("/admin/requests");
  redirect(`/admin/requests?result=${result}`);
}
