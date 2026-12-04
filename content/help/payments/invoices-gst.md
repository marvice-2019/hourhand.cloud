---
title: GST invoices
description: Add your GST details so every guest who pays you in rupees gets a tax invoice by email, with credit notes for refunds.
order: 90
keywords: gst, invoice, tax invoice, gstin, sac, credit note, india, accountant, ca, gstr-1, csv
related: payments/earnings, payments/refunds, payments/offers, payments/take-payments
---
If you're registered for GST in India, add your details and Hourhand issues a tax invoice for each rupee payment and emails it to the guest. Refunds get a credit note.

## How it works
- Invoices are issued for paid bookings, session packages and each paid month of a membership, when the payment is in rupees.
- They aren't issued for deposits, digital products, cohort places or questions. Stripe payments in other currencies get Stripe's own receipt instead.
- Prices are taken as including GST. The invoice splits what the guest paid into the taxable value and the tax.
- If an offer took money off, GST is worked out on the price after the discount, and the invoice shows the discount.
- When a booking payment is refunded, a credit note is issued for the amount refunded.
- Invoices are numbered like `HH/2627/000001`: your prefix, the financial year, then a serial number. Credit notes run in their own series.
- Place of supply is your registered state, since Hourhand doesn't collect guests' addresses.
- Only payments made after you save your details get an invoice.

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
Press **Stop issuing invoices**. No new invoices are made. Invoices already issued stay.

## If something goes wrong
### "That isn't a valid GSTIN"
Check it against your registration certificate. It's 15 characters.

### A payment has no invoice
It may have been made before you saved your GST details, or it's a kind of payment that isn't invoiced (a deposit, product, cohort or question). Earnings shows any part of your net sales that has no invoice.

### "Pick a prefix that doesn't start with CN"
Credit notes use CN, so choose another prefix.
