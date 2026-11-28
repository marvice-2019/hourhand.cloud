import type pg from "pg";
import type { NotificationKind } from "../data/notifications";
import { renderIntegrationRequestAdminMail, renderIntegrationRequestHostMail, type RenderedMail } from "../mail/templates";
import { getRequest, parseRequestKey } from "./requests";

export const isIntegrationRequestKind = (kind: NotificationKind) => kind === "integration_request_admin" || kind === "integration_request_host";

/**
 * B29: a queued request email, built from the request as it is now. The host's status email is skipped when the request
 * has moved on since (the later move sends its own) or is gone.
 */
export async function renderIntegrationRequest(pool: Pick<pg.Pool, "query">, c: { dedupe_key: string }, baseUrl: string): Promise<RenderedMail | { skip: string }> {
  const key = parseRequestKey(c.dedupe_key);
  if (!key) return { skip: "not an integration request email" };
  const r = await getRequest(pool, key.id);
  if (!r) return { skip: "request no longer exists" };
  const { rows: [u] } = await pool.query("select name, email, host_locale from users where id = $1", [r.hostId]);
  if (!u) return { skip: "host account gone" };
  if (key.kind === "admin") {
    return renderIntegrationRequestAdminMail({
      hostName: u.name || u.email, hostEmail: u.email, what: r.what, details: r.details, contact: r.contact, phone: r.phone,
      adminUrl: `${baseUrl}/admin/requests`,
    });
  }
  if (r.status !== key.status) return { skip: `request is ${r.status}` };
  return renderIntegrationRequestHostMail({ status: r.status, what: r.what, note: r.adminNote, url: `${baseUrl}/dashboard/integrations#custom`, hostLocale: u.host_locale });
}
