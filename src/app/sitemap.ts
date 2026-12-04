import type { MetadataRoute } from "next";
import { allArticles, categoriesWithArticles } from "@/lib/help/articles";
import { LISTING_FIELDS } from "@/lib/marketplace/fields";

const base = (process.env.BETTER_AUTH_URL ?? "https://hourhand.cloud").replace(/\/+$/, "");

/** The site's own pages, the help centre, and the expert directory (B35) by field. Hosts' booking pages are reached through their links, not listed here. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${base}/`, changeFrequency: "weekly", priority: 1 },
    ...["features", "how-it-works", "pricing", "compare", "faq"].map((page) => ({ url: `${base}/${page}`, changeFrequency: "monthly" as const, priority: 0.9 })),
    ...["calendar-sync", "booking-rules", "languages", "reminders", "payments", "booking-page"].map((page) => ({ url: `${base}/features/${page}`, changeFrequency: "monthly" as const, priority: 0.8 })),
    ...["coaches", "tutors", "therapists"].map((page) => ({ url: `${base}/${page}`, changeFrequency: "monthly" as const, priority: 0.8 })),
    ...["about", "contact", "roadmap"].map((page) => ({ url: `${base}/${page}`, changeFrequency: "monthly" as const, priority: 0.5 })),
    { url: `${base}/experts`, changeFrequency: "daily", priority: 0.8 },
    ...LISTING_FIELDS.map((f) => ({ url: `${base}/experts/${f.slug}`, changeFrequency: "daily" as const, priority: 0.6 })),
    { url: `${base}/help`, changeFrequency: "weekly", priority: 0.7 },
    ...categoriesWithArticles().map(({ category }) => ({ url: `${base}/help/${category.slug}`, changeFrequency: "weekly" as const, priority: 0.5 })),
    ...allArticles().map((a) => ({ url: `${base}${a.href}`, changeFrequency: "monthly" as const, priority: 0.5 })),
    { url: `${base}/refunds`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${base}/grievance`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${base}/privacy`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${base}/terms`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${base}/zoom`, changeFrequency: "yearly", priority: 0.3 },
  ];
}
