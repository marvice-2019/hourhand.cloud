---
title: The sync light
description: What the coloured sync light at the top of your dashboard means and what to do when it changes.
order: 50
keywords: sync light, in sync, disconnected, sync slow, retrying, bookings paused
related: calendars/calendar-troubleshooting, calendars/connect-google, availability/no-times-showing
---
The sync light at the top of the dashboard tells you, at a glance, whether Hourhand can see your calendars. It always shows words as well as a colour.

## How it works
The light shows the worst state across all your connected calendars.

- **In sync · checked 3 min ago** (the number changes) (green): every calendar synced recently. Hourhand syncs every 5 minutes.
- **Sync slow · retrying** (amber): a sync failed or is late, and Hourhand is trying again. Your booking page still works for now.
- **Disconnected. Bookings paused** (red): a calendar account stopped letting Hourhand in. A **Reconnect** link sits next to the light.
- **No calendar connected** (amber): you haven't connected a calendar yet. Bookings still work, but Hourhand only knows your working hours and the bookings it made. A **Connect** link sits next to it.

## Why bookings pause
If any connected calendar is disconnected, or hasn't synced for more than 15 minutes, Hourhand hides all your times from guests until it syncs again. This stops guests booking over something new in your calendar that Hourhand can't see yet.

Hourhand emails you once when a calendar has been failing for a while.

> The [Calendars](/dashboard/calendars) page shows the same health for each account, with its last error.

## If something goes wrong
### The light is red
Open [Calendars](/dashboard/calendars) and press the reconnect button for that account, for example **Reconnect Google Calendar**. Guests can book again once the first sync finishes.

### The light stays amber for a long time
Open [Calendars](/dashboard/calendars) and read the **Last error** under the account. If it says **Not syncing. Bookings paused, retrying**, follow [Fix calendar sync problems](/help/calendars/calendar-troubleshooting).
