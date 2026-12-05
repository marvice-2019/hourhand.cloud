-- Every paying guest gets a document from the host. A GST-registered host's guests get a tax invoice (now also for
-- digital products and cohort places); every other host's guests get a plain receipt, with no GST on it. Refunds get a
-- credit note (invoice) or a refund receipt (receipt). Receipts are never GST documents: they stay out of GSTR-1 exports.
alter table invoices
  add column product_order_id uuid references product_orders(id) on delete restrict,
  add column cohort_enrolment_id uuid references cohort_enrolments(id) on delete restrict;

alter table invoices drop constraint invoices_one_source;
alter table invoices add constraint invoices_one_source
  check (num_nonnulls(payment_id, package_purchase_id, membership_grant_id, product_order_id, cohort_enrolment_id) = 1);

alter table invoices drop constraint invoices_kind_check;
alter table invoices add constraint invoices_kind_check check (kind in ('invoice', 'credit_note', 'receipt', 'refund_receipt'));
alter table invoices drop constraint invoices_check1;
alter table invoices add constraint invoices_reversal_has_original
  check ((kind in ('credit_note', 'refund_receipt')) = (original_invoice_id is not null));
-- A receipt carries no tax.
alter table invoices add constraint invoices_receipt_no_tax
  check (kind not in ('receipt', 'refund_receipt') or (cgst_minor = 0 and sgst_minor = 0 and igst_minor = 0 and rate_bp = 0));

alter table invoice_counters drop constraint invoice_counters_series_check;
alter table invoice_counters add constraint invoice_counters_series_check check (series in ('invoice', 'credit_note', 'receipt', 'refund_receipt'));

-- One document per sale, whichever kind it is. The existing per-source indexes only cover kind = 'invoice'.
create unique index invoices_one_receipt_per_payment on invoices (payment_id) where kind = 'receipt' and payment_id is not null;
create unique index invoices_one_receipt_per_purchase on invoices (package_purchase_id) where kind = 'receipt' and package_purchase_id is not null;
create unique index invoices_one_receipt_per_membership_grant on invoices (membership_grant_id) where kind = 'receipt' and membership_grant_id is not null;
create unique index invoices_one_per_product_order on invoices (product_order_id) where kind in ('invoice', 'receipt') and product_order_id is not null;
create unique index invoices_one_per_cohort_enrolment on invoices (cohort_enrolment_id) where kind in ('invoice', 'receipt') and cohort_enrolment_id is not null;
create index invoices_reversals_idx on invoices (original_invoice_id) where kind = 'refund_receipt';
