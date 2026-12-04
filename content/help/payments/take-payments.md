---
title: Take payments for bookings
description: Connect Razorpay or Stripe and set a price on an event type, so guests pay when they book.
order: 10
keywords: payments, razorpay, stripe, price, paid sessions, charge, upi, card, connect, currency
related: payments/payment-modes, payments/refunds, payments/payment-troubleshooting, getting-started/plans
---
You can charge guests when they book. The money goes straight into your own Razorpay account (in India) or your own Stripe account (outside India). Hourhand never holds it.

## How it works
- Charging guests needs the Solo or Duo plan and a payment account connected under **Integrations**.
- You take payments through one provider at a time: Razorpay or Stripe, not both.
- With Razorpay, prices are in rupees. With Stripe, guests pay in your Stripe account's currency.
- When a guest picks a time on a priced event type, the time is held for them while they pay. The booking shows as **Awaiting payment** in **Bookings** until the payment is confirmed. Then it is confirmed and the usual emails go out.
- If the payment doesn't finish, the time goes back on your booking page. If money left the guest's account anyway, it is refunded automatically.
- Your provider's fee comes out of what you receive.
- On a booking's page in **Bookings**, the **Payment** line shows where things stand, for example "paid to your account" or "refunded to the guest".
- Razorpay guests get a GST invoice by email if you've added your GST details. Stripe sends guests their own receipts.

What else can take a price:

- Weekly repeats: a guest who books several weeks pays for every week up front. See [Recurring sessions](/help/event-types/recurring-sessions).
- Lengths: each extra length can have its own price. See [Durations and limits](/help/event-types/durations-and-limits).
- Group classes and event types that need your approval are free only.

## Connect Razorpay (India)
1. Open [Integrations](/dashboard/integrations) in the dashboard menu.
2. Find **Razorpay · take payments at booking**.
3. Copy your **Key ID** and **Key secret** from Razorpay Dashboard → Account & Settings → API Keys.
4. Paste them in and press **Connect**.

The card shows **Test mode** or **Live** next to your key. Test keys start with `rzp_test_` and take no real money, so switch to live keys before you share your link.

## Connect Stripe (outside India)
1. Open [Integrations](/dashboard/integrations).
2. Under **Stripe · take payments at booking (outside India)**, choose the **Country of your business**.
3. Press **Connect Stripe**. Stripe opens so you can set up your account, or finish it later.
4. When you come back, the card shows **Taking payments** once Stripe is ready. If it shows **Setup not finished** or **Stripe needs more details**, press **Continue setup in Stripe**.

## Set a price
1. Open **Event types** and press the event type.
2. On the **Details** tab, enter an amount in **Price**. Leave it empty for a free event.
3. Press **Save changes**.

> Selling several sessions at once? Use [Packages](/help/payments/packages) or [Memberships](/help/payments/memberships).

## If something goes wrong
### "Charging guests needs the Solo or Duo plan"
Prices only work on a paid plan. Choose one under [Plan](/dashboard/plan).

### "Connect Razorpay (India) or Stripe under Integrations first"
You tried to save a price before a payment account was ready. Connect one, then save the price again.

### "You take payments through one provider at a time"
Disconnect the other provider first, then connect the one you want.

### The price shows a warning about another currency
You switched providers, so the price is in the old currency. Guests can't pay it until you check the amount on the event type and press **Save changes**.

For more, see [Payment troubleshooting](/help/payments/payment-troubleshooting).
