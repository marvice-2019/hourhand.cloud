// B33: social proof on products. The sales count comes only from paid orders (refunds don't count) and the host can't
// type it in, so it can't be inflated. A small count is hidden rather than shown, so a new product doesn't look unsold.

/** Below this many sales the count stays hidden. */
export const MIN_SALES_SHOWN = 5;

/**
 * The sales count as guests see it, or null when it's hidden: exact up to 99, then rounded down with a plus (130+,
 * 1,200+), so it never overstates.
 */
export function salesShown(paidCount: number): string | null {
  if (!Number.isInteger(paidCount) || paidCount < MIN_SALES_SHOWN) return null;
  if (paidCount < 100) return String(paidCount);
  const step = paidCount < 1000 ? 10 : 100;
  return `${(Math.floor(paidCount / step) * step).toLocaleString("en-IN")}+`;
}

/** How much the struck-through price saves, rounded down to a whole percent, or null when there's no saving to show. */
export function savingPercent(priceMinor: number, compareAtMinor: number | null): number | null {
  if (!compareAtMinor || compareAtMinor <= priceMinor) return null;
  const pct = Math.floor(((compareAtMinor - priceMinor) * 100) / compareAtMinor);
  return pct >= 1 ? pct : null;
}
