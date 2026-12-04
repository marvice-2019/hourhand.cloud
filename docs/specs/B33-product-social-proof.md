# B33: Slashed prices and sales counts on products

A host can make a product's offer clearer to guests: an original price struck through beside the real price, with the
saving, and how many people have bought it. Topmate has both; Hourhand's version can't be used to mislead.

## What the host sees

Dashboard > Products, on each product's form:

- **Original price (₹, optional).** Shown struck through beside the price, with "Save N%". It must be more than the
  price and at most ₹1,00,000. Empty or 0 means none.
- **Show how many people bought it.** A checkbox. The help text says the count comes from paid orders, refunds don't
  count, and it shows only from 5 sales.
- Each product's line shows the host its real count ("12 sold") whether or not guests see it.

## What guests see

On the shop, the product page and the host's profile (B25):

- The price, then the original price struck through (read to screen readers as "Was ₹999") and "Save 50%".
- "N sold" when the host turned it on and at least `MIN_SALES_SHOWN` (5) orders are paid.

## Rules that keep it honest

- The count is never stored or typed in. It is counted from `product_orders` with status `paid`, so pending, failed,
  refunding and refunded orders don't count.
- Up to 99 the count is exact. Above that it is rounded down with a plus (130+, 1,200+), so it never overstates.
- The saving is rounded down to a whole percent, and under 1% shows nothing.
- The database refuses an original price at or below the price. If the host raises the price to the original price or
  above without touching the original price, the original price is dropped instead of showing a discount that isn't one.

## Data

Migration 0094: `digital_products.compare_at_minor` (nullable, above `price_minor`, at most 10,000,000) and
`digital_products.show_sales` (default false).

## Strings

Guest: `wasPrice`, `savePercent`, `soldCount` in all 9 languages. The shop pages are English, as before; the profile
uses the guest's language. Host: six `products.*` keys in English, Hindi and Tamil.

## Not built

- Sales counts on event types, packages and cohorts (cohorts already show seats left).
- A time limit on the original price ("offer ends Sunday"). Campaigns (offers) already cover time-limited prices.
