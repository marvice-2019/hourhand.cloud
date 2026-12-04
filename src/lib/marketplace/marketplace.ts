import type pg from "pg";
import { isListingField, type ListingField } from "./fields";

type Db = Pick<pg.Pool, "query">;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** How many cards a page of /experts shows. */
export const PAGE_SIZE = 24;
/** Longer searches are cut to this many characters. */
export const QUERY_MAX = 80;

/** One card in the directory: only what the host's public page already shows, and a link to it. */
export interface ExpertCard {
  slug: string;
  name: string;
  headline: string | null;
  area: string | null;
  field: ListingField;
  /** Set when the host has a photo; the public page shows it too. */
  photoVersion: number | null;
  /** The cheapest live offer: INR ones first, as the directory is priced in rupees. 0 means a free one. */
  fromMinor: number;
  currency: string;
  /** Up to three service, product or cohort titles, in the order the public page lists them. */
  offerTitles: string[];
}

export interface ExpertSearch { query?: string | null; field?: string | null; page?: number }

/** The search box's text as the query uses it: spaces collapsed, at most QUERY_MAX characters, or null when empty. */
export function normalizeQuery(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const q = raw.replace(/\s+/g, " ").trim().slice(0, QUERY_MAX).trim();
  return q || null;
}

/** A contains-match ILIKE pattern in which the text's own %, _ and \ match only themselves (used with escape '\'). */
export function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** A page number from the address: whole, 1 or more, and not absurdly far. */
export function pageNumber(raw: unknown): number {
  const n = typeof raw === "string" ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 1000) : 1;
}

// Everything a listed host can be booked or bought for, read with the same rules as each public page: event types shown on
// the profile, products with something to deliver, cohorts whose first session is ahead, and paid questions when switched
// on. Joined to the listed hosts first, so only their offers are read, never every live offer on the platform.
const OFFERS = `
  select e.user_id as host_id, e.name as title, 0 as grp, e.position as pos,
         coalesce((select min(coalesce(dp, e.price_minor)) from unnest(e.duration_prices) dp), e.price_minor, 0) as price_minor,
         coalesce(e.currency, 'INR') as currency
    from listed l join event_types e on e.user_id = l.id where e.active and not e.hidden and e.kind <> 'one_off'
  union all
  select p.host_id, p.title, 1, 0, p.price_minor, p.currency from listed l join digital_products p on p.host_id = l.id
   where p.active and ((p.delivery = 'file' and exists (select 1 from product_files f where f.product_id = p.id))
                       or (p.delivery = 'link' and p.link_url is not null))
  union all
  select c.host_id, c.title, 2, 0, c.price_minor, c.currency from listed l join cohorts c on c.host_id = l.id
   where c.active and c.join_url is not null and (select min(s.starts_at) from cohort_sessions s where s.cohort_id = c.id) > $1
  union all
  select o.host_id, null, 3, 0, o.price_minor, o.currency from listed l join question_offers o on o.host_id = l.id where o.active`;

/**
 * B35: the listed hosts that match, a page at a time. A host appears only when they switched the listing on, have a
 * name, have something bookable or buyable, and their account is open and approved (the public page's own rule).
 * The total counts every match, so a page past the end still reports it. Every value travels as a parameter.
 */
export async function searchExperts(db: Db, s: ExpertSearch, now = new Date()): Promise<{ experts: ExpertCard[]; total: number }> {
  const query = normalizeQuery(s.query);
  const field = isListingField(s.field) ? s.field : null;
  const page = s.page && s.page >= 1 ? Math.floor(s.page) : 1;
  const { rows } = await db.query(
    `with listed as (
       select u.id, btrim(u.name) as name, u.slug::text as slug, pr.headline, pr.area, pr.listing_field
         from profiles pr join users u on u.id = pr.user_id
        where pr.listed and pr.listing_field is not null and u.deleted_at is null and u.review_status = 'approved'
          and nullif(btrim(u.name), '') is not null
          and ($2::text is null or pr.listing_field = $2)),
     offers as (${OFFERS}),
     hosts as (
       select l.* from listed l
        where exists (select 1 from offers o where o.host_id = l.id)
          and ($3::text is null or l.name ilike $3 escape '\\' or l.headline ilike $3 escape '\\'
               or exists (select 1 from offers o where o.host_id = l.id and o.title ilike $3 escape '\\')))
     select c.total, r.* from (select count(*) as total from hosts) c
     left join lateral (
       select h.slug, h.name, h.headline, h.area, h.listing_field, ph.updated_at as photo_at, cheapest.price_minor, cheapest.currency,
              coalesce(titles.list, '{}') as titles
         from (select * from hosts order by lower(name), slug limit $4 offset $5) h
         left join profile_photos ph on ph.user_id = h.id
         cross join lateral (select o.price_minor, o.currency from offers o where o.host_id = h.id
                              order by (o.currency <> 'INR'), o.price_minor limit 1) cheapest
         cross join lateral (select array_agg(t.title order by t.grp, t.pos, t.title) as list
                               from (select o.title, o.grp, o.pos from offers o where o.host_id = h.id and o.title is not null
                                      order by o.grp, o.pos, o.title limit 3) t) titles) r on true
      order by lower(r.name), r.slug`,
    [now, field, query ? likePattern(query) : null, PAGE_SIZE, (page - 1) * PAGE_SIZE]);
  return {
    total: rows.length ? Number(rows[0].total) : 0,
    experts: rows.filter((r) => r.slug !== null).map((r) => ({
      slug: r.slug, name: r.name, headline: r.headline, area: r.area, field: r.listing_field,
      photoVersion: r.photo_at ? new Date(r.photo_at).getTime() : null,
      fromMinor: Number(r.price_minor), currency: r.currency, offerTitles: r.titles,
    })),
  };
}

export interface Listing { listed: boolean; field: ListingField | null }

export async function getListing(db: Db, userId: string): Promise<Listing> {
  if (!UUID.test(userId)) return { listed: false, field: null };
  const { rows: [r] } = await db.query("select listed, listing_field from profiles where user_id = $1", [userId]);
  return { listed: r?.listed === true, field: isListingField(r?.listing_field) ? r.listing_field : null };
}

export const LISTING_MESSAGES = { field: "Pick the field you're listed under." } as const;

/** The toggle and field picker's values: listing needs a field; switching it off keeps whatever field was picked. */
export function validateListing(input: { listed?: unknown; field?: unknown }): { ok: true; value: Listing } | { ok: false; errors: Record<string, string> } {
  const listed = input.listed === "on" || input.listed === true;
  const field = isListingField(input.field) ? input.field : null;
  if (listed && !field) return { ok: false, errors: { field: LISTING_MESSAGES.field } };
  return { ok: true, value: { listed, field } };
}

export async function saveListing(db: Db, userId: string, l: Listing): Promise<void> {
  await db.query(
    `insert into profiles (user_id, listed, listing_field) values ($1, $2, $3)
     on conflict (user_id) do update set listed = $2, listing_field = $3, updated_at = now()`, [userId, l.listed, l.field]);
}
