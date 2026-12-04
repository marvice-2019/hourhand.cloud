---
title: Payment troubleshooting
description: Fix the common payment problems, from guests who can't pay to Razorpay keys that won't connect and stuck refunds.
order: 110
keywords: payment problem, can't pay, not taking payments, razorpay keys, stripe setup, awaiting payment, refund stuck, test mode, disconnect
related: payments/take-payments, payments/refunds, payments/unpaid-checkout-follow-up, payments/memberships
---
Most payment problems come from the plan, the payment account, or a price set in the wrong currency. Start with the message you or your guest sees.

## If something goes wrong
### Guests see "isn't taking payments online right now"
Your booking page can't take this payment. Check, in order:

1. Your plan is Solo or Duo. Charging guests needs a paid plan.
2. A payment account is connected under [Integrations](/dashboard/integrations).
3. On Stripe, the card says **Taking payments**, not **Setup not finished**, **Stripe needs more details** or **Hourhand was removed in Stripe**.
4. The price is in your current currency. If you switched providers, open the event type, check the price and press **Save changes**.

### "That doesn't look like a Razorpay key pair"
Key IDs start with `rzp_test_` or `rzp_live_`. Copy both the Key ID and the Key secret again from Razorpay Dashboard → Account & Settings → API Keys.

### "Razorpay didn't accept those keys"
The pair doesn't match, or the keys were regenerated. Copy them again from Razorpay.

### Guests' real payments don't work
If the Razorpay card shows **Test mode**, you connected test keys, which take no real money. Disconnect and connect your live keys.

### "Stripe needs more details" or "Setup not finished"
Press **Continue setup in Stripe** and finish what Stripe asks for. Nothing is charged until it's done.

### "Hourhand was removed in Stripe"
The connection was removed from your Stripe account. Disconnect, then press **Connect Stripe** again.

### You can't disconnect Razorpay
"A guest's payment is still being confirmed or refunded through this account." Wait a few minutes until it settles, then try again.

### "You take payments through one provider at a time"
Disconnect the other provider first.

### A booking stays on "Awaiting payment"
The guest is still paying, or closed the payment window. Hourhand checks unfinished payments with your provider by itself. If the payment went through, the booking is confirmed. If not, the time goes back on your page when the hold runs out. You can email those guests automatically with [Follow up when a payment doesn't finish](/help/payments/unpaid-checkout-follow-up).

### A guest paid but the booking was cancelled
The payment landed after the time was released. It's refunded to the guest automatically, and they can book again.

### A refund hasn't been accepted yet
Your provider refused it for now, often because your balance is too low. Hourhand keeps retrying. Check your balance with Razorpay or Stripe.

### Membership sessions aren't added after a payment
Razorpay's renewal notices aren't reaching Hourhand. See [Memberships](/help/payments/memberships), step 1.

### Your money hasn't reached your bank
When guests pay your own account, payouts to your bank are handled by Razorpay or Stripe, so check your settlements in their dashboard. If Hourhand collects payments for you, see [Who collects your payments](/help/payments/payment-modes).
