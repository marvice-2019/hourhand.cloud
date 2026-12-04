-- B35: an opt-in public "find an expert" directory at /experts. A host is listed only after they switch it on under
-- Dashboard > Your page and pick one field; everyone else stays out, as before. The field list is fixed here and in
-- src/lib/marketplace/fields.ts. Additive only.
alter table profiles add column listed boolean not null default false;
alter table profiles add column listing_field text check (listing_field in (
  'career', 'tech', 'data-ai', 'product-design', 'business', 'marketing', 'finance', 'legal', 'health', 'fitness-yoga',
  'psychology', 'astrology', 'education', 'study-abroad', 'creative', 'other'));
-- Listed without a field can't happen: the directory files every host under one.
-- Added not valid, then validated, so the table isn't held under an exclusive lock while existing rows are checked.
alter table profiles add constraint profiles_listed_has_field check (not listed or listing_field is not null) not valid;
alter table profiles validate constraint profiles_listed_has_field;
create index profiles_listed_field on profiles (listing_field) where listed;
-- /experts is a static route and wins over /[slug], so a host who already has the slug "experts" loses their public page.
-- Rename nothing here; say so, so it can be fixed by hand with the host.
do $$
begin
  if exists (select 1 from users where slug = 'experts') then
    raise warning 'A host already uses the slug experts; their page is now hidden behind /experts. Rename it by hand.';
  end if;
end $$;
