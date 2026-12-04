---
title: Connect Zoom
description: Link your Zoom account so each booking gets its own Zoom meeting link.
order: 40
keywords: zoom, video, meeting link, connect, disconnect, reconnect, marketplace
related: event-types/locations-and-video, integrations/request-an-integration, event-types/create-event-type
---
Connect Zoom once, then set an event type's location to Zoom. Every booking of it gets a new meeting in your own Zoom account.

## How it works
When someone books an event type set to Zoom, Hourhand creates a Zoom meeting on your account for that time. The link goes in the confirmation, the calendar invite and the booking page. When the booking is moved, the meeting moves with it. When it is cancelled, the meeting is deleted.

## Set it up
1. Open [Integrations](/dashboard/integrations) in the dashboard menu.
2. Under **Zoom · a meeting link for every booking**, press **Connect Zoom**.
3. Sign in to Zoom if asked, check what Hourhand may do, and press **Allow**.
4. You come back to **Integrations**, where Zoom shows as **Connected** with your Zoom email.
5. Open an event type, set **Where you meet** to **Zoom**, and press **Save changes**.

## Change or remove it
- In Hourhand, open **Integrations** and press **Disconnect** under Zoom. Bookings you already have keep their links.
- Or in Zoom, sign in to the Zoom App Marketplace, open **Manage**, then **Added Apps**, find Hourhand and press **Remove**.

## If something goes wrong
### "Bookings won't get a Zoom link until you connect Zoom"
The event type is set to Zoom but no Zoom account is connected. Press **connect Zoom** in that note and follow the steps above.

### "Zoom stopped letting Hourhand create meetings"
Zoom no longer accepts Hourhand's access, for example after the app was removed in Zoom. Press **Reconnect Zoom** on **Integrations**. Bookings you already have keep their links.

### "Zoom didn't grant the permission to create meetings"
Connect again, and allow every permission Zoom asks for.

### "That took too long" or "didn't match this browser"
Start again from **Integrations** and finish the Zoom sign-in in the same browser.

### "Zoom isn't set up on this server"
Zoom isn't available on your account yet. Use Google Meet or Hourhand video for now. See [Where you meet](/help/event-types/locations-and-video).
