---
title: See where your bookings come from
description: Read your booking funnel and see which channels, like Instagram, WhatsApp or Google, bring you visitors and bookings.
order: 80
keywords: analytics, stats, funnel, conversion, utm, channel, source, campaign, instagram, whatsapp, csv, views
related: grow/share-kit, grow/profile-page, bookings/find-and-export, getting-started/plans
---
**Analytics** shows how many people look at your booking page, how many go on to book, and which channels bring them. Use it to see whether Instagram, WhatsApp, Google or your own website is working for you.

## How it works
Hourhand counts visits on its own pages. There are no cookies and no trackers. Visitors whose browser asks sites not to track them (Do Not Track or Global Privacy Control) aren't counted at all, and neither are bots.

**Funnel** shows four steps:

- **Booking-page views**: one per visitor, page and day.
- **Picked a time**: tapped a time on the page.
- **Started booking**: sent the booking form.
- **Completed bookings**: booked, and paid where there's a price.

Each step shows what share of the step before it got through, and the page tells you what share of views became a booking. It also shows how many views your profile page had.

**Where bookings come from** breaks the same numbers down by **Channel**, **Source** and **Campaign**. Hourhand works out the channel in this order:

1. A tag on the link, such as `?utm_source=whatsapp`. The links on the **Instagram & Google** page and on posters already carry one.
2. The site the visitor came from, such as Instagram, Google or LinkedIn.
3. Your own website, when your page is embedded there. This shows as **Your website (embed)**.
4. Otherwise **Direct or unknown**.

**By event type** shows the numbers for each of your event types.

Days run midnight to midnight UTC, so a day may not line up exactly with your own time zone.

## What your plan shows
- On the Free plan, you see the last 7 days.
- On Solo and Duo, you can pick **Last 7 days**, **Last 30 days** or **Last 90 days**, and press **Download as CSV** to get the numbers as a spreadsheet.

## Read your numbers
1. Open [Analytics](/dashboard/analytics) in the dashboard menu.
2. Pick a period at the top.
3. To look at one service, pick it under **Event type**, or leave **All event types**.

## Tell your channels apart
Add a tag to each link you share, so you can see which one brings bookings. For example:

- `hourhand.cloud/yourname?utm_source=whatsapp` in your WhatsApp status
- `hourhand.cloud/yourname?utm_source=youtube` in a video description
- `hourhand.cloud/yourname?utm_source=newsletter&utm_campaign=june` in an email

You can also use `utm_medium` and `utm_campaign` to split things further. The [share kit](/help/grow/share-kit) links are tagged for you.

## If something goes wrong
### "No visits in this period yet"
Nobody has opened your booking page in this period, or the visitors' browsers asked not to be tracked. Share your link and check again later.

### Analytics shows a different number of bookings from my Bookings page
Analytics counts bookings made through your booking page, and only from visitors who didn't opt out of tracking. A booking stays counted if it is cancelled later. A payment that was never completed doesn't count.

### Most visits show as Direct or unknown
Many apps open links without saying where they came from. Add a `utm_source` tag to each link you share so Hourhand can tell them apart.

### The longer periods say upgrade
30 and 90 days, and the CSV download, come with Solo and Duo. See [Plans](/help/getting-started/plans).
