# Hourhand

Hourhand gives you one link people can use to book time with you. It checks your calendar so nobody lands on a busy slot, and shows each guest times in their own zone.

## Where things are

| Path | What |
| --- | --- |
| `src/`, `db/`, `scripts/`, `e2e/` | the app, migrations, migrate/seed scripts, end-to-end scripts |
| `docs/deploy.md` | production setup: Coolify, DNS, Resend, Google, Microsoft, Razorpay, WhatsApp, monitoring, backups |
| `docs/backend.md` | every environment variable and the production addresses |
| `docs/specs/`, `docs/architecture.md` | feature specs and the data model (`docs/schema.sql`) |
| `docs/launch/` | pricing, launch plan, landing copy |

Live at [hourhand.cloud](https://hourhand.cloud); staging at staging.hourhand.cloud. `main` deploys through Coolify.

## Run it

```sh
npm install --legacy-peer-deps
npm run dev     # http://localhost:3000
npm run build   # production build
npm run test    # Vitest unit tests
npm run lint    # ESLint
```

`--legacy-peer-deps` is needed because npm 10 trips over Vite's optional peer dependencies. If `next build` then complains about missing native binaries, run `npm rebuild @next/swc-linux-x64-gnu @tailwindcss/oxide`.

## Data: memory or Postgres

Screens only talk to `store` from `src/lib/data`. `HOURHAND_DATA` picks what sits behind it:

- `memory` (the default): an in-memory store seeded with a demo host, Priya Raman (`/priya`). It resets on every restart.
- `postgres`: the Postgres store. Needs `DATABASE_URL` (for example `postgres://user@localhost:5432/hourhand`); it fails at startup without one rather than falling back to memory.

Set up a database (Node 22.18 or later runs the TypeScript scripts directly):

```sh
createdb hourhand
DATABASE_URL=postgres://user@localhost:5432/hourhand npm run db:migrate   # applies db/migrations/*.sql not yet in schema_migrations
DATABASE_URL=postgres://user@localhost:5432/hourhand npm run db:seed      # demo hosts Priya (/priya) and Arun (/arun); skips hosts already there
HOURHAND_DATA=postgres DATABASE_URL=postgres://user@localhost:5432/hourhand npm run start
```

The Postgres integration tests in `src/lib/data/pg-store.test.ts` are skipped unless `TEST_DATABASE_URL` is set. The database it names must have "test" in its name: each run drops and recreates it, then migrates and seeds it. The user needs rights to create databases, and the server must also have a `postgres` database to connect to while doing so.

```sh
TEST_DATABASE_URL=postgres://user@localhost:5432/hourhand_test npm run test
```

## Sign-in

Sign-in uses [Better Auth](https://www.better-auth.com) and needs `HOURHAND_DATA=postgres`. In memory mode there are no accounts: the dashboard opens as the demo host and `/sign-in` says so.

- **Email magic link:** `/sign-in` emails a one-time link that expires after 15 minutes. It goes out through Resend straight away (not through the queue). Without `RESEND_API_KEY` in development, the whole email, link included, is printed once to the server log (`[dev] email to …: Your Hourhand sign-in link`). In production, a missing `RESEND_API_KEY` stops the server from starting. `HOURHAND_MAIL_TO_LOG=1` lets a production build print the link instead; it exists only for end-to-end tests and must never be set on a real deployment.
- **Google:** the button appears only when both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set. Add `https://<your-domain>/api/auth/callback/google` (and `http://localhost:3000/api/auth/callback/google` for local work) as a redirect URI in the Google Cloud console.
- **Sessions:** an httpOnly, SameSite=Lax cookie, `Secure` on https. Every dashboard page and server action checks the session itself through `requireUser()` in `src/lib/auth/session.ts`; there is no middleware-only check. Settings has "Sign out of all devices".
- **Ownership:** every data-layer method that touches a host's records takes that host's id and enforces it in the query. Another host's record reads as "not found".
- **Rate limits:** sign-in links are limited to 3 per email and 10 per address every 10 minutes (sign-in page), and Better Auth limits its own endpoints (5 link requests per address per 10 minutes) in production. Counts are kept in memory, which fits one web container.
- **Deleting an account:** Settings → Delete your account (type your email to confirm). Links stop at once, upcoming bookings are cancelled, every session ends and the account can't sign back in. The job runner permanently deletes accounts closed more than 30 days ago, checking every hour; `npm run db:purge-deleted` does the same by hand. Guests of the cancelled bookings get a cancellation email.
- **New hosts** get a booking-link slug from their name or email (`src/lib/auth/slug.ts`).

Environment variables for sign-in:

| variable | needed for |
| --- | --- |
| `BETTER_AUTH_URL` | the public base URL, for example `https://hourhand.app`. **Required in production**: without it sign-in links would be built from the request's Host header, so the app refuses to start |
| `TRUSTED_PROXIES` | comma-separated networks of your own reverse proxy (default: private ranges, which fits Coolify's Traefik). Rate limits read the client address from the entry the proxy appended, so visitors can't forge it |
| `HOURHAND_ALLOW_MEMORY` | `1` only for a public demo. A production server refuses `HOURHAND_DATA=memory` (no sign-in) without it |
| `BETTER_AUTH_SECRET` | signing sessions; a long random string (`openssl rand -hex 32`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in (optional) |
| `RESEND_API_KEY`, `EMAIL_FROM` | sending email. `EMAIL_FROM` is a sender on your verified Resend domain, for example `Hourhand <booking@hourhand.cloud>`. **Required in production** |
| `HOURHAND_WORKER` | `0` to run a server without the job runner (only if another process runs it) |

## Email and jobs

Booking emails are queued in the `notifications` table inside the same transaction as the booking change, so a booking never exists without its emails (and a failed booking sends none). A job runner inside the server process (`src/instrumentation.ts`, Postgres mode only) sends them:

- **What is sent:** the guest's confirmation (with a calendar file) and the host's notice on booking; reminders to the guest 24 hours and 1 hour before (only those still in the future when booked); "moved" emails on a reschedule; cancellation emails to both on a cancel. When a host closes their account, only the guests are emailed.
- **When:** a booking change wakes the runner at once; otherwise it checks every 15 seconds.
- **Retries:** a temporary failure (rate limit, Resend outage, network) is retried after 1, 5, 30 and 120 minutes. After 5 attempts, or on a permanent error such as a rejected address, the row ends as `failed` with `last_error`. That is the dead-letter log: `select kind, recipient, last_error from notifications where status = 'failed'`. After a long outage, send them again with `update notifications set status = 'queued', attempts = 0, send_at = now(), last_error = null where status = 'failed' and updated_at > now() - interval '1 day'`; anything no longer worth sending is skipped at send time.
- **Never twice:** each row is claimed with `FOR UPDATE SKIP LOCKED` and a 5-minute lease, and its id is sent to Resend as the idempotency key, so several servers can run the runner and a crash mid-send does not email twice.
- **Never stale:** once a booking is cancelled or moved, nothing but the cancellation emails goes out about it, even an email that was already waiting to retry. Reminders for a started booking, and any booking email after the meeting has ended, are skipped too, each recorded as `skipped` with the reason.

## Google Calendar

Hosts connect Google Calendar from Dashboard → Calendars. It needs the Postgres store, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (the same OAuth client as Google sign-in) and `TOKEN_ENCRYPTION_KEY`.

- **Permissions:** the calendar list (read-only), free/busy on the calendars the host can see (`calendar.events.freebusy`: when they're busy, never what the meetings are), and events on calendars the host owns, plus the account's email. Never full calendar access. If the host unticks one on Google's screen, Hourhand says so and keeps nothing.
- **Handshake:** a sealed 10-minute cookie ties Google's callback to the host who started it, with PKCE. A forged or replayed callback is refused.
- **Tokens** are encrypted with AES-256-GCM using `TOKEN_ENCRYPTION_KEY` and bound to their account; a database dump or backup can't use them. Disconnecting asks Google to revoke the grant and deletes the tokens.
- **Busy times:** the job runner reads free/busy from each checked calendar every 5 minutes (2 while failing), far enough ahead to cover the host's longest booking window, and replaces the cached busy times in one transaction. A calendar Google can't read fails the sync; it is never treated as free.
- **Instant sync:** on a public https address, Hourhand asks Google to watch each checked calendar (renewed weekly, stopped when the host unchecks it or disconnects). When a meeting is added or moved, Google pings `/api/webhooks/google-calendar` and that host syncs within seconds, or within a minute if it synced in the last 30 seconds (a burst of pings is one sync). A ping only says "look again" and must carry the channel's own random token (only its hash is stored); a failing connection keeps its retry schedule; a forged or lost ping changes nothing, because the 5-minute poll keeps running. Calendars Google won't watch (holiday calendars, some shared ones) stay on polling. On `http://localhost` there is no push, only polling.
- **Health:** if a connection hasn't synced for 15 minutes, its host's pages offer no times (so nobody books over a meeting) and the header shows it. After 3 failures in a row, or at once when the host revoked access, the host gets one email per outage with a link to fix it.
- **Booked events:** each booking is written to the calendar the host picks (only calendars they own), with the guest as an attendee and, for Google Meet event types, a Meet link. Google sends no email (`sendUpdates=none`); Hourhand's own emails carry the link. A guest's confirmation waits up to 3 minutes for the link, and goes without it if the calendar write fails. Reschedules move the same event; cancellations delete it. The event id is fixed per booking, so a retry never creates a second event.

Add these as authorized redirect URIs on the OAuth client: `https://<your-domain>/api/calendars/google/callback`, and `http://localhost:3000/api/calendars/google/callback` for local work (alongside the sign-in one).

| variable | needed for |
| --- | --- |
| `TOKEN_ENCRYPTION_KEY` | encrypting calendar tokens: 64 hex characters (`openssl rand -hex 32`). **Required when Google is configured**; keep it safe, changing it means every host reconnects |
| `GOOGLE_API_BASE_URL`, `HOURHAND_E2E` | end-to-end tests against a fake Google only. A production server ignores the first unless the second is `1`; never set either on a real deployment |

## Zoom

Set `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET` and `ZOOM_WEBHOOK_SECRET` (a Zoom General app; steps in `docs/deploy.md`, section 6b). Needs `TOKEN_ENCRYPTION_KEY`. A host connects their own Zoom from Dashboard → Integrations; every booking on an event type set to Zoom then gets its own meeting, made by the job queue, sent in the confirmation and calendar invite, moved on reschedule and deleted on cancel. Without the variables, Zoom event types still work but get no link, and the editor says so.

## Outlook and Microsoft

Set `MICROSOFT_CLIENT_ID` and `MICROSOFT_CLIENT_SECRET` (an Entra app; steps in `docs/deploy.md`, section 6). Either Google or Microsoft can be configured without the other; both need `TOKEN_ENCRYPTION_KEY`.

- **Connect Outlook** (Dashboard → Calendars, and onboarding): work, school and personal Microsoft accounts. Busy times are read every 5 minutes from each checked calendar (events shown as free don't block). Outlook has no instant push yet; Google does.
- **Teams links**: an event type whose location is Microsoft Teams gets a Teams meeting when the booking goes to a work or school Outlook calendar that allows Teams. The guest's confirmation waits up to 3 minutes for the link. Personal Outlook.com calendars, and Google calendars, get no Teams link; the confirmation goes without one.
- **Sign in with Microsoft**: on the sign-in page. Microsoft isn't trusted to link accounts by email, so if that email already has a Hourhand account, sign in with an email link instead.
- Microsoft replaces the refresh token on every refresh; Hourhand stores each new one (sealed) before using the access token.
- For local testing, `MICROSOFT_LOGIN_BASE_URL` and `MICROSOFT_GRAPH_BASE_URL` point at a fake; they are ignored in production unless `HOURHAND_E2E=1`.

## Plans and billing

Hosts choose a plan from Dashboard → Plan. Rupees go through Razorpay subscriptions (UPI AutoPay or card), US dollars through Stripe Checkout. It needs the Postgres store.

- **Free:** 2 calendars checked for conflicts and a "Booked with Hourhand" footer on the booking pages. **Solo** and **Duo** remove both. Prices are in `src/lib/billing/plans.ts`; INR prices show 18% GST separately. Duo's second person isn't built yet, and the page says so.
- **Plan state comes only from the provider.** A webhook only tells Hourhand which subscription changed; Hourhand re-reads that subscription from Razorpay or Stripe (under a lock, so two events can't interleave) and saves what it finds. Events arriving late, twice or out of order still end correct. Nothing the browser sends changes a plan.
- **Webhooks** check the signature on the raw body (Stripe: refused if older than 5 minutes), are recorded once in `webhook_events`, and answer 500 when saving fails so the provider retries. A repeated event is acknowledged and ignored.
- **Paid features** count while the subscription is active, or while a failed renewal is being retried. Paused, ended, or unpaid (the provider stopped retrying: Razorpay "halted", Stripe "unpaid") means Free until the card is updated.
- **One subscription per host:** checkout is refused while one is live, paused or unpaid. If a host pays two Razorpay links from two tabs, the server log says `two open subscriptions`; refund one from the Razorpay dashboard. A late "cancelled" for an old subscription never takes away the plan a newer one pays for.
- **Cancel** stops renewal and keeps the plan to the end of the paid period. **Pause** stops charges and paid features until the host resumes. Stripe hosts also get "Card and invoices" (Stripe's billing portal).
- **Renewal reminder:** an email 7 days before each renewal, once per period, and not sent if the host cancelled or paused in the meantime.
- **Downgrades** don't switch calendars off: a host who drops to Free keeps the calendars already checked (so nothing gets double-booked), but can't turn on more than 2.
- **Not built yet:** switching between Solo and Duo on a live subscription (cancel, then choose again), and extra Duo seats.

Set up, in test mode first. **Razorpay:** create 4 Plans (Solo and Duo, monthly and yearly: ₹399, ₹3,990, ₹599, ₹5,990 before GST) and a webhook to `https://<your-domain>/api/webhooks/razorpay` with the `subscription.*` events. **Stripe:** one Product per plan with a monthly and a yearly Price ($7, $70, $11, $110), the Customer Portal turned on, and a webhook to `https://<your-domain>/api/webhooks/stripe` with `checkout.session.completed`, `customer.subscription.*` and `invoice.*`.

| variable | needed for |
| --- | --- |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Razorpay API keys |
| `GSTIN_LOOKUP_PROVIDER` | Optional. Checks hosts' GST details against the GST registry when they save. Blank (the default) checks the GSTIN's format only; no provider is wired yet, and each one adds its own key variables |
| `RAZORPAY_WEBHOOK_SECRET` | the value you type when creating the Razorpay webhook |
| `RAZORPAY_PLAN_SOLO_MONTH`, `RAZORPAY_PLAN_SOLO_YEAR`, `RAZORPAY_PLAN_DUO_MONTH`, `RAZORPAY_PLAN_DUO_YEAR` | the Razorpay Plan ids (`plan_…`) |
| `RAZORPAY_PLAN_CLINIC_3_MONTH` … `RAZORPAY_PLAN_CLINIC_10_MONTH` | the Clinic plan's Razorpay Plan ids, one per practitioner count (see docs/launch/pricing.md) |
| `STRIPE_SECRET_KEY` | Stripe API key (`sk_test_…` first) |
| `STRIPE_WEBHOOK_SECRET` | the signing value Stripe shows for the webhook (`whsec_…`) |
| `STRIPE_PRICE_SOLO_MONTH`, `STRIPE_PRICE_SOLO_YEAR`, `STRIPE_PRICE_DUO_MONTH`, `STRIPE_PRICE_DUO_YEAR` | the Stripe Price ids (`price_…`) |
| `RAZORPAY_REFERRAL_OFFER_ID` | the Razorpay Offer (`offer_…`) that takes a referral's free month off a renewal (see Referrals below). Without it, Razorpay hosts' free months wait, and the server log says why |
| `RAZORPAY_API_BASE_URL`, `STRIPE_API_BASE_URL` | end-to-end tests against fakes only; ignored in production unless `HOURHAND_E2E=1`. Never set on a real deployment |

A provider shows as "not set up" until its API key and webhook value are both set.

### Referrals

Each host gets a random link, `https://<your-domain>/r/<code>` (Dashboard → Referrals). Someone who opens it and signs up within 30 days is linked to that host. When that new host's first payment for Solo or Duo goes through (a signed billing webhook: Razorpay `subscription.charged`, Stripe `invoice.paid` with money paid), both get a free month: one month of Solo off their next renewal ($7 on Stripe; ₹398 on Razorpay, so the host pays ₹1 that month). Code: `src/lib/referrals/`.

- **Only real money counts.** Signing up, a subscription being activated, or a fully discounted invoice don't pay out. Each referral pays out once, however many times the webhook arrives.
- **Limits:** one referral per new account; at most 12 rewarded referrals per referrer in any 12 months (the new host still gets theirs after that); no self-referral. Self-referral means the same mailbox (case, `+tags` and Gmail dots ignored), the same card (Stripe gives a card fingerprint; Razorpay doesn't, so this rule only covers Stripe), or a browser the referrer used in the last 30 days (`hh_dev` cookie). Colleagues on the same email domain can refer each other.
- **How the free month is given.** Stripe: a credit on the customer's balance of one Solo month, which Stripe takes off the next invoice. Razorpay: a Single Use Offer linked to the subscription through the Update Subscription API; Razorpay applies an offer linked to an active subscription at the end of the current billing cycle, and one at a time, so a second free month waits a cycle. Razorpay can't update UPI AutoPay or eMandate subscriptions: for those hosts the free month is a month of Solo added after their paid plan ends, shown as such on their Referrals page.
- **A free month is only used when it really came off.** Stripe: the next paid invoice (even $0, when the credit covered it all). Razorpay: a renewal charged at most the plan price less ₹398 (₹1 for Solo monthly). A Razorpay renewal charged in full means the offer wasn't applied: the month goes back to waiting, is linked again for the next renewal, and `referral_credits.missed_renewals` counts the miss for support.
- **Credits never become cash.** Stripe doesn't refund a customer balance; a Razorpay offer only reduces a charge.
- **Razorpay setup:** in the Razorpay Dashboard, create one Subscriptions Offer: Single Use, flat discount. Razorpay requires more than ₹1 left to charge after an offer, so a renewal can never be fully free. Hourhand's Plans charge ₹399, so the Offer is **₹398 flat** and the host pays ₹1 that month (`RAZORPAY_REFERRAL_DISCOUNT_INR` in `src/lib/referrals/credits.ts` must match it). Set its id as `RAZORPAY_REFERRAL_OFFER_ID`.

## Payments at booking

Hosts on Solo or Duo can charge guests for an event type, in rupees through Razorpay. **The money goes straight to the host's own Razorpay account; Marvice never holds it.** It needs the Postgres store and `TOKEN_ENCRYPTION_KEY`.

- **Connecting:** Dashboard → Integrations. The host pastes their own Razorpay key pair; Hourhand checks it with Razorpay, then stores it encrypted (AES-256-GCM, bound to the host) and shows only a masked key id and Test/Live. Disconnecting deletes it. Later, Razorpay OAuth can replace pasted keys without changing the payment code (needs Marvice approved as a Razorpay technology partner).
- **Pricing:** a "Price (₹)" field on the event type, ₹1 to ₹5,00,000. Setting one needs a paid plan and a connected Razorpay account, checked on the server. Razorpay's fee comes out of what the host receives.
- **Booking:** a priced booking holds its time for 15 minutes as "awaiting payment" (nobody else can take it), and Hourhand creates a Razorpay order on the host's account. The guest pays in Razorpay Checkout (UPI, cards, netbanking). Nothing is emailed or written to the calendar until the payment is confirmed.
- **Confirming:** the browser's result is only a hint. Hourhand checks the Checkout signature with the host's key against the order it created, then reads the payment from Razorpay (right order, right amount, captured; an authorized payment is captured), and only then confirms.
- **Background check:** every few seconds the job runner looks at pending payments a minute old or more: a guest who paid and closed the tab is confirmed; an unpaid hold past 15 minutes is released; a payment that lands within 30 minutes after its hold was released is refunded. The Pay button and Razorpay Checkout both close when the hold ends.
- **Refunds:** cancelling a paid booking (host, or guest within the event's cancellation window) refunds the full amount from the host's Razorpay account; the emails say so. A refund is asked for once per payment (Razorpay receipt `hh-<payment id>`, and existing refunds are checked first), and retried every 5 minutes if Razorpay refuses (for example, low balance); the host's booking page shows it.
- **Rescheduling** keeps the payment: no refund, no second charge.
- **Disconnecting Razorpay** is refused while a guest's payment is still being confirmed or refunded. **Closing an account** refunds paid upcoming bookings, and the 30-day purge waits until those refunds have gone through.
- **Free hosts:** a priced event of a host whose plan lapsed can't be booked; guests are told to contact the host.
- **Ask a question** (Dashboard → Questions, off by default): guests send one written question at `/<slug>/ask`, free or paid in rupees, and get the host's written answer by email and on a private page. The host sets the price, "reply within" 1 to 14 days and a short intro. A paid question needs a paid plan and an account that can take the money (the host's own Razorpay, or Hourhand's under platform payments); it opens only once Razorpay shows the payment captured. Declining a paid question refunds it in full. Unpaid questions lapse after a day (spec: docs/specs/B19-questions.md).
- **Digital products** (Dashboard → Products, off by default): hosts sell a file (up to 10 MB each, 50 MB per host, stored in the database) or a private link at `/<slug>/shop`, free or paid in rupees. The buyer gets a private download page by email; each order allows 20 downloads. A paid product needs a paid plan and an account that can take the money; refunding an order stops its download and returns the money in full (spec: docs/specs/B20-digital-products.md).
- **Not built:** Stripe for non-INR (Stripe is invite-only for Indian businesses), partial refunds or cancellation fees, deposits, payment links for existing bookings, and the host's own webhook (not needed: Hourhand checks Razorpay itself).

## Booking webhooks

Dashboard → Integrations → Webhooks. A host adds up to 5 `https://` URLs and picks which events each gets:
`booking.created`, `booking.cancelled`, `booking.rescheduled` (a move is a new booking; `rescheduled_from` names the old one).
Deliveries are queued in the same transaction as the booking change (`webhook_deliveries`) and sent by the job runner,
with retries after 1, 5, 30, 120, 360, 720 and 1440 minutes, then marked failed. "Send a test" queues a `ping`.
URLs on private, loopback or link-local addresses are refused when saved and again at connect time (`src/lib/webhooks/guard.ts`).
Needs `TOKEN_ENCRYPTION_KEY` (each endpoint's signing key is sealed with it).

Each request is a JSON `POST` with headers `Hourhand-Event`, `Hourhand-Delivery` (unique per delivery; use it to drop
repeats) and `Hourhand-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>" with the signing key>`.

```json
{ "event": "booking.created", "id": "…", "created_at": "2026-11-25T10:00:00.000Z",
  "data": { "booking": { "id": "…", "status": "confirmed", "start": "…", "end": "…", "location": "google_meet", "rescheduled_from": null, "created_at": "…" },
            "event_type": { "id": "…", "name": "Coaching", "slug": "coaching", "duration_minutes": 45 },
            "guest": { "name": "Meera Iyer", "email": "meera@example.com", "phone": null, "timezone": "Asia/Kolkata" } } }
```

Checking it in Node (an n8n Code node works the same way, with the raw body):

```js
import { createHmac, timingSafeEqual } from "node:crypto";
const [t, v1] = req.headers["hourhand-signature"].split(",").map((p) => p.split("=")[1]);
const expected = createHmac("sha256", process.env.HOURHAND_SIGNING_KEY).update(`${t}.${rawBody}`).digest("hex");
const ok = timingSafeEqual(Buffer.from(v1), Buffer.from(expected)) && Math.abs(Date.now() / 1000 - Number(t)) < 300;
```

## Links: single-use and one-off

Dashboard → Links.

- **Single-use link**: books one of your event types once, at `/l/<token>`. The link is shown once when you make it (copy it then); only its SHA-256 is stored. The Links page shows each link as open, used (with who booked), expired or revoked, and you can revoke an open one.
- **One-off meeting**: up to 20 times you pick, in your own time zone, for one person. They see only the times you're still free for and book one; the link expires after the last time. One-off meetings don't appear under Event types.
- **Hidden event type**: "Only people with the link can book" in the editor takes it off your booking page; its own address still books.
- A link is used by a booking made through it, unless the system cancelled that booking or it's a payment hold whose time has run out, so an abandoned payment frees the link. Two guests on one link at once: exactly one books. A refused link (used, expired, revoked, unknown) shows only its state, never whose it was.

## Host actions on a booking

From Dashboard → Bookings → a booking, the host can:

- **Cancel** an upcoming booking (any time, with an optional reason, after a confirm step). The guest is told the host cancelled, and a paid booking is refunded in full from the host's Razorpay account.
- **Move** it to another free time (the same free-time rules as booking). The guest is emailed "<host> moved your booking"; a paid booking keeps its payment.
- **Mark a no-show** once the booking has started, and undo it. The bookings list shows it.

A booking still waiting on payment, or already cancelled, has no actions.

## Extras for India-first hosts

- **WhatsApp buttons**: on an upcoming booking, "Message on WhatsApp" opens WhatsApp from the host's own number with a confirmation, reminder or change-or-cancel message already written. Numbers without a country code are taken as +91. No WhatsApp account is connected; the official API comes later.
- **Holidays**: Dashboard → Availability → Holidays lists India's gazetted holidays for the next 12 months (DoPT orders for 2026 and 2027). Tick the ones you take off; each becomes a day off. Festivals that follow the moon are marked, since their dates can shift.
- **Running late**: from 2 hours before a booking until 30 minutes after it starts, the guest's manage page has "Running late" buttons (5 to 30 minutes). The host gets one email per choice, and the booking page shows it.
- **Book again**: when the host cancels, the guest's email offers the three free times nearest the cancelled one (never that one). Each opens the booking page on that day.
- **Appearance**: dark mode follows the device; Settings and every booking page also have a Device / Light / Dark switch, kept per browser.
- **Time-zone check**: if a guest looks at times in a zone other than their device's, the booking form asks them to confirm they'll be in that zone. It also shows the time on the host's clock when the two differ.

## Money features for coaches, tutors and consultants

- **Weekly repeats**: on a free event type, set "Weekly repeats" (up to 12). Guests then pick "Every week for N weeks". Every week is checked and booked together, or none are: if a later week isn't free, the guest is told which. Each week is an ordinary booking with its own reminders, calendar event and change link. The first week's confirmation lists every date and adds them all to the guest's calendar. Guests and hosts can cancel one week, or that week and the later ones, in one step.
- **Session packages** (Dashboard → Packages): sell N sessions of one event type for one price, paid by UPI, card or netbanking straight into your Razorpay. The booking page shows "Save with N sessions for ₹X". The buyer gets a private link showing how many sessions are left and the end date, and books from there with nothing to pay. A session cancelled in time goes back into the package. Packages need a paid plan and Razorpay; there are no automatic refunds (refund from Razorpay if needed).
- **Staff admin** (`/admin`, Hourhand staff only): super admins are set with `SUPER_ADMIN_EMAILS` and add admins or other super admins by email at /admin/staff. Admins get a read-only overview, a host search and each host's account details (plan, connections, counts; never client details or secrets). Super admins also manage staff, read the audit log (every staff action, including each host account opened), and can give a host a complimentary Solo or Duo plan, or put them back on Free, without billing. A host paying through Razorpay or Stripe is never changed from here. Super admins also approve, decline, suspend and reactivate hosts, and can switch on "require my approval for new hosts" (off by default; a host who isn't approved can sign in but has no public pages and takes no new bookings). They read each host's clients, bookings with answers, private notes and payments, and the gateways connected (a masked key id only), see sign-ups per day, and download every host as a CSV. Every move and every customer-data page viewed is in the audit log (spec: docs/specs/B17-super-admin.md). At /admin/payments a super admin saves Hourhand's own Razorpay key pair (checked with Razorpay, stored encrypted, shown masked), sets a default commission, and on each host's page chooses how that host's guests pay: their own Razorpay or Stripe (the default), Hourhand's Razorpay split at once with the host through Razorpay Route, or Hourhand's Razorpay in full with payouts recorded by hand against a running balance. Each payment keeps the account that took it, so confirming and refunding it never depend on later changes (spec: docs/specs/B18-platform-payments.md). Staff sign in at /sign-in like anyone else; everyone else gets a 404 at /admin.
- **Memberships** (Dashboard → Memberships, Solo and Duo): sell a monthly plan such as "4 sessions a month, ₹6,000", renewed automatically through a Razorpay Subscription on your own Razorpay account (card e-mandate or UPI Autopay). Each charge Razorpay confirms by webhook adds that month's sessions; clients book them from a private link (`/member/<token>`) and can cancel there at any time (it runs to the end of the paid month). Unused sessions can lapse, carry over up to a limit, or carry over without limit. A failed renewal stops new sessions and emails both of you; a GST invoice goes out for every charge if you've added GST details. Setup: enable Subscriptions on your Razorpay account, then add the webhook URL and secret shown on the Memberships page under Razorpay → Accounts & Settings → Webhooks. Above ₹15,000 a month, RBI rules make the client approve each renewal with an OTP or UPI PIN.
- **No-show deposit** (event type → No-show deposit): a free event type can ask for a refundable deposit to hold the time. It's refunded in full a day after the session, unless you mark a no-show before then, and whenever the booking is cancelled in time. You can set a price or a deposit, not both, and there are no weekly repeats with a deposit.
- **GST invoices** (Dashboard → Invoices): if you're GST-registered, add your legal name, address, GSTIN, SAC and rate. Every guest who pays you a price (a booking or a package) then gets a tax invoice by email, numbered PREFIX/FY/serial. A refund issues a credit note. Prices are taken as including GST. Place of supply is your registered state, since guests' addresses aren't collected. Deposits aren't invoiced. You can download a month as CSV for your accountant. **Check your SAC, rate and invoice format with your CA before relying on it.**

## What is fake today

- **Calendar in demo mode:** the seed's "Work" calendar is demo data with no tokens; the sync leaves it alone. Instant sync needs a public https address, so on localhost busy times are at most 5 minutes old.
- **Email in development:** without `RESEND_API_KEY`, every email is printed to the server log instead of sent.
- **WhatsApp API and iCloud calendars:** not wired up yet. WhatsApp sending from Hourhand will need `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID`; until then the WhatsApp buttons open the host's own app.

## Layout

- `src/app` routes: `/dashboard/*` for the host, `/[slug]` and `/[slug]/[event]` for guests, `/b/[token]` to manage a booking.
- `src/components/ui` shared Button, Input, Label and Card.
- `src/lib/slots.ts` works out which times can be booked.
- `src/styles/tokens.css` colours, type and spacing, light and dark.
