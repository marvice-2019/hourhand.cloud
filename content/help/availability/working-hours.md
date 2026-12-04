---
title: Set your working hours
description: Set the weekly hours guests can book you, with more than one range a day if you need breaks.
order: 10
keywords: weekly hours, working hours, breaks, time zone, 24-hour, copy monday
related: availability/date-overrides, availability/named-schedules, availability/check-a-day
---
Your weekly hours are the times guests can book you in a normal week. Hourhand only offers times inside these hours, minus anything already busy.

## How it works
- Each day can have one or more time ranges, for example 09:00 to 13:00 and 15:00 to 19:00 for a lunch break.
- A day with no ranges is closed.
- Hours are in the time zone of the schedule, shown at the top as "All times on this schedule are in ...". Guests see times in their own time zone.
- Each event type books against one schedule. Your first schedule is your default.

## Set it up
1. Open [Availability](/dashboard/availability) in the dashboard menu.
2. Under **Weekly hours**, set **From** and **To** for each day you work. Use 24-hour time, like `09:00` or `17:30`. Use `24:00` for midnight.
3. Press **Add a range** to add a second slot on the same day.
4. Press **Copy Monday to weekdays** if every weekday is the same.
5. Press **Save hours**.

To change the time zone, edit **Time zone** and press **Save name and zone**.

## If something goes wrong
### "This range overlaps another one on the same day"
Two ranges on one day cover the same time. Change one so they don't overlap.

### "End time must be after the start time"
The **To** time is earlier than the **From** time. For hours that end at midnight, use `24:00`.

### Times look shifted for guests
Check the schedule's **Time zone**. Guests always see times converted to their own zone.
