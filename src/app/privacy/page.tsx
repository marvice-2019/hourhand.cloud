import type { Metadata } from "next";
import Link from "next/link";
import { LegalLinks } from "@/components/LegalLinks";

export const metadata: Metadata = {
  title: "Privacy · Hourhand",
  description: "What Hourhand collects from hosts and guests, why, who helps us process it, and how to see, correct or delete it.",
};

const h2 = "mt-10 font-display text-lg text-text";
const p = "mt-3 text-text";
const ul = "mt-3 list-disc space-y-2 pl-5 text-text";
const a = "text-accent underline underline-offset-4";

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      {/* Working draft under Indian law; have a lawyer review before public launch. */}
      <Link href="/" className="text-sm text-text-muted underline underline-offset-4">
        Hourhand home
      </Link>
      <main>
        <h1 className="mt-6 font-display text-xl text-text">Privacy policy</h1>
        <p className="mt-2 text-sm text-text-muted">Last updated 5 December 2026</p>

        <p className={p}>
          This page explains what Hourhand collects, why, who helps us handle it, how long we keep it and what you can ask us to do with it. We have tried to write it in plain words. If anything is unclear, write to us and a person will answer.
        </p>

        <h2 className={h2}>Who we are</h2>
        <p className={p}>
          Hourhand is run by Marvice Media Private Limited, 37, Veeraragavapuram, Ekkadu Post, Tiruvallur, Tamil Nadu 602021, India (GSTIN 33AAMCM6642H1ZB). We decide how the personal data described here is used.
        </p>
        <p className={p}>
          Contact and grievance officer: Yuvaraj G S, <a className={a} href="mailto:Yuvarajgs@marvice.in">Yuvarajgs@marvice.in</a>, +91 78456 67204.
        </p>

        <h2 className={h2}>What we collect from hosts</h2>
        <p className={p}>A host is someone who signs up to take bookings.</p>
        <ul className={ul}>
          <li>Your name and email address, to create your account and sign you in.</li>
          <li>If you sign in with Google or Microsoft: the name, email address and account id that Google or Microsoft shares with us.</li>
          <li>
            If you connect a calendar (Google Calendar, Outlook through Microsoft, or iCloud through Apple): the list of your calendars, and the times you are busy on the calendars you choose to check. We read when you are busy, not what your meetings are about. The access keys, and for iCloud your app-specific password, are sealed with AES-256-GCM encryption.
          </li>
          <li>The calendar events Hourhand creates for your bookings, and their Google Meet or Microsoft Teams links, so we can move or delete them when a booking changes.</li>
          <li>
            If you connect Zoom: your Zoom user id and email, and the access key Zoom gives us, sealed with AES-256-GCM encryption. We use them only to create, move and delete the Zoom meetings for your bookings, and keep each meeting&apos;s id and join link with its booking. We never read your other meetings, recordings or chats. When you disconnect Zoom in Hourhand, or remove Hourhand from your Zoom account, we delete the key and your Zoom ids straight away (<Link className={a} href="/zoom">how to connect and remove Zoom</Link>).
          </li>
          <li>If you take payments: your own Razorpay key pair, which we seal with AES-256-GCM encryption before storing it, or the id of your Stripe account with its country, currency and setup status (an id, not a password or key). If you sell products or cohort places at a price (see &ldquo;How guests&apos; payments flow&rdquo; below): the id of your linked Razorpay account, and for each sale Hourhand&apos;s commission, the GST on it and what was sent to you.</li>
          <li>If you add GST details: your legal name, registered address, GSTIN, SAC code, GST rate and invoice prefix, and every invoice, credit note and receipt issued in your name. When we have switched on GST registry checks, the GSTIN you enter is sent to the GST data provider we use, and what the registry holds for it comes back to check your details; we don&apos;t store that answer.</li>
          <li>Your plan and billing status (which plan, when it renews, whether a payment went through). Card and UPI details stay with Razorpay; we never see them.</li>
          <li>The settings you choose: event types, availability, your booking link and time zone, and what you sell (packages, products, recordings, cohorts and paid questions).</li>
          <li>If you add your own AI key (Anthropic or OpenAI) or your own WhatsApp Business number: the key or access token, sealed with AES-256-GCM encryption, and the ids needed to use it.</li>
          <li>If you turn on alerts on a device: the address your browser gives us for sending that device notifications, and a short description of the device.</li>
          <li>If you use the phone receptionist: its settings, the note you let it read to callers, and the number it answers.</li>
          <li>If you choose to be listed on Hourhand&apos;s expert directory: the profile details you choose to show there.</li>
        </ul>

        <h2 className={h2}>What we collect from guests</h2>
        <p className={p}>A guest is someone who books time with a host.</p>
        <ul className={ul}>
          <li>Your name and email address, and your phone number if the host asks for it.</li>
          <li>Your answers to any questions the host adds to the booking form.</li>
          <li>If you buy something from a host (a paid booking, package, membership, product, recording, cohort place or paid question): what you bought, the amount, and the payment&apos;s status and reference. Hourhand also keeps the invoice or receipt the host issues you, with your name and email, and emails it to you. Card, UPI and bank details stay with Razorpay or Stripe; we never see them. If you ask a question, we keep your question, any files you attach, and the host&apos;s answer.</li>
          <li>If you agree to WhatsApp messages: your phone number, when and how you agreed, and when you opted out.</li>
          <li>If you call a host&apos;s phone receptionist: your phone number, the length and outcome of the call, any booking made, and any message you leave with your name. We don&apos;t store call recordings or transcripts; if the host turned recording on, the assistant tells you at the start of the call.</li>
          <li>Your time zone, so times show correctly for you.</li>
          <li>A record of what you agreed to when you booked (for example WhatsApp updates, or a consent question the host asked), with the words you saw, the version of this notice, and when.</li>
          <li>Any private notes the host writes about you or your sessions. These are encrypted before they are stored and only the host can read them.</li>
          <li>
            Anonymous visit counts on booking pages, so a host can see which channels bring their bookings: the page, the step reached (viewed, picked a time, booked), the day, the link&apos;s campaign tags and the referring website&apos;s domain. We count this ourselves, with no cookies and no third parties. We don&apos;t store your IP address or browser details. To avoid counting the same visit twice in a day, we keep a scrambled code made with a key that is deleted at the end of that day, after which the code can&apos;t be linked to you. If your browser sends Do Not Track or Global Privacy Control, we don&apos;t count your visit at all. Raw counts are kept 90 days, daily totals 2 years.
          </li>
        </ul>

        <h2 className={h2}>Why we use it</h2>
        <ul className={ul}>
          <li>To run the service you asked for: show free times, make bookings, put them in the host&apos;s calendar and create Google Meet links.</li>
          <li>To send the emails a booking needs: confirmations, reminders, reschedules and cancellations, and sign-in links.</li>
          <li>To tell a host when a calendar connection stops working, and to remind them 7 days before a plan renews.</li>
          <li>To take payment for Hourhand plans, and to handle guests&apos; payments to hosts in the way described in &ldquo;How guests&apos; payments flow&rdquo; below.</li>
          <li>If a host turns it on, to write a short prep note before a session from the guest&apos;s first name, booking answers and past sessions with that host.</li>
          <li>To keep the service secure, stop abuse, and meet our legal and tax duties.</li>
        </ul>
        <p className={p}>We use personal data because you asked us to provide the service (or a host did, on your behalf), because the law requires it, or for the legitimate interest of keeping Hourhand safe and working.</p>

        {/* Working draft, review with a lawyer: who is the seller on a Route split sale, and the GST treatment of the commission. */}
        <h2 className={h2}>How guests&apos; payments flow</h2>
        <ul className={ul}>
          <li>
            <strong>Bookings, packages, paid questions and memberships</strong> are paid straight into the host&apos;s own Razorpay account or, for hosts outside India, the host&apos;s own Stripe account. Hourhand never holds this money and takes no commission. Razorpay or Stripe processes the payment for the host, and refunds go back to the guest from the host&apos;s account.
          </li>
          <li>
            <strong>Digital products, recordings and cohort places</strong> are paid into Hourhand&apos;s Razorpay account, and Razorpay passes the host&apos;s share to the host&apos;s own linked Razorpay account straight away (Razorpay Route). Hourhand keeps its commission and the GST on it. Refunds go back to the guest from Hourhand&apos;s Razorpay account, and the host&apos;s share is taken back from their linked account. For these sales Hourhand and Razorpay receive the guest&apos;s name, email address, the amount and what it was for.
          </li>
          <li>
            <strong>Hourhand plans</strong> are paid to Hourhand through Razorpay.
          </li>
        </ul>

        <h2 className={h2}>Google user data</h2>
        <p className={p}>
          Hourhand&apos;s use and transfer to any other app of information received from Google APIs will adhere to the{" "}
          <a className={a} href="https://developers.google.com/terms/api-services-user-data-policy">
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements.
        </p>
        <p className={p}>
          We use Google data only to sign you in, check when you are busy, and create, move or delete the events for your bookings. We never sell Google user data, never use it for advertising, and never use it to train AI models. People at Hourhand do not read it unless you ask us to help with a problem, or the law requires it.
        </p>

        <h2 className={h2}>Who processes it for us</h2>
        <p className={p}>These companies handle personal data for us, each only for the job named.</p>
        <ul className={ul}>
          <li>
            <strong>Hostinger</strong> rents us the server Hourhand runs on. Everything Hourhand stores is kept on it, in our own database, including files guests and hosts upload. Hostinger doesn&apos;t use the data; we manage the server ourselves.
          </li>
          <li>
            <strong>Resend</strong> sends our emails: the recipient&apos;s name and email address and the email&apos;s content (booking details, sign-in links, receipts).
          </li>
          <li>
            <strong>Razorpay</strong> takes payment for Hourhand plans and add-ons, and handles guests&apos; payments in India as described above, for the host or, on product and course sales, for Hourhand: the payer&apos;s name, email, phone number (if given), the amount and a reference. Razorpay holds card, UPI and bank details.
          </li>
          <li>
            <strong>Stripe</strong> handles guests&apos; payments for hosts outside India, in the host&apos;s own Stripe account: the payer&apos;s name and email, the amount and a reference. Stripe holds the card details and sends the guest&apos;s receipt.
          </li>
        </ul>
        <p className={p}>These are used only when a host connects them or turns the feature on:</p>
        <ul className={ul}>
          <li>
            <strong>Google</strong>: sign-in with Google, Google Calendar and Google Meet. Gets the event details for bookings Hourhand puts in the host&apos;s calendar.
          </li>
          <li>
            <strong>Microsoft</strong>: sign-in with Microsoft, Outlook calendars and Microsoft Teams links. Gets the event details for bookings Hourhand puts in the host&apos;s calendar.
          </li>
          <li>
            <strong>Apple</strong>: iCloud calendars. Gets the event details for bookings Hourhand puts in the host&apos;s calendar.
          </li>
          <li>
            <strong>Zoom</strong>: creates the Zoom meetings for bookings. Gets the meeting time and title.
          </li>
          <li>
            <strong>Meta (WhatsApp Business)</strong>: sends WhatsApp booking messages, sign-in codes and hosts&apos; campaigns, from Hourhand&apos;s number or from a host&apos;s own number. Gets the guest&apos;s phone number and the message, and tells us whether it was delivered and whether the person replied STOP.
          </li>
          <li>
            <strong>MSG91</strong>: sends booking text messages in India. Gets the guest&apos;s phone number and the message.
          </li>
          <li>
            <strong>Anthropic</strong> or, if the host adds their own key, <strong>OpenAI</strong>: writes session prep notes. Gets the guest&apos;s first name, their booking answers and a count of past sessions with that host, but not their email or phone number. On a host&apos;s own key, the host&apos;s account with that company is used.
          </li>
          <li>
            <strong>ElevenLabs</strong> (the voice assistant) and <strong>Exotel</strong> (the phone line in India): answer calls for a host who uses the phone receptionist. They get the caller&apos;s phone number and what is said on the call.
          </li>
          <li>
            <strong>Apple, Google, Mozilla and Microsoft push services</strong>: deliver alerts to the devices a host turns alerts on for. The alert&apos;s content is encrypted, so the push service can&apos;t read it.
          </li>
          <li>
            <strong>A GST data provider</strong>: only once we switch on GST registry checks, which are off today. It gets the GSTIN a host enters and returns what the GST registry holds for it. We will name the provider here before we switch it on.
          </li>
          <li>
            <strong>Calendly</strong> and <strong>Cal.com</strong>: only when a host imports their event types and bookings from there, using the host&apos;s own key. We read from them; we send them nothing.
          </li>
        </ul>
        <p className={p}>
          A host can also send their own data to tools they choose, using Hourhand&apos;s webhooks, API keys or AI assistant connector. Those tools are the host&apos;s choice and run under the host&apos;s terms with them, not ours.
        </p>
        <p className={p}>Some of these companies handle data outside India. We share only what each one needs to do its job. We do not sell personal data to anyone.</p>

        <h2 className={h2}>Cookies</h2>
        <p className={p}>
          We set one cookie: the sign-in session cookie that keeps a host signed in. On booking pages, your 12-hour or 24-hour clock choice is kept in your own browser. We use no analytics or advertising cookies, so there is no cookie banner.
        </p>

        <h2 className={h2}>How long we keep it</h2>
        <p className={p}>
          We keep your data while your account is open. You can delete your account at Dashboard → Settings. A closed account can be recovered for 30 days; after that it is permanently deleted with everything it owns, including event types, bookings, calendar connections and sealed keys. If a guest is still owed a refund, deletion waits until the refund has gone through. Records we must keep by law, such as tax invoices and the records of sales Hourhand&apos;s Razorpay account took, are kept for as long as the law requires.
        </p>

        <h2 className={h2}>Your rights</h2>
        <p className={p}>
          Under India&apos;s Digital Personal Data Protection Act, 2023, and, if you are in the UK or the EU, under the UK GDPR or the GDPR, you can ask us to:
        </p>
        <ul className={ul}>
          <li>tell you what personal data we hold about you and give you a copy;</li>
          <li>correct data that is wrong or out of date;</li>
          <li>delete your data, where we don&apos;t need to keep it by law.</li>
        </ul>
        <p className={p}>
          Write to our grievance officer at <a className={a} href="mailto:Yuvarajgs@marvice.in">Yuvarajgs@marvice.in</a>. We will acknowledge your request within 3 working days and act on it within 30 days. If you are not happy with our answer, you can complain to the Data Protection Board of India, or, in the UK or EU, to your local data protection authority.
        </p>
        <p className={p}>If you booked with a host, the host decides what to ask you and keeps their own records of your booking. You can also contact them directly.</p>

        {/* Working draft, review with a lawyer: the host/processor split, the rights flow and the retention rule below. */}
        <h2 className={h2}>If you booked with a host: your rights</h2>
        <p className={p}>
          When you book with a host, the host decides what to collect and why: under the Digital Personal Data Protection Act, 2023 they are the data fiduciary for your booking details, and Hourhand is their data processor. Hourhand keeps the data for them and gives them the tools to respect your rights.
        </p>
        <ul className={ul}>
          <li><strong>A copy of your data.</strong> Open the link in your booking email and choose &ldquo;Ask for a copy&rdquo;. The host is told at once and can send you everything Hourhand holds about you: your bookings, answers, payments, invoices and the consent record.</li>
          <li><strong>Deletion.</strong> From the same link, choose &ldquo;Ask to delete my data&rdquo;. When the host erases you, your name, email, phone, answers, notes and messages are removed from Hourhand for good. Your past bookings stay in the host&apos;s history without your details.</li>
          <li><strong>What must be kept.</strong> If you paid and the host issued a GST invoice, the invoice is kept for as long as GST law requires (the CGST Act, 2017 asks for 72 months from the due date of the annual return). It keeps its number, date, amounts and your state; your email is removed, and your name is removed too unless the invoice is for ₹50,000 or more. A plain receipt keeps its number, date and amount, without your name or email.</li>
          <li><strong>Withdrawing consent.</strong> Reply STOP to any WhatsApp message to end them. For anything else you agreed to, ask the host; withdrawing is as easy as agreeing.</li>
          <li><strong>Deadlines.</strong> Your manage page shows the date by which the host must respond. The law allows at most 90 days; we ask hosts to answer far sooner.</li>
        </ul>
        <p className={p}>
          If the host doesn&apos;t respond, write to our grievance officer at <a className={a} href="mailto:Yuvarajgs@marvice.in">Yuvarajgs@marvice.in</a> and we will help you reach them.
        </p>

        <h2 className={h2}>Security</h2>
        <p className={p}>
          Pages are served over HTTPS. Calendar tokens, payment keys, AI keys, WhatsApp tokens and hosts&apos; private notes are encrypted with AES-256-GCM, so a copy of the database alone can&apos;t use or read them. Every host&apos;s records are checked against their account on each request, and sign-in uses one-time links that expire after 15 minutes. No system is perfectly safe; if a breach affects you, we will tell you and the authorities as the law requires.
        </p>

        <h2 className={h2}>Children</h2>
        <p className={p}>Hourhand is not for anyone under 18. We do not knowingly collect data from children. If you think a child has given us data, write to us and we will delete it.</p>

        <h2 className={h2}>Changes</h2>
        <p className={p}>If we change this policy in a way that matters, we will email hosts before the change takes effect and update the date at the top.</p>
      </main>
      <footer className="mt-12 border-t border-border pt-6">
        <LegalLinks />
      </footer>
    </div>
  );
}
