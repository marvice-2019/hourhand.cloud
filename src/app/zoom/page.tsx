import type { Metadata } from "next";
import Link from "next/link";
import { LegalLinks } from "@/components/LegalLinks";

// The documentation page Zoom's Marketplace review asks for: how to add the app, use it and remove it, and what happens
// to the data when it is removed. Public, so reviewers and hosts can read it without an account.
export const metadata: Metadata = {
  title: "Zoom for Hourhand",
  description: "How to connect Zoom to Hourhand, how bookings get Zoom meetings, and how to remove the app.",
};

const h2 = "mt-10 font-display text-lg text-text";
const p = "mt-3 text-text";
const ol = "mt-3 list-decimal space-y-2 pl-5 text-text";
const a = "text-accent underline underline-offset-4";

export default function ZoomDocsPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <Link href="/" className="text-sm text-text-muted underline underline-offset-4">
        Hourhand home
      </Link>
      <main>
        <h1 className="mt-6 font-display text-xl text-text">Zoom for Hourhand</h1>
        <p className={p}>
          Hourhand is a booking page for coaches and consultants. With Zoom connected, every booking on an event type set to Zoom gets its own Zoom
          meeting, and the join link goes to you and your guest in the confirmation email and the calendar invite.
        </p>

        <h2 className={h2}>Adding the app</h2>
        <ol className={ol}>
          <li>Sign in to Hourhand and open Dashboard, then Integrations.</li>
          <li>Under Zoom, press Connect Zoom.</li>
          <li>Sign in to Zoom if asked, check what Hourhand may do, and press Allow.</li>
          <li>You come back to Integrations, where Zoom shows as connected with your Zoom email.</li>
        </ol>

        <h2 className={h2}>Using it</h2>
        <ol className={ol}>
          <li>Open an event type, set its location to Zoom and save.</li>
          <li>When someone books it, Hourhand creates a Zoom meeting on your account for that time and adds the join link to the booking.</li>
          <li>When the booking is moved, the meeting moves with it. When it is cancelled, the meeting is deleted.</li>
        </ol>
        <p className={p}>
          Hourhand asks Zoom only to create, update and delete meetings and to read your basic user details. It never reads your other meetings,
          recordings or chats.
        </p>

        <h2 className={h2}>Removing the app</h2>
        <ol className={ol}>
          <li>In Hourhand: Dashboard, then Integrations, then Disconnect under Zoom. Or:</li>
          <li>In Zoom: sign in to the Zoom App Marketplace, open Manage, then Added Apps, find Hourhand and press Remove.</li>
        </ol>
        <p className={p}>
          Either way, Hourhand deletes the access key Zoom gave it and your Zoom user id and email straight away, and you get an email saying Zoom is no
          longer connected. Meetings already created stay in your Zoom account; new bookings on Zoom event types get no Zoom link until you connect again.
          Read more in our <Link className={a} href="/privacy">privacy policy</Link>.
        </p>

        <h2 className={h2}>Help</h2>
        <p className={p}>
          Write to <a className={a} href="mailto:Yuvarajgs@marvice.in">Yuvarajgs@marvice.in</a> or call +91 78456 67204. We reply within one working day.
        </p>
      </main>
      <LegalLinks />
    </div>
  );
}
