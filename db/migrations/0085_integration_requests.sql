-- B29: a host asks Hourhand's team for a custom integration. Paid and quoted after review; nothing is charged here.
create table integration_requests (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references users(id) on delete cascade,
  what text not null check (length(what) between 1 and 200),
  details text not null check (length(details) between 1 and 2000),
  contact text not null check (length(contact) between 1 and 200),
  phone text check (phone is null or length(phone) <= 30),
  status text not null default 'new' check (status in ('new', 'quoted', 'accepted', 'declined', 'done')),
  admin_note text check (admin_note is null or length(admin_note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index integration_requests_host on integration_requests (host_id, created_at desc);
create index integration_requests_status on integration_requests (status, created_at desc);
