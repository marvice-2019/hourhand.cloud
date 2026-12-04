---
title: Import event types from Calendly or Cal.com
description: Bring your existing booking links into Hourhand in one go, then check and switch them on.
order: 90
keywords: import, calendly, cal.com, migrate, move, switch, access token, templates
related: event-types/create-event-type, event-types/booking-questions, clients/intake-forms, availability/working-hours
---
If you already use Calendly or Cal.com, you can import your event types instead of creating them by hand. Names, lengths, descriptions, buffers and booking questions come across.

## How it works
Hourhand reads your event types once, using an access token (Calendly) or key (Cal.com) that you make in the other service. Hourhand doesn't keep it, and you can delete it there afterwards. You see a list first and tick which ones to bring over.

Imported event types arrive switched off, so you can check each one before guests see it. Some things don't come over:

- Availability hours: event types use your Hourhand availability.
- Calendar and video connections: connect them in Hourhand.
- Minimum notice from Calendly, which it doesn't share. Hourhand's default of 4 hours applies.
- Team events, such as round robin. Hourhand books one host per link for now.
- Extra lengths: only the default length comes over.
- Group invitee limits: set **Guests per session** yourself.

Google Calendar appointment schedules and Zoho Bookings can't be imported. Create those event types by hand.

## Set it up
1. Open **Event types** and press **Import from Calendly / Cal.com**.
2. Under **Import from**, pick Calendly or Cal.com.
3. For Calendly, paste a **Calendly personal access token**. In Calendly, go to Integrations, then API and webhooks, then Personal access tokens, and make one with read access to event types.
4. For Cal.com, paste a **Cal.com API key** (it starts with `cal_`) and your **Cal.com username**. In Cal.com, go to Settings, then Developer, then API keys.
5. Press **Fetch my event types**.
6. Tick the ones you want and press the import button.
7. Press **Go to event types**, open each imported one, check it, then switch it on.

> The import result lists what changed on the way in for each event type, like a length that was adjusted or a location you still need to pick.

## Reuse booking questions
To use the same set of questions on several event types, save them as an intake template. See [Intake forms](/help/clients/intake-forms).

## If something goes wrong
### Calendly or Cal.com didn't accept what you pasted
Make a new one and paste the whole thing. A Cal.com key starts with `cal_`.

### "Cal.com couldn't find that username"
Use the name at the end of your Cal.com link, as in `cal.com/yourname`.

### "This preview has expired"
Press **Fetch my event types** again.

### The location has no match in Hourhand
Open the event type, pick a location under **Where you meet**, then switch it on.

### "That's a lot of tries in a short time"
Wait ten minutes, then try again.
