---
title: Refunds
description: When guests get their money back, how to refund a booking, product, cohort place or question, and what to do if a refund is stuck.
order: 30
keywords: refund, money back, cancel, cancellation, credit note, partial refund, decline, stuck refund
related: payments/no-show-deposits, event-types/cancellation-policy, bookings/guest-changes, payments/invoices-gst
---
Hourhand refunds guests by itself in the cases below, from the account that took the payment. You never have to work out an amount.

## How it works
### Paid bookings
- When you cancel a paid booking, the guest gets the full price back.
- When the guest cancels, they get the full price back too, unless you set **No refund within** on the event type's **Scheduling rules** tab and they cancel later than that. Then they get nothing back for that booking. It's all or nothing, never part of the price. Guests see this next to **Cancel** before they confirm.
- In a weekly series paid up front, cancelling one week refunds that week's share. Cancelling the later weeks too refunds their shares as well. When a guest cancels, each week inside **No refund within** is left out and the weeks after it are still refunded.
- Guests can only cancel online until the time you set in **Online cancelling closes** on the event type's **Scheduling rules** tab. After that they can't cancel or reschedule online, so there's nothing to refund unless you cancel.
- Your **Cancellation policy** text is shown to guests, but it doesn't change the amount. Only **No refund within** does. See [Cancellation policy and cut-off](/help/event-types/cancellation-policy).
- A payment that lands after the time was released (for example, the guest paid very late) is refunded automatically.

### Deposits
A refundable no-show deposit goes back a day after the session, or when the guest cancels in time. A guest who cancels inside **No refund within** doesn't get it back. You keep it only if you mark a no-show first. See [No-show deposits](/help/payments/no-show-deposits).

### Products, cohorts and questions
- Digital products: press **Refund in full** on the order. The buyer's download stops and they're told.
- Cohorts: press **Refund in full** on the person's place. They lose the join link at once and are told.
- Questions: press **Decline and refund**. A paid question still open a day after its answer was due is closed and refunded in full by itself.

### Packages and memberships
There's no refund button for a package or a membership in Hourhand. A session cancelled in time goes back into the guest's package instead. A cancelled membership runs to the end of the month already paid.

### Invoices
If you issue GST invoices, each refund of a booking payment gets a credit note by itself. See [GST invoices](/help/payments/invoices-gst).

## Refund a paid booking
1. Open **Bookings** and press the booking.
2. Under **Change this booking**, press **Cancel booking**.
3. Check the line that says how much the guest gets back, then press **Yes, cancel**.

The guest gets an email that you cancelled, and the refund is on its way.

## If something goes wrong
### The booking says the refund hasn't been accepted yet
Razorpay or Stripe refused the refund for now, often because your balance with them is too low. Hourhand keeps trying. Check your balance with your provider.

### The guest says the money hasn't arrived
Check the **Payment** line on the booking. If it says "refunded to the guest", the refund has left your account. How long it takes to reach the guest is up to their bank and your provider.

### You want to give back only part of a payment
Hourhand doesn't make partial refunds of a single booking. It refunds the full price, one week's share of a weekly series, or nothing for a guest's cancel inside **No refund within**.
