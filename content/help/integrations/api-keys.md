---
title: Read your data with API keys
description: Make an API key so a CRM, spreadsheet or automation tool can read your bookings, event types, questions and orders.
order: 20
keywords: api, api key, bearer, crm, spreadsheet, n8n, zapier, read only
related: integrations/webhooks, integrations/ai-assistant-connector, bookings/find-and-export
---
An API key lets another tool read your Hourhand account. Use it when a tool needs to fetch your bookings rather than wait for a [webhook](/help/integrations/webhooks).

## How it works
- A key can read your whole account: your account details, event types, bookings, questions and product orders.
- Keys can only read. They can't book, change or cancel anything.
- Send the key as an `Authorization: Bearer` header. Your bookings are at the address shown on the Integrations page, ending in `/api/v1/bookings`.
- You can have up to 5 keys. Give each tool its own, so you can remove one without breaking the others.
- Each key shows when it was made and when it was last used.

## Set it up
1. Open [Integrations](/dashboard/integrations).
2. Under **API keys**, type a **Name for a new key**, like `n8n` or `CRM sync`.
3. Press **Make key**.
4. Press **Copy key** and paste it into your tool straight away. It won't be shown again.

## Change or remove it
Press **Remove** next to a key. Anything using it stops working at once.

## If something goes wrong
### I lost a key
Keys are shown only once. Remove the old one and make a new key.

### "You can have up to 5 keys"
Remove a key you no longer use, then make another.

### "API keys aren't switched on for this server yet"
API keys aren't available on this Hourhand server yet, so they may not be available on every account.
