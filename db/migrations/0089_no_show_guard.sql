-- B28: a guest who has missed a host's sessions before pays a refundable deposit to book that host's free times again,
-- when the host sets it up. Both null means off, which is every host until they choose it. Additive only.
alter table users
  add column no_show_guard_after smallint check (no_show_guard_after between 1 and 5),
  add column no_show_guard_deposit_minor integer check (no_show_guard_deposit_minor between 100 and 10000000),
  add constraint users_no_show_guard_both check ((no_show_guard_after is null) = (no_show_guard_deposit_minor is null));
