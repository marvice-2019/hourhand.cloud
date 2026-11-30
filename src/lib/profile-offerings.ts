import type pg from "pg";
import { publicCohorts, type Cohort } from "./cohorts/cohorts";
import { publicProducts, type Product } from "./products/products";
import { publicOffer } from "./questions/questions";

type Db = Pick<pg.Pool, "query">;

/** What a host sells besides bookings, as their public profile lists it (B25). */
export interface ProfileOfferings {
  /** "Ask a question" (B19), when the host has it switched on. */
  ask: { priceMinor: number; responseDays: number } | null;
  /** Products on sale (B20) that have something to deliver. */
  products: Product[];
  /** Cohorts on sale (B31) whose first session is still ahead. */
  cohorts: Cohort[];
}

/** Each reads the same public rules as its own page, so the profile never links to a page that would 404. */
export async function profileOfferings(db: Db, slug: string, now = new Date()): Promise<ProfileOfferings> {
  const [offer, shop, group] = await Promise.all([publicOffer(db, slug), publicProducts(db, slug), publicCohorts(db, slug, now)]);
  return {
    ask: offer ? { priceMinor: offer.offer.priceMinor, responseDays: offer.offer.responseDays } : null,
    products: shop?.products ?? [],
    cohorts: group?.cohorts ?? [],
  };
}
