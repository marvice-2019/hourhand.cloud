-- B29: a digital product can be the recording of one of the host's event types (a webinar, a group class, a talk). The
-- event's booking page then offers it to guests who can't make it live. One product per event type. Additive only.
alter table digital_products add column recording_of uuid references event_types(id) on delete set null;
create unique index digital_products_recording_of on digital_products (recording_of) where recording_of is not null;
