---
title: Memberships
description: Sell a monthly plan of sessions, charged automatically each month and paid into your own Razorpay account.
order: 70
keywords: membership, subscription, monthly plan, recurring payment, autopay, upi autopay, sessions a month, carry over, rollover, webhook
related: payments/packages, payments/offers, payments/invoices-gst, payments/payment-troubleshooting
---
A membership is a monthly plan, like 4 sessions a month. Your client's card or UPI Autopay is charged each month, the money goes into your own Razorpay account, and each paid month adds sessions they book from a private link.

## How it works
- Memberships come with Solo and Duo, and use Razorpay. They aren't available with Stripe.
- A plan has 1 to 60 sessions a month, and its sessions can be booked as one or more of your event types (up to 10).
- Sessions are added only when Razorpay tells Hourhand a month's payment went through. That's why you connect Razorpay's renewal notices first.
- A booking made from the member's link uses one session. A cancelled booking gives it back.
- You choose what happens to unused sessions at renewal: **Don't carry over**, **Carry over, up to a limit**, or **Carry over, no limit**.
- Clients can cancel any time from their link. A cancelled membership runs to the end of the month already paid, and its sessions can be booked until then.
- With GST details added, each paid month gets a tax invoice.
- An offer can take money off a membership's first month. See [Offers](/help/payments/offers).
- If you move to the Free plan, existing members keep renewing, but you can't sell new memberships.
- If you delete your Hourhand account, every membership stops renewing, so clients aren't charged again, and each client gets an email saying you closed your account. Nothing is refunded automatically, and their sessions can't be booked any more. Razorpay must be connected to delete while memberships still renew. See [Download or delete your data](/help/account/download-or-delete-data).

> Above ₹15,000 a month, RBI rules make your client approve every renewal with an OTP or UPI PIN, so payments fail more often. Consider splitting a large plan.

## Step 1: connect Razorpay's renewal notices
1. Connect Razorpay under [Integrations](/dashboard/integrations) if you haven't.
2. Open [Memberships](/dashboard/memberships) in the dashboard menu.
3. Under **1. Connect Razorpay's renewal notices**, you'll see a **Webhook URL**, a **Secret** and the **Active events** to tick.
4. In your Razorpay Dashboard, make sure Subscriptions is enabled. Then go to Accounts & Settings → Webhooks → Add New Webhook.
5. Paste the **Webhook URL** and **Secret**, tick each event listed under **Active events**, and save.

Once Razorpay has sent a notice, the step says **Working** with the date it was last heard from.

## Step 2: create a membership
1. Under **2. New membership**, fill in **Name**, **Sessions a month** and **Price a month (₹)**.
2. Tick the event types under **Sessions for**.
3. Pick what happens under **Unused sessions at renewal**. For a limit, fill in **Keep at most (sessions)**.
4. Press **Create membership**.
5. Press **Copy link** and share it with your clients.

## Follow your members
Under **Members** you see each member's plan, **Status**, **Sessions left**, **Paid months**, the date it **Renews / ends**, and any **Failed payments**.

Statuses you may see: **Starting**, **Active**, **Payment failing**, **On hold**, **Paused**, **Cancelling**, **Ended** and **Not paid**.

**Take off sale** stops new people joining. Existing members carry on.

## If something goes wrong
### "Razorpay didn't create the plan"
Check that Subscriptions is enabled on your Razorpay account, then try again.

### A member paid but has no new sessions
Sessions only arrive when Razorpay's notice reaches Hourhand. Check that step 1 says **Working**. If it doesn't, check the webhook URL, secret and events in Razorpay.

### A member shows "Payment failing" or "On hold"
Razorpay couldn't charge their card or UPI. Ask the member to check their payment method with their bank or UPI app.

### "Memberships come with Solo and Duo"
Upgrade under [Plan](/dashboard/plan) to sell them.
