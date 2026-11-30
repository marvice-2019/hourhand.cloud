-- B33: social proof on products. A host can show an original price struck through beside the real one, and the number
-- of people who bought it. The count is never stored or typed in: it is read from paid orders (refunds don't count), so
-- it can't be inflated. Additive only.
alter table digital_products add column compare_at_minor integer check (compare_at_minor is null or (compare_at_minor > price_minor and compare_at_minor <= 10000000));
alter table digital_products add column show_sales boolean not null default false;
