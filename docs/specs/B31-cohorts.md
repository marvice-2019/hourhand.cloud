# B31: Cohorts (a paid group program over several dated sessions, like Topmate)

## What it does

A host runs a group program: one price, a fixed set of dated sessions, a seat limit, one join link for every session and an
optional group or community link. Guests take a place, free or through Razorpay, and get a private page with the dates in their
own time zone and the links. Cohorts start switched off.

## Host (Dashboard → Cohorts)

- Up to 20 cohorts: title, link name (`/<slug>/cohorts/<link name>`), description, price (₹0 = free, up to ₹1,00,000),
  seats (1 to 500), session length (15 to 480 minutes), 1 to 20 session start times entered in the host's own time zone,
  join link (https, required to go on sale) and group link (https, optional).
- The dates must be in the future, at least one session apart, and clear of the host's other cohorts and of bookings that are
  confirmed or waiting on payment or approval. A price needs a paid plan and an account that can take the money, as for
  products (B20).
- Once anyone has a place, or a checkout is holding one, **the dates and the session length are fixed**, so nobody's plans
  change under them. Title, description, links, price for new guests and seats (never below the places given) can still change.
- **Places** (paid, refunding, refunded) are listed with name, email and amount. **Refund in full** on a paid place removes the
  links at once; the job runner refunds it on the account that took the money (receipt `c-<enrolment id>`, existing refunds
  checked first, `reverse_all` after a Route transfer). Cohorts can't be deleted; switch one off instead.

## Calendar

Every session of a cohort that is on sale, or that anyone has a paid place in, blocks the host's booking times for its whole
length (`listCohortHolds` in the data store, merged into `checkDay` like poll holds). The availability check shows such a slot as
"taken by a cohort session". A draft with nobody in it holds nothing.

## Guests

1. The host's profile lists cohorts on sale whose first session is still ahead, under "Group programs" (all nine guest
   languages). `/<slug>/cohorts/<cohort>` shows the dates in the host's zone (named), the seats left and the join form (name,
   email; the browser's time zone is sent along). Only for approved, open hosts. `cohorts` is now a reserved event-type slug.
2. Seats: paid places plus checkouts started in the last 30 minutes. A cohort with no seat left answers 409 `full`.
3. Free: the place is given at once. Paid: a Razorpay order on the collecting account (with B18's Route transfer on `split`),
   confirmed only after Razorpay shows the payment captured. The job runner settles a payment whose tab was closed and fails an
   unpaid checkout after a day.
4. A payment that lands after every seat has been paid for (the checkout's 30-minute hold ran out meanwhile) gets no place: it
   is refunded in full at once, and the guest is told why.
5. The guest's private page `/c/<token>` shows their status, the dates in their own time zone (past sessions struck through)
   and, only while the place is paid, the join and group links.

Requests are rate limited per address and email (the booking limits). A repeat with the same idempotency key returns the same
enrolment.

## Emails (notifications queue, dedupe `cohort:<enrolment id>:<kind>[:<session ms>]`)

`cohort_receipt_guest` (every date in the guest's zone, the `/c/` link), `cohort_sale_host` (host's language, seats left),
`cohort_reminder_guest` (one per session, sent a day before; none for a session less than a day away) and
`cohort_refund_guest` (says whether the host refunded or the cohort filled up). Each is rendered from the current state at
send time and skipped if it no longer fits (a reminder whose session has started or is gone, a refunded place).

## Not in this version

Webhooks for cohort places, cohort totals in the earnings report, moving dates after people have joined, refunding a single
session, translated guest pages (they're English, like the shop), and giving a free place back.
