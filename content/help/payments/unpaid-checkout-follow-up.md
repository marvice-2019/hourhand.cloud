---
title: Follow up when a payment doesn't finish
description: Send one email to guests who started paying for a booking but didn't finish, so they can book again.
order: 50
keywords: abandoned checkout, payment failed, unpaid, follow up, nudge, reminder, upi timeout, card declined
related: payments/take-payments, payments/payment-troubleshooting, bookings/reminders-and-emails
---
Sometimes a guest starts paying for a booking and the payment doesn't finish: the UPI app times out, the card is declined, or they close the tab. The time goes back on your page, and the guest often never comes back. This setting sends them one friendly email with a link to book again.

## How it works
- About 35 minutes after the payment didn't finish, Hourhand emails the guest once, in the language they booked in, with a link back to that event's booking page.
- A guest gets this email at most once a week from you.
- It isn't sent if the guest has already booked with you again, or if their payment landed late (that payment is refunded and its own email says so).
- It's only sent while the event type can still be booked.
- It's off until you turn it on.

## Turn it on
1. Open [Settings](/dashboard/settings).
2. Find **Payments that didn't finish**.
3. Press **Turn on follow-up emails**.

The card then says it's on. To stop, press **Turn off follow-up emails**.

## If something goes wrong
### A guest didn't get the email
Check that the setting is on. The email also isn't sent if the guest already got one from you in the past week, booked again, or their payment landed late, or if the event type can't be booked any more.

### A guest says their money left their account but there's no booking
The payment landed after the time was released. It is refunded automatically, and the guest can book again.
