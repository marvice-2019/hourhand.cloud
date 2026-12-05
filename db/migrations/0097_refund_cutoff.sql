-- A host can make late guest cancels non-refundable. A guest who cancels a paid booking less than this many
-- minutes before its start can still cancel (while online cancelling is open) but gets no refund for it. Null or 0 means
-- guest cancels are always refunded in full, as before. Host cancels and account closure always refund in full.
-- Additive only.
alter table event_types add column refund_cutoff_minutes int check (refund_cutoff_minutes is null or refund_cutoff_minutes >= 0);
-- The decision is stored on each booking when it's cancelled, so the cancellation emails and the money reports read what
-- happened rather than the event type's setting at the time they run: true when a guest cancelled inside the window and
-- no refund was queued for this booking (a deposit kept that way counts as kept, like a no-show's).
alter table bookings add column refund_withheld boolean not null default false;
