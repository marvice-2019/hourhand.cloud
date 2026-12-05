-- A host can make late guest cancels non-refundable. A guest who cancels a paid booking less than this many
-- minutes before its start can still cancel (while online cancelling is open) but gets no refund for it. Null or 0 means
-- guest cancels are always refunded in full, as before. Host cancels and account closure always refund in full.
-- Additive only.
alter table event_types add column refund_cutoff_minutes int check (refund_cutoff_minutes is null or refund_cutoff_minutes >= 0);
