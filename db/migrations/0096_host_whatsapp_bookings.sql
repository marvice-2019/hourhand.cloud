-- B36: a host who connected their own WhatsApp Business number for campaigns (B27) can also send their guests' booking
-- messages (confirmation, reminder, changes) from it, on their own Meta bill. Off until the host turns it on after
-- Hourhand checks that their three booking templates are approved. Hourhand's own number stays the fallback.
-- Additive only.
alter table wa_marketing_accounts add column bookings_enabled boolean not null default false;
alter table wa_marketing_accounts add column bookings_checked_at timestamptz;
-- The languages ('en', 'hi') in which all three booking templates were approved at the last check; English is required.
alter table wa_marketing_accounts add column bookings_languages text[] not null default '{}';
-- Which number a WhatsApp notification went from: 'hourhand' (the platform's) or 'host' (the host's own). Null for
-- rows sent before this and for every other channel. The host's 24-hour cap counts their 'host' rows.
alter table notifications add column sent_from text check (sent_from is null or sent_from in ('hourhand', 'host'));
create index notifications_host_wa_sent_idx on notifications (user_id, sent_at) where channel = 'whatsapp' and sent_from = 'host';
