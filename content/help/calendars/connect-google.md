---
title: Connect Google Calendar
description: Link your Google Calendar so guests can't book times you're busy and new bookings land in your calendar.
order: 10
keywords: google, gmail, calendar, busy, sync, connect, permissions
related: calendars/choose-calendars, calendars/sync-light, calendars/calendar-troubleshooting
---
When you connect Google Calendar, Hourhand reads your busy times so nobody books you when you're already busy, and adds each new booking to a calendar you choose.

## How it works
- Hourhand checks the calendars you tick for conflicts. Any event marked busy there hides that time from your booking page.
- Your main Google calendar is checked for conflicts straight away, and new bookings go to it, unless you already picked another calendar for bookings.
- Google tells Hourhand as soon as an event changes, and Hourhand also checks every 5 minutes, so your booking page stays close to up to date.
- When a booking is moved or cancelled, Hourhand moves or removes its event in your calendar too.
- You can connect more than one Google account, for example a personal and a work account.

> On the Free plan, Hourhand checks up to 2 calendars for conflicts. Solo and Duo check as many as you like.

## Set it up
1. Open [Calendars](/dashboard/calendars) in the dashboard menu.
2. Press **Connect Google Calendar**.
3. Sign in to Google and leave every permission on Google's screen ticked.
4. Back in Hourhand you'll see "Calendar connected. Your busy times are syncing now."
5. Check which calendars are ticked for conflicts and where bookings go. See [Choose which calendars to check](/help/calendars/choose-calendars).

To add a second Google account, press **Connect another Google account**.

## If something goes wrong
### Hourhand says it needs every permission
You unticked a permission on Google's screen. Press **Connect Google Calendar** again and leave them all ticked. Hourhand needs them to read your busy times and add bookings.

### "That took longer than 10 minutes" or "didn't match this browser"
The sign-in was started too long ago, or in another browser or tab. Start again from the Calendars page in the same browser.

### "You signed in as someone else partway through"
You switched Hourhand accounts while Google was open. Start again from the Calendars page.

### "Google Calendar isn't set up on this server yet"
Google Calendar isn't switched on for this Hourhand server, so it may not be available on every account yet. You can still use [Outlook](/help/calendars/connect-outlook) or [iCloud](/help/calendars/connect-icloud) if those are offered.

### It shows Disconnected later
Google stopped letting Hourhand in, often after a password change or after access was removed in your Google account. Press **Reconnect Google Calendar**. See [Fix calendar sync problems](/help/calendars/calendar-troubleshooting).
