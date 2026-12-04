---
title: Send bookings to other tools with webhooks
description: Send new, cancelled and moved bookings, questions and product sales to n8n, Zapier, Make or your own tool.
order: 10
keywords: webhook, n8n, zapier, make, automation, signature, json, headers
related: integrations/api-keys, integrations/request-an-integration, bookings/manage-bookings
---
A webhook sends a message from Hourhand to another tool every time something happens, such as a new booking. Use it to add bookings to a spreadsheet, a CRM or an automation in n8n, Zapier or Make.

## How it works
- Hourhand sends a signed JSON request to your https address for each event you pick.
- You can send **New bookings**, **Cancellations**, **Moved bookings**, **New questions**, **Answered questions** and **Product sales**.
- Each request carries an `Hourhand-Signature` header in the form `t=<unix seconds>,v1=<signature>`. The signature is an HMAC-SHA256 of the timestamp, a dot and the request body, made with your signing key. Your tool can check it to make sure the request really came from Hourhand.
- If a delivery fails, Hourhand retries for a day.
- You can have up to 5 webhooks.
- On Solo and Duo you can add up to 3 custom headers, for example an Authorization header the receiving tool needs.

## Set it up
1. Open [Integrations](/dashboard/integrations) in the dashboard menu.
2. Under **Webhooks**, paste **Your webhook URL (https)**.
3. Under **Send these**, tick the events you want.
4. Press **Add webhook**.
5. Press **Send a test** and check your tool receives it.
6. Press **Show signing key** if your tool checks signatures, and keep the key private.

To add headers, open **Custom headers**, fill in each **Header name** and **Value**, and press **Save headers**. Values are encrypted and never shown again, so saving replaces all headers: enter every one you want to keep.

## Change or remove it
Press **Remove** next to a webhook to stop sending to it.

## If something goes wrong
### "Last delivery failed"
Your tool didn't accept the request. The message shows the error. Check the address is right and your tool is switched on. Hourhand keeps retrying for a day.

### "That address points to a private network"
Hourhand only sends to public https addresses. Use the public address your tool gives you.

### "Use an https:// address"
Plain http addresses aren't allowed. Use the https version.

### "That header is one Hourhand sets itself"
Some headers, like the signature, are set by Hourhand and can't be replaced. Pick another name.

### "Webhooks aren't set up on this server yet"
Webhooks aren't switched on for this Hourhand server, so they may not be available on every account yet.
