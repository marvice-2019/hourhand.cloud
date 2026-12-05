-- Product and course sales go through Razorpay Route: Hourhand keeps its commission plus 18% GST on it, and the rest
-- reaches the host's linked account at once (5 Dec 2026). commission_minor already holds the commission; this records
-- the GST on it per sale, so tax invoices for the commission can be issued later. Additive only.
alter table product_orders add column commission_gst_minor int not null default 0 check (commission_gst_minor >= 0);
alter table cohort_enrolments add column commission_gst_minor int not null default 0 check (commission_gst_minor >= 0);
