---
title: GST invoices
description: Guests who pay you in rupees get a tax invoice by email if you add your GST details, with credit notes for refunds, or a plain receipt if you don't.
order: 90
keywords: gst, invoice, tax invoice, gstin, sac, credit note, receipt, bill, india, accountant, ca, gstr-1, csv
related: payments/earnings, payments/refunds, payments/offers, payments/take-payments
---
Every guest who pays you in rupees gets a document by email, in your name. If you're registered for GST in India, add your details and it's a tax invoice, and a refund gets a credit note. If you don't add GST details, it's a plain receipt with no GST on it, and a refund gets a refund receipt.

## How it works
- A document is issued for paid bookings, session packages, each paid month of a membership, digital products, recordings and cohort places, when the payment is in rupees.
- None is issued for deposits or paid questions. Stripe payments in other currencies get Stripe's own receipt instead.
- Products and cohort places are invoiced at the full price the guest paid. Hourhand's commission isn't on the guest's invoice.
- Receipts are numbered `R/2627/000001` and refund receipts `RR/2627/000001`. They aren't GST documents, so they're left out of the CSV and the GST register.
- Prices are taken as including GST. The invoice splits what the guest paid into the taxable value and the tax.
- If an offer took money off, GST is worked out on the price after the discount, and the invoice shows the discount.
- When a booking payment is refunded, a credit note is issued for the amount refunded.
- Invoices are numbered like `HH/2627/000001`: your prefix, the financial year, then a serial number. Credit notes run in their own series.
- Place of supply is your registered state, since Hourhand doesn't collect guests' addresses.
- Only payments made after you save your details get an invoice. Payments before that get a receipt.

> Check your SAC code and GST rate with your accountant before you start. Hourhand works out the invoice from what you enter.

## Add your GST details
1. Open [Invoices](/dashboard/invoices) in the dashboard menu.
2. Under **Your GST details**, fill in **Legal name**, **Registered address** and **GSTIN**.
3. Enter your **SAC code** and pick your **GST rate**.
4. Set an **Invoice prefix** of 1 to 4 letters or digits. It can't start with CN, which credit notes use.
5. Press **Save GST details**.

## Find and download invoices
Every invoice and credit note you've issued is listed under **Issued**. Press a number to open it. To give your accountant a month's documents, pick the **Month** and press **Download CSV**.

On Solo and Duo, [Earnings](/help/payments/earnings) also has a **GST register (CSV)** download for any period.

## Stop issuing invoices
Press **Stop issuing invoices**. Guests get plain receipts from then on. Invoices already issued stay.

## If something goes wrong
### "That isn't a valid GSTIN"
Check it against your registration certificate. It's 15 characters.

### A payment has no invoice
It may have been made before you saved your GST details, so the guest got a receipt, or it's a kind of payment that gets no document (a deposit or a paid question). Earnings shows any part of your net sales that has no invoice.

### "The GST registry has no record of this GSTIN" or "This doesn't match the legal name"
Hourhand checks your details against the GST registry when that check is switched on. Enter your legal name exactly as on your registration certificate, and check the GSTIN. If the registry can't be reached, your details are saved after checking the GSTIN's format, and you're told so.

### "Pick a prefix that doesn't start with CN"
Credit notes use CN, so choose another prefix.
