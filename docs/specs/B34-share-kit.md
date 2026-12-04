# B34: Share kit (posters and captions)

Ready-made posters for a host's page or one service, plus captions to paste, on Dashboard > Get booked (`#posters`).
Topmate offers ready-made posts; Hourhand's are built from the host's live page, so they never show a stale price.

## What the host sees

- Three choices in a plain GET form (works without script): **What it's for** (the whole page, or one bookable
  service), **Size** and **Colours**. "Show poster" redraws the preview; "Download poster" saves the PNG.
- Sizes: portrait post 1080 × 1350 (the feed's largest), Story 1080 × 1920, square 1080 × 1080, and print A5 at
  150 dpi (1240 × 1748). Colours: warm, night, bold. Every text and background pair passes WCAG AA.
- Two captions to copy, in the host's dashboard language: one for Instagram ("link in bio") and one for WhatsApp
  with the link. For one service they carry its name, length and price.

## What's on a poster

Only what the public page shows: name, photo (PNG or JPEG, otherwise initials), headline, area, and either one
service (name, length, price, the start of its description) or the first three listed services. Hidden, paused and
one-off services never appear, and asking for one gives a 404. Never an email, phone, WhatsApp number or bio.

Posts and print carry a QR code. A Story doesn't, since viewers can't scan their own screen; the caption tells
them to use the link sticker.

## Tracking

The QR code opens the page or the service with `utm_source=poster`, `utm_medium=offline` (print) or `social`, and
`utm_campaign=<size>`, so booking analytics can tell posters apart from the bio link, Google and the plain QR code.
The WhatsApp caption's link is tagged `utm_source=whatsapp`.

## Route

`GET /api/share-kit/poster?format=&theme=&service=&download=1`: the signed-in host's poster (or the account a Duo
second person is managing), drawn by next/og. 401 signed out, 400 for an unknown size, colour or malformed service,
404 for a service guests can't book. `cache-control: private, no-store`. It sits under /api because the poster's
words are the share card's guest-facing English, not dashboard copy.

## Not built

- Poster words in the 9 guest languages: the image renderer has only a Latin font today, the same as the share card.
  Captions are translated.
- Posters for products, packages and cohorts.
