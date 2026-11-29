-- B30: a session package can include up to three of the host's digital products (like Topmate's bundles).
-- When the package is paid, each included product gets a free paid order for the buyer, so the usual
-- /d/<token> download page and its limits apply. Idempotency key 'package:<purchase id>'.
create table package_products (
  package_id uuid not null references packages(id) on delete cascade,
  product_id uuid not null references digital_products(id) on delete cascade,
  primary key (package_id, product_id)
);
create index package_products_product_idx on package_products (product_id);
