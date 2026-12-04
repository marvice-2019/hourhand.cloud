import { authEnabled } from "./auth/auth";
import { hostPlan } from "./billing/account";
import { getPool } from "./data/pg-store";
import { hostBookingsOn } from "./wa-marketing/bookings";
import { whatsappConfig } from "./whatsapp-cloud";

/**
 * Whether the booking form offers WhatsApp updates for this host: they send from their own number (B36, any plan), or
 * Hourhand's number is set up here and the host's plan includes it.
 */
export async function whatsappOffered(hostId: string): Promise<boolean> {
  if (!authEnabled() || !process.env.DATABASE_URL) return false;
  const pool = getPool(process.env.DATABASE_URL);
  if (await hostBookingsOn(pool, hostId)) return true;
  if (!whatsappConfig()) return false;
  return (await hostPlan(pool, hostId)) !== "free";
}
