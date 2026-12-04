---
title: Fix calendar sync problems
description: What to do when a calendar is disconnected, not syncing, or busy times are not blocking bookings.
order: 60
keywords: not syncing, disconnected, reconnect, busy not blocked, double booked, first sync
related: calendars/sync-light, calendars/choose-calendars, availability/check-a-day
---
Most calendar problems come down to one of a few states on the Calendars page. Here is what each means and how to fix it.

## How it works
Hourhand syncs each connected account every 5 minutes. Google also sends instant updates when your events change. If a sync fails, Hourhand retries. If Google, Microsoft or Apple says access was removed, the account is marked disconnected. While any calendar is disconnected or more than 15 minutes out of date, guests see no times.

## If something goes wrong
### "Disconnected. Bookings paused until you reconnect"
The calendar account stopped letting Hourhand in. This often follows a password change, removing Hourhand's access in your Google or Microsoft account, or deleting an iCloud app-specific password. Open [Calendars](/dashboard/calendars) and press the reconnect button for that account. For iCloud, make a new app-specific password and connect again.

### "First sync in progress"
You just connected. Wait a few minutes and refresh the page.

### "Not syncing. Bookings paused, retrying"
The last good sync was more than 15 minutes ago. Read the **Last error** line under the account. If it doesn't clear within the hour, press **Disconnect** and connect the account again.

### "Sync slow, retrying"
A recent sync failed but your booking page still works. Hourhand is retrying on its own. No action needed unless it turns into "Not syncing".

### A busy event isn't blocking my booking page
- Check the event's calendar shows **Checked for conflicts** on the Calendars page.
- Check the event is marked busy, not free, in your calendar app.
- Use [Check a day](/help/availability/check-a-day) to see exactly why a time is open.

### Bookings aren't showing in my calendar
Check one calendar shows **New bookings go here**. If none does, press **Add bookings here** on the calendar you want.

### I don't want a calendar connected any more
Press **Disconnect** next to the account. Its busy times stop counting straight away.
