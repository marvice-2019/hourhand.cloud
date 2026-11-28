import type { Metadata } from "next";
import { getPool } from "@/lib/data/pg-store";
import { hostDisplayName } from "@/lib/display-name";
import { unsubscribeByToken } from "@/lib/wa-marketing/marketing";

// B27: a person's own link to leave a host's WhatsApp list. Opening it is enough: there is nothing else to press, and
// opening it again changes nothing. Not indexed.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Unsubscribed · Hourhand", robots: { index: false, follow: false } };

export default async function UnsubscribePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const pool = process.env.DATABASE_URL ? getPool(process.env.DATABASE_URL) : null;
  const done = pool ? await unsubscribeByToken(pool, token, new Date()) : null;
  const host = done && pool
    ? (await pool.query("select name, email::text as email from users where id = $1", [done.hostId])).rows[0] as { name: string | null; email: string } | undefined
    : undefined;
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <h1 className="font-display text-xl text-text">{done ? "You're unsubscribed" : "This link doesn't work"}</h1>
      <p className="mt-3 text-text">
        {done
          ? `You won't get any more WhatsApp offers from ${host ? hostDisplayName(host.name, host.email) : "this sender"}. Messages about your bookings still come.`
          : "It may have been copied wrongly. Reply STOP to the WhatsApp message instead, and you won't get any more."}
      </p>
    </main>
  );
}
