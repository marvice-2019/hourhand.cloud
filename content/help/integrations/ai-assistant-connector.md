---
title: Ask an AI assistant about your bookings
description: Connect Claude, Cursor, n8n or another MCP tool to Hourhand so it can answer questions about your schedule.
order: 30
keywords: ai, assistant, mcp, claude, cursor, connector, chatbot
related: integrations/api-keys, integrations/your-own-ai-keys, integrations/webhooks
---
You can connect an AI assistant to your Hourhand account and ask it things like "who is booked tomorrow?". It works with any tool that takes an MCP server address and a bearer key, such as Claude Code, Cursor or n8n.

## How it works
- The assistant uses one of your [API keys](/help/integrations/api-keys) and Hourhand's MCP address, which ends in `/api/mcp`. The full address is on the Integrations page.
- It can only read. It can look up your account, event types, bookings, a single booking, questions and orders, and find your open times. It can never book or cancel.
- Because a key reads your whole account, only connect tools you trust.

## Set it up
1. Open [Integrations](/dashboard/integrations) and make a key under **API keys**. Name it after the assistant, like `Claude`.
2. Copy the key, and copy the MCP address shown under **API keys**.
3. In your AI tool, add a new MCP server with that address, and set the bearer key to your key.
4. Ask a question, like "what's on my calendar this week?".

## Change or remove it
Remove the key on the Integrations page. The assistant loses access at once.

## If something goes wrong
### The assistant says it isn't authorised
Check you pasted the whole key as a bearer key, and that you haven't removed it.

### The assistant tried to book or cancel
It can't. Make or change bookings in the Hourhand dashboard.
