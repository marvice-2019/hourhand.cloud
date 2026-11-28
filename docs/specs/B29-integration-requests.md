# B29: Custom integration requests

A host asks Hourhand's team to connect something Hourhand doesn't connect out of the box (a CRM, accounting software,
an AI tool, a WhatsApp provider, any API). It is a paid service, quoted after the team reviews the request.

## What the host sees

- Dashboard > Integrations, card "Need a custom integration?" (`#custom`): what to connect, what should happen, best
  email (prefilled with their account email) and an optional phone. The card says plainly that it is paid, quoted after
  review, and that nothing is charged automatically. No price is shown.
- Below the form, their own requests with status and the team's note. Any plan can send one.
- At most `MAX_OPEN` (5) requests waiting (`new`) at once; the count and the insert are one statement.

## What the team sees

- `/admin/requests`, super admins only (`manage_requests`): every request, newest first, filter by status, with the
  host, the text, contact, a status select (new, quoted, accepted, declined, done) and a note to the host.
- Every change is written to the admin audit log.

## Email

Both go through the notifications outbox and are rendered when sent.

- `integration_request_admin`: a new request, to each super admin (SUPER_ADMIN_EMAILS plus super admins granted in the
  app). English. User text is escaped by the mail renderer.
- `integration_request_host`: a status change, to the host, in their dashboard language, with the team's note. A note
  without a status change sends nothing. Skipped if the request has moved on before it sends.

## Data

`integration_requests` (migration 0085). Code: `src/lib/integration-requests/`, card
`src/app/dashboard/integrations/IntegrationRequestCard.tsx`, admin `src/app/admin/requests/`.
