-- B28: Solo and Duo hosts bring their own keys. The key and header values are sealed with TOKEN_ENCRYPTION_KEY and
-- never shown again after saving; only the AI key's last 4 characters are kept in the clear, for the host to recognise it.
create table host_ai_keys (
  host_id uuid primary key references users(id) on delete cascade,
  provider text not null check (provider in ('anthropic', 'openai')),
  key_sealed bytea not null,
  key_last4 text not null check (length(key_last4) = 4),
  model text check (model is null or length(model) <= 100),
  last_error text check (last_error is null or length(last_error) <= 200),
  verified_at timestamptz not null,
  updated_at timestamptz not null default now()
);

-- Up to 3 custom headers sent with every delivery (for example an Authorization header for the receiving API).
alter table webhook_endpoints add column headers_sealed bytea;
alter table webhook_endpoints add column header_names text[] not null default '{}';
