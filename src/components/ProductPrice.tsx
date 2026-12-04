import { formatAmount } from "@/lib/money";
import { t, type Locale } from "@/lib/i18n/guest";
import { salesShown, savingPercent } from "@/lib/products/social-proof";
import type { Product } from "@/lib/products/products";

/**
 * A product's price as guests see it (B33): the struck-through original price and the saving when the host set one,
 * and how many people bought it when the host turned that on and enough have.
 */
export function ProductPrice({ product: p, locale, className = "" }: { product: Product; locale: Locale; className?: string }) {
  const saving = savingPercent(p.priceMinor, p.compareAtMinor);
  const sold = p.showSales ? salesShown(p.paidCount) : null;
  const was = saving !== null && p.compareAtMinor ? formatAmount(p.compareAtMinor, "INR") : null;
  return (
    <p className={`flex flex-wrap items-baseline gap-x-2 ${className}`}>
      <span className="font-semibold text-text">{p.priceMinor > 0 ? formatAmount(p.priceMinor, "INR") : t(locale, "free")}</span>
      {was && (
        <>
          <s className="text-text-muted" aria-hidden="true">{was}</s>
          <span className="sr-only">{t(locale, "wasPrice", { price: was })}</span>
          <span className="text-sm font-semibold text-success">{t(locale, "savePercent", { n: saving as number })}</span>
        </>
      )}
      {sold && <span className="text-sm text-text-muted">{t(locale, "soldCount", { n: sold })}</span>}
    </p>
  );
}
