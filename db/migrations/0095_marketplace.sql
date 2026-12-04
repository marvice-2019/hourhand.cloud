-- B35: an opt-in public "find an expert" directory at /experts. A host is listed only after they switch it on under
-- Dashboard > Your page and pick one field; everyone else stays out, as before. The field list is fixed here and in
-- src/lib/marketplace/fields.ts. Additive only.
alter table profiles add column listed boolean not null default false;
alter table profiles add column listing_field text check (listing_field in (
  'career', 'tech', 'data-ai', 'product-design', 'business', 'marketing', 'finance', 'legal', 'health', 'fitness-yoga',
  'psychology', 'astrology', 'education', 'study-abroad', 'creative', 'other'));
-- Listed without a field can't happen: the directory files every host under one.
alter table profiles add constraint profiles_listed_has_field check (not listed or listing_field is not null);
create index profiles_listed_field on profiles (listing_field) where listed;
