---
title: Download or delete your data
description: Download your bookings, invoices and client records, and close your Hourhand account for good.
order: 50
keywords: delete account, close account, export, download, csv, data, privacy, gdpr, dpdp, remove
related: account/settings, account/change-or-cancel-plan, bookings/find-and-export, clients/client-list-and-notes
---
You can download the records you keep in Hourhand, and you can close your account from Settings. Closing stops your booking links straight away, stops your paid plan and your clients' memberships renewing, and deletes your data 30 days later.

## What you can download
There isn't one download of your whole account. These are the downloads Hourhand has:
- **Bookings**: on [Bookings](/dashboard/bookings), search or filter, then press **Download these as CSV**. It holds every matching booking, without booking answers or private notes. Downloads are on Solo and Duo.
- **Invoices**: on [Invoices](/dashboard/invoices), pick a month and press **Download CSV**.
- **One client's records**: open the client from [Clients](/dashboard/clients). Under **Export everything about** their name, choose **Readable copy** or **JSON file**. It covers their bookings, answers, payments, packages, invoices, consent log and requests. Tick the box to include your private notes, or leave it off if you're sending it to the client.
- **Analytics**: on Solo and Duo, Analytics has **Download as CSV**.

For a client who asks for their own data, see [Client requests](/help/clients/client-requests).

## Delete your account
If you're on a paid plan or pay for an add-on such as a custom domain, deleting your account cancels their renewal for you, so you aren't charged again. Nothing is refunded for the period you already paid for. See [Change or cancel your plan](/help/account/change-or-cancel-plan).

If you sell memberships, deleting your account also stops every client's membership renewing, so no client is charged again. Each client gets an email saying you closed your account. Nothing they already paid is refunded automatically. Razorpay must be connected under [Integrations](/dashboard/integrations) to do this: if it isn't, reconnect it or cancel the memberships in your Razorpay Dashboard first. Cancel them immediately, not at the end of the billing cycle. See [Memberships](/help/payments/memberships).

1. Open [Settings](/dashboard/settings).
2. Under **Delete your account**, type your email exactly as shown. If you signed up with your phone, type your phone number instead.
3. Press **Delete my account**.

## What happens when you delete
- You're signed out on every device, and you can't sign back in to this account.
- Your booking links stop working and your event types are switched off.
- Your paid plan and any add-ons stop renewing. You aren't charged again, and nothing is refunded for the period you already paid for.
- Your clients' memberships stop renewing and each client gets an email saying you closed your account. They aren't charged again, and nothing is refunded automatically. Their sessions can't be booked any more, because your event types are switched off.
- Upcoming bookings are cancelled and guests get the usual cancellation email. Guests who paid online are refunded from your payment account.
- Bookings still waiting on a guest's payment, or waiting for your approval, are released.
- Your data is kept for 30 days, then deleted for good. If a guest is still owed a refund, deletion waits until it's settled.
- Events Hourhand already put in your own calendar aren't touched. Delete those yourself if you want them gone.

## If something goes wrong
### "Type your email exactly as shown to confirm"
What you typed doesn't match the email shown. Copy it from the label above the box.

### "Type your phone number as shown to confirm"
Type the number shown above the box, like `98765 43210`.

### "We couldn't cancel your plan's renewal, so your account is still open"
Hourhand couldn't reach your payment provider to stop the plan or an add-on renewing, so it didn't close your account. Try again in a minute. If it keeps happening, cancel the plan on the [Plan](/dashboard/plan) page and any add-on on its own page first, then delete your account.

### "We couldn't stop your clients' memberships from renewing, so your account is still open"
Razorpay didn't accept the change for at least one member, so Hourhand didn't close your account. Memberships that did stop stay stopped. Try again in a few minutes. If it keeps happening, check that Razorpay is still connected under [Integrations](/dashboard/integrations).

### "Your clients still have memberships that renew through Razorpay"
Razorpay isn't connected to Hourhand, so Hourhand can't stop those memberships, and it didn't close your account. Reconnect Razorpay under [Integrations](/dashboard/integrations) and delete again, or cancel each membership in your Razorpay Dashboard first. Cancel each one immediately, not at the end of its billing cycle.

### I deleted my account by mistake
Write to support@hourhand.cloud as soon as you can, from the email on the account. Your data is kept for 30 days after you delete.

### I see "Your account is closed and you've been signed out everywhere"
Your account was closed. It can't be signed in to again. See [Sign-in and account problems](/help/account/sign-in-problems).
