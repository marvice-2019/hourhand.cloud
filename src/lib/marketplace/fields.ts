import type { HostKey } from "@/lib/i18n/host";

/**
 * B35: the fields a host can file their listing under, in the order the directory shows them. Each slug is the stored
 * value (db/migrations/0095_marketplace.sql checks the same list) and the /experts/<slug> address.
 */
export const LISTING_FIELDS = [
  { slug: "career", label: "Career & interviews", hostKey: "profile.fieldCareer" },
  { slug: "tech", label: "Tech & engineering", hostKey: "profile.fieldTech" },
  { slug: "data-ai", label: "Data & AI", hostKey: "profile.fieldDataAi" },
  { slug: "product-design", label: "Product & design", hostKey: "profile.fieldProductDesign" },
  { slug: "business", label: "Business & startups", hostKey: "profile.fieldBusiness" },
  { slug: "marketing", label: "Marketing & content", hostKey: "profile.fieldMarketing" },
  { slug: "finance", label: "Finance & investing", hostKey: "profile.fieldFinance" },
  { slug: "legal", label: "Legal", hostKey: "profile.fieldLegal" },
  { slug: "health", label: "Health & wellness", hostKey: "profile.fieldHealth" },
  { slug: "fitness-yoga", label: "Fitness & yoga", hostKey: "profile.fieldFitnessYoga" },
  { slug: "psychology", label: "Psychology & therapy", hostKey: "profile.fieldPsychology" },
  { slug: "astrology", label: "Astrology & tarot", hostKey: "profile.fieldAstrology" },
  { slug: "education", label: "Education & tutoring", hostKey: "profile.fieldEducation" },
  { slug: "study-abroad", label: "Study abroad", hostKey: "profile.fieldStudyAbroad" },
  { slug: "creative", label: "Creative & arts", hostKey: "profile.fieldCreative" },
  { slug: "other", label: "Other", hostKey: "profile.fieldOther" },
] as const satisfies readonly { slug: string; label: string; hostKey: HostKey }[];

export type ListingField = (typeof LISTING_FIELDS)[number]["slug"];

export const isListingField = (v: unknown): v is ListingField => typeof v === "string" && LISTING_FIELDS.some((f) => f.slug === v);

/** The public (English) name of a field. */
export const fieldLabel = (slug: ListingField): string => LISTING_FIELDS.find((f) => f.slug === slug)?.label ?? slug;
