// Hourhand's commission on a product or course sale (digital products, recordings and cohorts). The guest pays
// Hourhand's Razorpay, Razorpay Route sends the host's share to their linked account at once, and Hourhand keeps this.
// Bookings, packages, questions and memberships go straight to the host's own account with no commission.
//
// The owner's rule (5 Dec 2026): 10% up to ₹5,000, 6.5% above ₹5,000. "marginal" charges each rate on its own slab
// (₹8,000 → 10% of ₹5,000 + 6.5% of ₹3,000 = ₹695); "flat" charges one rate on the whole price, picked by the price
// (₹8,000 → 6.5% of ₹8,000 = ₹520). Changing the rule is an edit to SALE_COMMISSION only.

export interface SaleCommissionRule {
  /** Where the lower rate stops, in paise. */
  slabMinor: number;
  /** Basis points up to and including the slab. */
  belowBps: number;
  /** Basis points above the slab. */
  aboveBps: number;
  mode: "marginal" | "flat";
}

export const SALE_COMMISSION: SaleCommissionRule = { slabMinor: 500_000, belowBps: 1000, aboveBps: 650, mode: "marginal" };

/** GST on Hourhand's commission (18%), charged on top of it and also taken from the host's share. */
export const COMMISSION_GST_BPS = 1800;

/** The GST on a commission, in paise (rounded to the nearest paisa). */
export const commissionGstMinor = (commissionMinor: number, gstBps: number = COMMISSION_GST_BPS): number =>
  commissionMinor > 0 ? Math.round((commissionMinor * gstBps) / 10_000) : 0;

/** One sale split three ways: Hourhand's commission, GST on it, and what reaches the host. */
export function saleSplit(amountMinor: number, rule: SaleCommissionRule = SALE_COMMISSION, gstBps: number = COMMISSION_GST_BPS) {
  const commission = saleCommissionMinor(amountMinor, rule);
  const gst = Math.min(commissionGstMinor(commission, gstBps), Math.max(0, Math.floor(amountMinor) - commission));
  return { commissionMinor: commission, gstMinor: gst, hostMinor: Math.max(0, Math.floor(amountMinor) - commission - gst) };
}

const bpsOf = (amountMinor: number, bps: number): number => Math.floor((amountMinor * bps) / 10_000);

/** Hourhand's share of one sale, in paise, never more than the sale and never below zero. */
export function saleCommissionMinor(amountMinor: number, rule: SaleCommissionRule = SALE_COMMISSION): number {
  if (!Number.isFinite(amountMinor) || amountMinor <= 0) return 0;
  const amount = Math.floor(amountMinor);
  if (rule.mode === "flat") return Math.min(amount, bpsOf(amount, amount > rule.slabMinor ? rule.aboveBps : rule.belowBps));
  const below = Math.min(amount, rule.slabMinor);
  const above = amount - below;
  return Math.min(amount, bpsOf(below, rule.belowBps) + bpsOf(above, rule.aboveBps));
}

/** The rule in words for hosts, e.g. "10% of the first ₹5,000 and 6.5% of anything above". */
export function saleCommissionWords(rule: SaleCommissionRule = SALE_COMMISSION): string {
  const pct = (bps: number) => `${(bps / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}%`;
  const slab = `₹${(rule.slabMinor / 100).toLocaleString("en-IN")}`;
  return rule.mode === "marginal"
    ? `${pct(rule.belowBps)} of the first ${slab} of each sale and ${pct(rule.aboveBps)} of anything above`
    : `${pct(rule.belowBps)} on sales up to ${slab} and ${pct(rule.aboveBps)} on sales above ${slab}`;
}
