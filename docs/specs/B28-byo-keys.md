# B28: Bring your own keys

Hosts on a paid plan connect their own AI account for session prep, and send webhooks to any API that needs an auth
header. Everything else that needs a custom connection goes through B29 (custom integration requests, paid and quoted).

## Your own AI key (session prep)

- Dashboard > Integrations, "Your own AI key" (`#ai-key`): pick Claude (Anthropic) or ChatGPT (OpenAI), paste the key,
  "Check and save". The key is checked against the provider's model list first; a refused or unreachable key is not
  saved.
- OpenAI: the host picks the model from the models their key can use (no model name is hard-coded). Until they pick
  one, briefs for their sessions are skipped with "no OpenAI model chosen".
- Claude: briefs use `PREP_MODEL`, as with Hourhand's own key.
- With a key saved, every brief for that host goes through it, billed to their account. It never falls back to
  Hourhand's key. The same facts go as before (first name, booking answers, counts) and `MONTHLY_CAP` still applies.
- A key the provider refuses (401/403) or an account out of credit is recorded and shown on the card; the next working
  brief clears it. A rate limit, an outage or a network failure leaves no row, so the booking is tried on a later tick.
- The job runner makes briefs when this server has Hourhand's key (for hosts without their own) or TOKEN_ENCRYPTION_KEY
  (for hosts with their own), or both.

## Custom webhook headers

- Each webhook can carry up to 3 custom headers (for example `Authorization`), sent with every delivery and the test
  ping. Names: letters, digits and hyphens, up to 64. Values: up to 1,000 characters, no line breaks. Our own headers
  (`Hourhand-Signature`, `Hourhand-Event`, `Hourhand-Delivery`, `Content-Type`, `Content-Length`, `User-Agent`, `Host`
  and connection headers) can't be replaced, at save and again at send.
- Values are never shown again, so saving replaces the whole set; only the names are listed.

## Keeping keys safe

- AI keys and header values are sealed with TOKEN_ENCRYPTION_KEY (AES-256-GCM, aad naming the host or endpoint). Only
  the AI key's last 4 characters are stored in the clear, to recognise it.
- Never returned by a page or API route, never logged (the job runner logs only an error's message, which never holds
  a key), and not shown on any Super admin page.
- Paid plans only, checked in the server actions and the library, not only by the page.

## Data

`host_ai_keys`, `webhook_endpoints.headers_sealed` and `header_names` (migration 0086). Code:
`src/lib/session-prep/host-key.ts`, `prep.ts` (`writeBriefOpenAI`, `prepareDueBriefs`), `src/lib/webhooks/webhooks.ts`
(`checkHeaders`, `setEndpointHeaders`), cards `AiKeyCard.tsx` and `WebhooksCard.tsx`.
