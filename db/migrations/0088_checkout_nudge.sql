-- B27: a guest whose payment for a booking didn't finish gets one email with a link to book again, when the host
-- switches it on. Off by default, so no guest hears anything until their host chooses it. Additive only.
alter table users add column checkout_nudge boolean not null default false;
