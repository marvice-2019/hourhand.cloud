import type { Metadata } from "next";
import Link from "next/link";
import { LegalLinks } from "@/components/LegalLinks";

export const metadata: Metadata = {
  title: "Terms · Hourhand",
  description: "The terms for using Hourhand: accounts, plans and billing, booking payments, acceptable use, liability and how to reach us.",
};

const h2 = "mt-10 font-display text-lg text-text";
const p = "mt-3 text-text";
const ul = "mt-3 list-disc space-y-2 pl-5 text-text";
const a = "text-accent underline underline-offset-4";

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      {/* Working draft under Indian law; have a lawyer review before public launch. */}
      <Link href="/" className="text-sm text-text-muted underline underline-offset-4">
        Hourhand home
      </Link>
      <main>
        <h1 className="mt-6 font-display text-xl text-text">Terms of service</h1>
        <p className="mt-2 text-sm text-text-muted">Last updated 5 December 2026</p>

        <p className={p}>These terms are the agreement between you and us when you use Hourhand. By creating an account or booking through Hourhand, you agree to them.</p>

        <h2 className={h2}>Who we are</h2>
        <p className={p}>
          Hourhand is run by Marvice Media Private Limited, 37, Veeraragavapuram, Ekkadu Post, Tiruvallur, Tamil Nadu 602021, India (GSTIN 33AAMCM6642H1ZB). &ldquo;We&rdquo; and &ldquo;us&rdquo; mean that company.
        </p>

        <h2 className={h2}>Your account</h2>
        <ul className={ul}>
          <li>You must be 18 or older and give us a real email address you control.</li>
          <li>You are responsible for what happens under your account. Keep access to your email safe, because that is how you sign in.</li>
          <li>You own the content you add, such as event types and booking questions. You let us store and show it only to run the service.</li>
          <li>You can close your account at any time from Dashboard → Settings.</li>
        </ul>

        <h2 className={h2}>Plans and billing</h2>
        <ul className={ul}>
          <li>Hourhand has a Free plan and paid plans. Paid plans are billed in advance, monthly or yearly, as a Razorpay subscription.</li>
          <li>Prices are shown before GST. 18% GST is added at checkout.</li>
          <li>You can cancel any time from your plan page. Your plan continues to the end of the period you have paid for, and then does not renew.</li>
          <li>We do not refund part periods, unless the law requires it.</li>
          <li>We email you 7 days before each renewal. If we change a price, we tell you by email before it applies to your next renewal.</li>
          <li>If a renewal payment fails and is not fixed, your account moves to the Free plan.</li>
        </ul>

        {/* Working draft, review with a lawyer: who is the seller on a Route split sale, the GST on the commission, and the refund rules below. */}
        <h2 className={h2}>Payments from your guests</h2>
        <p className={p}>On a paid plan you can charge guests for bookings and for the things you sell.</p>
        <ul className={ul}>
          <li>
            <strong>Bookings, packages (including bundles), paid questions and memberships.</strong> Guests pay straight into your own Razorpay account (in India) or your own Stripe account (elsewhere). Hourhand is not a party to these payments: we do not hold the money and take no commission. When you cancel a paid booking, or a refund is due, Hourhand asks Razorpay or Stripe to refund the guest from your account.
          </li>
          <li>
            <strong>Digital products, recordings and cohort places.</strong> Guests pay into Hourhand&apos;s Razorpay account, and Razorpay sends your share to your own linked Razorpay account straight away (Razorpay Route). Hourhand keeps a commission of 10% of the first ₹5,000 of each sale and 6.5% of any amount above ₹5,000, plus GST on that commission at 18%. The rest is your share. Razorpay&apos;s fee on these sales is charged to Hourhand. To sell at a price, you need a Razorpay account that Hourhand has linked for split payments. When one of these sales is refunded, the guest gets the full price back from Hourhand&apos;s account, Razorpay takes your share back from your linked account, and Hourhand gives back its commission and the GST.
          </li>
        </ul>
        <p className={p}>
          You are the seller of your sessions and products to your guests. You are responsible for your own terms with your guests, for your taxes, and for following Razorpay&apos;s or Stripe&apos;s terms for your own account.
        </p>

        {/* Working draft, review with a lawyer and CA: invoices and receipts issued in the host's name, and the GST registry check. */}
        <h2 className={h2}>Invoices and receipts to your guests</h2>
        <ul className={ul}>
          <li>
            After each payment in rupees for a booking, package, month of a membership, digital product, recording or cohort place, Hourhand emails your guest a document in your name, with a link to view and print it. Deposits and paid questions get none.
          </li>
          <li>
            If you have added GST details, the document is a GST tax invoice with your GSTIN, and a refund gets a credit note. If you have not, it is a plain receipt with no GST on it, and a refund gets a refund receipt.
          </li>
          <li>
            These invoices and receipts are yours. Hourhand prepares and sends them from the details you enter. You are responsible for your GST details, SAC code and GST rate being right, and for your GST returns. Hourhand&apos;s commission on a product or cohort sale is not shown on your guest&apos;s document.
          </li>
          <li>
            When we have switched on GST registry checks, we check your GSTIN, legal name and state against the GST registry when you save your details, and refuse details the registry contradicts.
          </li>
        </ul>

        {/* Working draft, review with a lawyer: this section is meant to serve as the fiduciary-processor contract (DPDP Act 2023, s.8(2)). */}
        <h2 className={h2}>Your clients&apos; data</h2>
        <p className={p}>
          For the personal data of the people who book you, you are the data fiduciary under the Digital Personal Data Protection Act, 2023, and Hourhand is your data processor. We process it only to run Hourhand for you, keep it secure, and do not use it for anything else. You are responsible for having a lawful reason to collect it, for what you ask on your booking form, and for answering your clients&apos; requests to see or delete their data; Hourhand gives you a consent record, an export and an erasure tool for each client, and tells you when a client asks. If we become aware of a breach affecting your clients&apos; data, we will tell you without delay with what you need to inform them and the Data Protection Board.
        </p>

        <h2 className={h2}>Acceptable use</h2>
        <p className={p}>Do not use Hourhand to:</p>
        <ul className={ul}>
          <li>break the law, or collect data about people without a lawful reason;</li>
          <li>send spam, or mislead or harass guests;</li>
          <li>try to get into accounts or data that are not yours, or disrupt or overload the service;</li>
          <li>copy, resell or reverse engineer the service, except where the law allows it.</li>
        </ul>

        <h2 className={h2}>WhatsApp messages</h2>
        <p className={p}>
          WhatsApp campaigns, and booking messages when you connect your own number, go out from your own WhatsApp
          Business number; the send-from-your-phone links open your own WhatsApp. They are sent under WhatsApp&apos;s
          and Meta&apos;s rules, and only to people who agreed to hear from you. WhatsApp can limit, block or ban a number,
          for example when people report or block your messages. Hourhand doesn&apos;t control that and isn&apos;t responsible
          if your number is limited, blocked or banned, or for any loss that follows, and it can&apos;t get a number unblocked.
          You agree to this in Hourhand before you first use WhatsApp campaigns.
        </p>

        <h2 className={h2}>Availability</h2>
        <p className={p}>
          We work hard to keep Hourhand running, but we do not promise it will always be available or free of errors. Calendar providers such as Google can fail or change. When we can&apos;t check a calendar, we show it on the sync light and pause bookings for that host, so guests are not offered times we can&apos;t confirm. You should still keep an eye on your own calendar.
        </p>

        <h2 className={h2}>Sync guarantee</h2>
        <p className={p}>
          On a paid plan, if Hourhand books two guests into overlapping times because it failed to read a connected calendar, your next month on that plan is free. To claim it, email us within 7 days of the booking with the two bookings. It applies once per billing period, and not when the overlap comes from a calendar that was disconnected and shown as such on the sync light, or from times you added or changed yourself. This credit is the whole of our responsibility for such an overlap.
        </p>

        <h2 className={h2}>Limitation of liability</h2>
        <p className={p}>
          As far as the law allows, we are not liable for indirect or consequential losses, such as lost income or missed bookings. Our total liability for any claim relating to Hourhand is limited to the fees you paid us in the 12 months before the claim. Nothing in these terms limits liability that cannot be limited under Indian law.
        </p>

        <h2 className={h2}>Ending the agreement</h2>
        <p className={p}>
          You can stop using Hourhand and close your account at any time. We may suspend or close an account that breaks these terms or puts others at risk; where we can, we will tell you first and give you a chance to fix it. When an account is closed, its data is handled as our <Link href="/privacy" className={a}>privacy policy</Link> describes.
        </p>

        <h2 className={h2}>Changes to these terms</h2>
        <p className={p}>If we change these terms in a way that matters, we will email account holders before the change takes effect. If you keep using Hourhand after that, the new terms apply.</p>

        <h2 className={h2}>Law and courts</h2>
        <p className={p}>These terms are governed by the laws of India. The courts at Chennai, Tamil Nadu have exclusive jurisdiction over any dispute about them.</p>

        <h2 className={h2}>Contact</h2>
        <p className={p}>
          Yuvaraj G S, <a className={a} href="mailto:Yuvarajgs@marvice.in">Yuvarajgs@marvice.in</a>, +91 78456 67204.
        </p>
      </main>
      <footer className="mt-12 border-t border-border pt-6">
        <LegalLinks />
      </footer>
    </div>
  );
}
