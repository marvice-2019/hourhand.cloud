import type { HostKey } from "../i18n/host";
import { COMMISSION_GST_BPS, SALE_COMMISSION, saleSplit } from "./commission";

// The words hosts see about Hourhand's commission on product and course sales, built from SALE_COMMISSION so the page
// always says what the split charges.

type T = (key: HostKey, params?: Record<string, string | number>) => string;
type Money = (minor: number, currency: string) => string;

const pct = (bps: number) => `${(bps / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}%`;

/** "Hourhand keeps 10% of the first ₹5,000 …", in the host's language. */
export function commissionRuleText(t: T, money: Money): string {
  const r = SALE_COMMISSION;
  return t(r.mode === "marginal" ? "products.commissionMarginal" : "products.commissionFlat", {
    below: pct(r.belowBps), above: pct(r.aboveBps), slab: money(r.slabMinor, "INR"), gst: pct(COMMISSION_GST_BPS),
  });
}

/** "On ₹8,000: commission ₹695 + GST ₹125.10. You get ₹7,179.90." Empty for a free item. */
export function commissionSplitText(t: T, money: Money, priceMinor: number): string {
  if (priceMinor <= 0) return "";
  const s = saleSplit(priceMinor);
  return t("products.split", { price: money(priceMinor, "INR"), commission: money(s.commissionMinor, "INR"), gst: money(s.gstMinor, "INR"), net: money(s.hostMinor, "INR") });
}
