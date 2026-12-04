-- Cohorts (B31, like Topmate's): a host runs a fixed set of live group sessions on set dates, sold as one place with a
-- seat limit. Guests join at /<slug>/cohort/<cohort>, pay the host (or Hourhand under B18) or join free, and see the
-- dates, the join link and the group link on their private page /c/<token>. The dates block the host's booking times.
create table cohorts (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references users(id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$'),
  title text not null check (length(title) between 1 and 120),
  description text check (length(description) <= 2000),
  price_minor integer not null default 0 check (price_minor >= 0 and price_minor <= 10000000),
  currency text not null default 'INR' check (currency = 'INR'),
  seat_limit integer not null check (seat_limit between 1 and 500),
  duration_minutes integer not null check (duration_minutes between 15 and 480),
  join_url text check (join_url is null or (join_url like 'https://%' and length(join_url) <= 500)),
  community_url text check (community_url is null or (community_url like 'https://%' and length(community_url) <= 500)),
  active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (host_id, slug)
);

-- One row per live session; each lasts the cohort's duration_minutes.
create table cohort_sessions (
  cohort_id uuid not null references cohorts(id) on delete cascade,
  starts_at timestamptz not null,
  primary key (cohort_id, starts_at)
);
create index cohort_sessions_starts_idx on cohort_sessions (starts_at);

-- pending: waiting for payment (holds a seat for 30 minutes). paid: has a seat. failed: never paid.
-- refund_pending/refunded: the host refunded it, or a payment landed after the last seat went (refund_reason 'full').
create table cohort_enrolments (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references cohorts(id) on delete cascade,
  host_id uuid not null references users(id) on delete cascade,
  token text not null unique default encode(gen_random_bytes(24), 'hex'),
  idempotency_key text not null,
  guest_name text not null check (length(guest_name) between 1 and 100),
  guest_email citext not null,
  guest_timezone text not null default 'Asia/Kolkata',
  price_minor integer not null check (price_minor >= 0),
  currency text not null default 'INR',
  status text not null check (status in ('pending', 'paid', 'failed', 'refund_pending', 'refunded')),
  provider text check (provider in ('razorpay')),
  provider_order_id text,
  provider_payment_id text,
  collected_via text not null default 'host' check (collected_via in ('host', 'platform')),
  commission_minor integer not null default 0 check (commission_minor >= 0),
  transfer_account text,
  refund_id text,
  refund_reason text check (refund_reason in ('host', 'full')),
  paid_at timestamptz,
  refunded_at timestamptz,
  checked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cohort_id, idempotency_key)
);
create index cohort_enrolments_cohort_idx on cohort_enrolments (cohort_id, status);
create index cohort_enrolments_host_idx on cohort_enrolments (host_id, created_at desc);
create index cohort_enrolments_due_idx on cohort_enrolments (checked_at nulls first, created_at) where status in ('pending', 'refund_pending');
