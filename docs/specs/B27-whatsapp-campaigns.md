# B27: WhatsApp campaigns

Hosts on every plan send offers and updates to clients who agreed to hear from them on WhatsApp.

## What is in, and what is not

- **Official only.** Campaigns go through Meta's WhatsApp Cloud API from the host's own WhatsApp Business number,
  on the host's own Meta account and bill. Hourhand never sends marketing from its own number (that one carries booking
  reminders for every host, and one host's spam reports would hurt all of them).
- **No QR-scan sending.** Linking a personal or Business app by QR and sending from it breaks WhatsApp's terms; numbers
  get banned and Meta has sued sellers of such tools. Not built, by the owner's decision on 2026-11-29.
- **Free option:** "Send for free from your phone" lists the host's opted-in people with a wa.me link each. The host's
  own WhatsApp opens with the message typed, and the host presses send. No Meta charge, no automation.

## Consent and opt-out

- People join the list only when the host adds them and ticks that everyone agreed to WhatsApp messages and that they
  can show how (`wa_marketing_contacts.consent`).
- An opt-out is final: STOP replies and Meta's "Stop promotions" button (through the host's webhook) and the person's own
  `/w/<token>` link all set `opted_out_at`; an import never clears it; a queued message to someone who opted out since
  is skipped.
- `{unsubscribe}` in a template value or a free message becomes the person's own link.

## Limits

- `DAILY_CAP` 250 messages per host per rolling 24 hours (Meta's starting limit for a new number); `PER_RUN` 20 per job
  run, so a campaign trickles out. A 5xx or rate limit is tried again in 5 minutes, up to 3 attempts; other refusals fail.
- Only approved MARKETING templates whose variables are all in the body are offered.

## Data

`wa_marketing_accounts` (token and app secret sealed with TOKEN_ENCRYPTION_KEY, never shown again),
`wa_marketing_contacts`, `wa_campaigns`, `wa_campaign_messages` (migration 0084). Code: `src/lib/wa-marketing/marketing.ts`,
page `/dashboard/whatsapp`, webhook `/api/whatsapp/marketing/<token>`, unsubscribe `/w/<token>`.

## Every plan, with a disclaimer (2026-11-29)

Campaigns and the free send links are on every plan, Free included. Before first use a host ticks a box agreeing that they send under their own number and WhatsApp's rules, and that Hourhand isn't responsible if WhatsApp limits, blocks or bans the number (`wa_marketing_terms`, migration 0087, versioned by `TERMS_VERSION`). Until they agree, importing, connecting a number, starting a campaign and sending queued messages are refused. The anti-spam limits stay: opted-in people only, the daily cap, STOP and unsubscribe links. The Terms page carries the same disclaimer.
