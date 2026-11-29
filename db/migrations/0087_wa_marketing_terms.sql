-- WhatsApp campaigns open to every plan. Before using them, a host agrees that they send under their own number and
-- WhatsApp's rules, and that Hourhand isn't responsible if WhatsApp limits, blocks or bans that number. One row per
-- host; terms_version lets a later wording ask again. Additive only.
create table wa_marketing_terms (
  host_id uuid primary key references users(id) on delete cascade,
  terms_version text not null check (length(terms_version) between 1 and 40),
  accepted_at timestamptz not null default now()
);
