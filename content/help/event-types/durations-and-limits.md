---
title: Lengths, notice, buffers and limits
description: Offer more than one length, and control how soon, how far ahead and how often guests can book.
order: 20
keywords: duration, length, minimum notice, booking window, buffer, gap, daily limit, weekly limit, start times, increment
related: event-types/create-event-type, availability/working-hours, availability/no-times-showing, event-types/recurring-sessions
---
These settings shape which times guests see. Use them to keep a gap between sessions, stop last-minute bookings, or cap how many sessions you take in a day.

## How it works
### Length
Pick the main **Length** on the **Details** tab, from 5 minutes to 12 hours. Under **Other lengths guests can pick** you can add more lengths, up to 4 in all, each with its own price if you like. Guests then choose **How long?** before they see times. Leave a length's price blank to charge the event's price. Buffers and limits work the same for every length.

### Scheduling rules
On the **Scheduling rules** tab:

- **Minimum notice**: how soon before the start people can still book, in minutes. 240 minutes is 4 hours.
- **Booking window**: how far ahead people can book, from 1 up to 730 days.
- **Start times every**: how often a start time is offered, from 5 to 60 minutes.
- **Free time before** and **Free time after**: time kept clear around each meeting, up to 240 minutes each.
- **Most bookings per day** and **Most bookings per week**: leave blank for no limit. A week runs Monday to Sunday.

## Set it up
1. Open **Event types** and press the event type.
2. To offer extra lengths, go to **Details**, press **Add a length** under **Other lengths guests can pick**, and enter the minutes.
3. Go to **Scheduling rules** and fill in the rules you want.
4. Press **Save changes**.

## If something goes wrong
### "Make the weekly limit at least the daily one"
The weekly limit can't be lower than the daily limit. Raise it, or leave one of them blank.

### "Set the event's price first"
A length can only have its own price when the event itself has a price. Set **Price** first.

### "A group class runs for one length"
Group classes offer a single length. Remove the other lengths, or make the event type one-on-one.

### Fewer times show than I expected
Notice, buffers and limits all remove times. Check them here, then use [Check a day](/help/availability/check-a-day) to see why a time is missing.
