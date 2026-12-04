---
title: Guests see no times on my booking page
description: Work through the common reasons your booking page shows no free times, and how to fix each one.
order: 60
keywords: no times, no slots, empty, unavailable, booking page blank, fully booked
related: availability/check-a-day, calendars/sync-light, availability/working-hours, availability/date-overrides
---
If guests say your booking page has no times, one of a few things is usually the cause. Start with [Check a day](/help/availability/check-a-day): it names the reason for every closed time.

## How it works
A time shows on your booking page only when all of these are true: it's inside the schedule's weekly hours, the day isn't overridden as unavailable, the event type is switched on, the time fits the event type's notice, booking window and limits, nothing is busy then, and your connected calendars are in sync.

## If something goes wrong
### The sync light is red or amber
If any connected calendar is disconnected or more than 15 minutes out of date, Hourhand hides every time until it syncs. Open [Calendars](/dashboard/calendars) and reconnect. See [The sync light](/help/calendars/sync-light).

### The event type is switched off
Switched-off event types can't be booked at all. Switch it on in the event type's settings.

### The weekly hours are empty for that day
Check the schedule the event type uses under [Availability](/dashboard/availability). A day with no ranges is closed. If you keep [several schedules](/help/availability/named-schedules), make sure you edited the right one.

### The day is blocked
A date override, a blocked stretch or a ticked holiday makes the day unavailable. Remove it under **Date overrides**.

### The notice or booking window rules them out
A long minimum notice hides times that are too soon, and a short booking window hides times far ahead. Change these in the event type's settings.

### Your calendar is busy
Events in calendars marked **Checked for conflicts** block those times. Stop checking a calendar on the [Calendars](/dashboard/calendars) page if it shouldn't count.

### The daily or weekly limit is reached
The event type's limit per day or per week is full. Raise it in the event type's settings if you want more bookings.
