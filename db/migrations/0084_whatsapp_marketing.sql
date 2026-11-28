-- B27: WhatsApp campaigns. A Solo or Duo host connects their own WhatsApp Business number (Meta's Cloud API, their own
-- account and bill), keeps a list of clients who agreed to hear from them on WhatsApp, and sends them a template Meta
-- approved. Additive only.

-- The host's own Cloud API number. The access token and app secret are sealed (AES-256-GCM, TOKEN_ENCRYPTION_KEY).
-- webhook_token names the host's webhook URL, which records opt-outs and delivery statuses.
create table wa_marketing_accounts (
  host_id uuid primary key references users(id) on delete cascade,
  waba_id text not null check (waba_id ~ '^[0-9]{5,25}$'),
  phone_number_id text not null check (phone_number_id ~ '^[0-9]{5,25}$'),
  display_number text,
  verified_name text,
  credentials_sealed bytea not null,
  webhook_token text not null unique default encode(gen_random_bytes(24), 'hex'),
  verify_token text not null default encode(gen_random_bytes(16), 'hex'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- People who agreed to get WhatsApp messages from this host. opted_in_at and consent say when and how; opted_out_at
-- is set for good when they reply STOP, tap Meta's stop button or use their unsubscribe link, and is never cleared by
-- an import.
create table wa_marketing_contacts (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references users(id) on delete cascade,
  phone text not null check (phone ~ '^[0-9]{8,15}$'),
  name text check (name is null or length(name) between 1 and 100),
  consent text not null check (length(consent) between 1 and 300),
  opted_in_at timestamptz not null,
  opted_out_at timestamptz,
  unsubscribe_token text not null unique default encode(gen_random_bytes(18), 'hex'),
  created_at timestamptz not null default now(),
  unique (host_id, phone)
);
create index wa_marketing_contacts_live_idx on wa_marketing_contacts (host_id) where opted_out_at is null;

create table wa_campaigns (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references users(id) on delete cascade,
  template_name text not null check (template_name ~ '^[a-z0-9_]+$' and length(template_name) <= 512),
  template_language text not null check (template_language ~ '^[a-zA-Z_]{2,15}$'),
  body_params jsonb not null default '[]'::jsonb,
  status text not null default 'sending' check (status in ('sending', 'done', 'cancelled')),
  recipients int not null default 0,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index wa_campaigns_host_idx on wa_campaigns (host_id, created_at desc);

create table wa_campaign_messages (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references wa_campaigns(id) on delete cascade,
  host_id uuid not null references users(id) on delete cascade,
  contact_id uuid not null references wa_marketing_contacts(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued', 'sent', 'delivered', 'read', 'failed', 'skipped')),
  provider_id text,
  last_error text,
  attempts int not null default 0,
  send_after timestamptz not null default now(),
  sent_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (campaign_id, contact_id)
);
create index wa_campaign_messages_due_idx on wa_campaign_messages (send_after) where status = 'queued';
create index wa_campaign_messages_sent_idx on wa_campaign_messages (host_id, sent_at) where sent_at is not null;
create index wa_campaign_messages_provider_idx on wa_campaign_messages (provider_id) where provider_id is not null;
