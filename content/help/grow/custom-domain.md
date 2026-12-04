---
title: Use your own domain
description: Let guests book you at your own address, like book.yourname.com, with the Custom domain add-on on Solo or Duo.
order: 40
keywords: domain, custom domain, dns, cname, own address, website, subdomain, godaddy, cloudflare
related: account/change-or-cancel-plan, getting-started/plans, grow/profile-page
---
With a custom domain, guests book you at your own address, such as `book.yourname.com`, instead of `hourhand.cloud/yourname`. You need a domain you own and the Custom domain add-on.

## How it works
The Custom domain add-on is available on Solo and Duo, on top of your plan. It is billed monthly through Razorpay, and the **Custom domain** page shows its price with GST. You can cancel any time, and your domain keeps working until the end of the month you paid for.

Once the add-on is active, you add your domain and point it at Hourhand with one DNS record. Hourhand checks the record every few minutes and sets up a secure connection for your domain. Until your domain works, and whenever it stops working, guests who use it are sent to your normal Hourhand page, so no booking is lost.

Custom domains may not be available on every account yet. If they aren't set up for yours, the page says so and your Hourhand page works as usual.

## Turn on the add-on
1. Open [Custom domain](/dashboard/domain) in the dashboard menu.
2. Under **Custom domain add-on**, press **Add custom domain** and pay through Razorpay.
3. Refresh the page after a minute. The add-on switches on as soon as Razorpay confirms the payment.

## Add your domain
1. On the **Custom domain** page, type your domain under **Your domain**, like `book.yourname.com`.
2. Press **Add domain**.
3. Where you bought the domain, open its DNS settings and add the record shown under **The DNS record to add**: Type `CNAME`, Name your domain, Value `domains.hourhand.cloud`.
4. Wait. The status changes from **Waiting for DNS** to **Active** once the record is found. DNS changes can take up to an hour to show. Press **Check now** to check straight away.

> Many DNS panels want only the first part in Name: for `book.yourname.com`, type `book`. If you use Cloudflare, set the record to "DNS only" (grey cloud).

If you want to use your root domain (`yourname.com`) and your DNS provider won't allow a CNAME there, the page lists A record addresses to use instead.

## Change or remove your domain
- To switch, type the new one under **Change to another domain** and press **Use this domain instead**. Then add the DNS record for the new domain.
- To stop using it, press **Remove domain**. Guests who use it are sent to your Hourhand page.
- To stop paying, press **Cancel add-on**. Your domain works until the end of the month you paid for, then guests go to your Hourhand page.

## If something goes wrong
### The status says Not working
Guests are sent to your Hourhand page until it is fixed. Read the reason under the status. It usually means the DNS record is missing, points somewhere else, or was changed. Fix the record, then press **Check now**.

### "No DNS record found" for a while
New records can take up to an hour to show. Check that you added a CNAME, that the Name is right for your DNS panel, and that the Value is exactly `domains.hourhand.cloud`.

### "points to … which isn't Hourhand"
You added an A record to another address. Use a CNAME record to `domains.hourhand.cloud` instead, or the A record addresses the page lists for root domains.

### "Another Hourhand account already uses that domain"
Each domain can belong to one account. Use another domain or subdomain.

### "A custom domain needs the Custom domain add-on on a paid plan"
Add the add-on first. If you are on the Free plan, choose Solo or Duo on [Plan](/dashboard/plan).

### My plan ended
When your paid plan ends, your domain switches off until you choose Solo or Duo again. Guests are sent to your Hourhand page meanwhile.
