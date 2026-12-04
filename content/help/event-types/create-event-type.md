---
title: Create an event type
description: Make a booking link for one kind of session, with its name, length, price and where you meet.
order: 10
keywords: event type, booking link, new, session, service, link, slug, switch on, delete
related: event-types/durations-and-limits, event-types/locations-and-video, event-types/booking-questions, getting-started/your-booking-link
---
An event type is one kind of session you offer, like a 30-minute intro call or a 60-minute tutoring class. Each event type has its own booking link that guests use to pick a time with you.

## How it works
Every event type has three tabs: **Details**, **Scheduling rules** and **Booking form**.

- **Details** holds the name, the link, the length, the price, where you meet and a description.
- **Scheduling rules** holds notice, buffers, daily and weekly limits, repeats and group size.
- **Booking form** holds the extra questions guests answer.

Guests book at your booking page address followed by the event type's **Link**. If you leave **Link** blank, Hourhand makes one from the name. A link uses lowercase letters, numbers and hyphens, up to 60 characters.

Times come from your availability. Each event type is booked against an availability schedule, shown under **Availability schedule** when you open it.

## Set it up
1. Open **Event types** in the dashboard menu.
2. Press **New event type**.
3. On **Details**, fill in **Name**, then pick a **Length**. Choose **Custom** for any length from 5 minutes to 12 hours.
4. Leave **Price** empty for a free session, or enter an amount to charge.
5. Pick **Where you meet**.
6. Press **Create event type**.
7. Back on the list, make sure the switch next to it says **On**.

> Charging guests needs the Solo or Duo plan and a connected Razorpay or Stripe account. See [Take payments](/help/payments/take-payments).

## Change or remove it
- Open the event type, change what you need and press **Save changes**.
- To stop new bookings for a while, turn its switch to **Off**. The link then tells guests it can't be booked.
- To delete it, open it and press **Delete event type**, then **Yes, delete it**. The link stops working and this can't be undone.

## If something goes wrong
### "That link is already used by another event type"
Each event type needs its own link. Change **Link** to something else and save again.

### "That link is used by your booking page itself"
A few words are kept for your booking page. Pick another link.

### I can't delete an event type
An event type with upcoming bookings can't be deleted. Cancel or move those bookings first, or turn the link off. An event type that already has past bookings stays in your history, so turn it off instead of deleting it.

### "Some fields need a fix"
Hourhand marks each field that needs a change, sometimes on another tab. A tab with a problem shows **(check)** next to its name.

### Guests see no times
See [No times showing](/help/availability/no-times-showing).
