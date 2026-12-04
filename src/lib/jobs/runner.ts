import type pg from "pg";
import { maintainChannels } from "../calendar/push";
import { syncDueConnections } from "../calendar/sync";
import { queueRenewalReminders } from "../billing/reminders";
import { purgeClosedAccounts } from "../data/account-lifecycle";
import type { Mailer } from "../mail/mailer";
import { lapseRequests } from "../approval-jobs";
import { processRefunds, reconcilePayments, releaseDeposits, type PaymentCheckDeps } from "../payments/booking-payments";
import { reconcilePurchases } from "../packages/packages";
import { runProductJobs } from "../products/products";
import { runCohortJobs } from "../cohorts/cohorts";
import { runQuestionDeadlines, runQuestionJobs } from "../questions/questions";
import { recordMissingFees, recordMissingStripeFees } from "../payments/fees";
import { processStripeRefunds, reconcileStripePayments, reconcileStripePurchases, type StripeDeps } from "../payments/stripe-checkout";
import { queueMonthlyReports } from "../earnings";
import { pruneWaitlist } from "../waitlist";
import { queueCheckoutNudges } from "../checkout-nudge";
import { rollupAnalytics } from "../analytics/store";
import { closeDuePolls } from "../polls/polls";
import { prepareDueBriefs, prepClientFromEnv } from "../session-prep/prep";
import { setJobKick } from "./kick";
import { BATCH_SIZE, processDueNotifications, type CalendarDeps } from "./worker";
import { whatsappConfig } from "../whatsapp-cloud";
import { smsConfig } from "../sms/config";
import { pushDeps } from "../push/push";
import type { Resolver } from "../domains/dns";
import { recheckDomains } from "../domains/recheck";
import { processWebhookDeliveries } from "../webhooks/webhooks";
import type { TraefikSetup } from "../domains/traefik";
import type { ZoomDeps } from "../zoom/connection";
import { runCampaigns } from "../wa-marketing/marketing";

// The job loop: every few seconds (or at once when kicked) it syncs due calendars (Google, Microsoft), settles pending booking payments, then runs due queue rows
// (email and calendar writes); once an hour it queues plan renewal reminders and purges closed accounts. All of it is safe on several servers at once.

const HOUR = 3_600_000;

export interface JobRunner { tick(): Promise<void>; stop(): void }

export function startJobRunner(opts: { pool: pg.Pool; mailer: Mailer; baseUrl: string; calendar?: CalendarDeps | null; zoom?: ZoomDeps | null; payments?: PaymentCheckDeps | null; stripe?: StripeDeps | null; campaigns?: { key: Buffer } | null; sealKey?: Buffer | null; domains?: { resolver: Resolver; traefik: TraefikSetup } | null; intervalMs?: number }): JobRunner {
  let busy = false;
  let lastDomains = 0;
  let again = false;
  let lastPurge = 0;
  const prepClient = prepClientFromEnv();

  async function purge(now: Date) {
    const client = await opts.pool.connect();
    try {
      await client.query("begin");
      const purged = await purgeClosedAccounts(client, now);
      await client.query("commit");
      if (purged) console.info(`[jobs] purged ${purged} closed ${purged === 1 ? "account" : "accounts"}`);
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }

  let lastReports = 0;

  async function tick() {
    if (busy) {
      again = true; // a kick during a run: go round once more instead of running twice in parallel
      return;
    }
    busy = true;
    try {
      do {
        again = false;
        if (opts.calendar) await syncDueConnections(opts.pool, opts.calendar.providers, opts.calendar.key);
        // Its own catch: a payment check that fails must not hold up the emails below.
        // Requests the host didn't answer in time (B9): free their slots and tell their guests. Its own catch, like payments.
        await lapseRequests(opts.pool, new Date()).catch((error) => console.error("[jobs] request lapse failed", error));
        if (opts.payments) await reconcilePayments({ pool: opts.pool, ...opts.payments }, new Date()).catch((error) => console.error("[jobs] payment check failed", error));
        if (opts.payments) await releaseDeposits(opts.pool, new Date()).catch((error) => console.error("[jobs] deposit release failed", error));
        // B27: one email to guests whose payment didn't finish, for hosts who switched it on.
        await queueCheckoutNudges(opts.pool, new Date()).catch((error) => console.error("[jobs] checkout follow-ups failed", error));
        if (opts.payments) await processRefunds({ pool: opts.pool, ...opts.payments }, new Date()).catch((error) => console.error("[jobs] refunds failed", error));
        if (opts.payments) await reconcilePurchases({ pool: opts.pool, ...opts.payments }, new Date()).catch((error) => console.error("[jobs] package check failed", error));
        // Questions past their due date (B21): remind the host a day before, close them a day after. Runs before the
        // question pass below, so a paid one closed here is refunded in the same run.
        await runQuestionDeadlines(opts.pool, new Date()).catch((error) => console.error("[jobs] question deadlines failed", error));
        // Paid questions (B19): payments to settle, and declined ones to refund.
        if (opts.payments) await runQuestionJobs({ pool: opts.pool, ...opts.payments }, new Date()).catch((error) => console.error("[jobs] question check failed", error));
        // Digital products (B20): payments to settle, and refunded orders to pay back.
        if (opts.payments) await runProductJobs({ pool: opts.pool, ...opts.payments }, new Date()).catch((error) => console.error("[jobs] product check failed", error));
        // Cohorts (B31): payments to settle, refunded places to pay back, and payments that landed after the last seat went.
        if (opts.payments) await runCohortJobs({ pool: opts.pool, ...opts.payments }, new Date()).catch((error) => console.error("[jobs] cohort check failed", error));
        // WhatsApp campaigns (B27): a steady trickle per host from their own number, within the daily cap.
        if (opts.campaigns) await runCampaigns({ pool: opts.pool, key: opts.campaigns.key, baseUrl: opts.baseUrl }, new Date()).catch((error) => console.error("[jobs] WhatsApp campaigns failed", error));
        if (opts.payments) await recordMissingFees({ pool: opts.pool, ...opts.payments }, new Date()).catch((error) => console.error("[jobs] fee check failed", error));
        // Stripe hosts: payments the webhook hasn't settled, refunds (deposits released above included), package purchases.
        if (opts.stripe) await reconcileStripePayments(opts.stripe, new Date()).catch((error) => console.error("[jobs] Stripe payment check failed", error));
        if (opts.stripe) await processStripeRefunds(opts.stripe, new Date()).catch((error) => console.error("[jobs] Stripe refunds failed", error));
        if (opts.stripe) await reconcileStripePurchases(opts.stripe, new Date()).catch((error) => console.error("[jobs] Stripe package check failed", error));
        if (opts.stripe) await recordMissingStripeFees(opts.stripe, new Date()).catch((error) => console.error("[jobs] Stripe fee check failed", error));
        // Last month's earnings emails: queued at most once an hour, and once per host per month by their dedupe key.
        if (Date.now() - lastReports > 3_600_000) {
          lastReports = Date.now();
          await queueMonthlyReports(opts.pool, new Date()).catch((error) => console.error("[jobs] monthly reports failed", error));
          await pruneWaitlist(opts.pool, new Date()).catch((error) => console.error("[jobs] waitlist cleanup failed", error));
          // Finished days into daily totals, and old rows out (raw 90 days, totals 2 years). Once a day would do; hourly is cheap and idempotent.
          await rollupAnalytics(opts.pool, new Date()).catch((error) => console.error("[jobs] analytics rollup failed", error));
        }
        // Meeting polls past their deadline close (releasing their held times) and their hosts are emailed to pick a time.
        await closeDuePolls(opts.pool, new Date()).catch((error) => console.error("[jobs] closing polls failed", error));
        // Session prep briefs for sessions in the next day, on Hourhand's Claude key or the host's own (B28). A failure stops nothing.
        if (prepClient || opts.sealKey) await prepareDueBriefs(opts.pool, prepClient, new Date(), { sealKey: opts.sealKey ?? null }).catch((error) => console.error("[jobs] session prep failed", error instanceof Error ? error.message : "unknown error"));
        // A full batch means more may be due: keep going until a batch comes back short.
        for (;;) {
          const r = await processDueNotifications(opts.pool, opts.mailer, { baseUrl: opts.baseUrl, calendar: opts.calendar, zoom: opts.zoom, whatsapp: whatsappConfig(), sms: smsConfig(), push: pushDeps(), sealKey: opts.sealKey ?? null });
          if (r.claimed < BATCH_SIZE && r.released === 0) break;
        }
        // Hosts' booking webhooks. Needs the encryption key their signing keys are sealed with; a failure stops nothing else.
        if (process.env.TOKEN_ENCRYPTION_KEY) {
          for (;;) {
            const w = await processWebhookDeliveries(opts.pool, new Date()).catch((error) => { console.error("[jobs] webhooks failed", error); return null; });
            if (!w || w.sent + w.failed + w.retrying < 20) break;
          }
        }
        // Custom domains: DNS re-checks and the Traefik files, every 5 minutes, after the emails so slow DNS can't delay them. A failure here stops nothing else.
        if (opts.domains && Date.now() - lastDomains >= 5 * 60_000) {
          lastDomains = Date.now();
          await recheckDomains(opts.pool, opts.domains.resolver, opts.domains.traefik, new Date()).catch((error) => console.error("[jobs] custom domain check failed", error));
        }
        // Watch channels are a nice-to-have on top of polling: run after the emails, and a failure stops nothing.
        if (opts.calendar?.pushAddress && opts.calendar.google) {
          await maintainChannels(opts.pool, opts.calendar.google, opts.calendar.key, opts.calendar.pushAddress)
            .catch((error) => console.warn("[jobs] calendar watch upkeep failed; polling continues", error));
        }
        if (Date.now() - lastPurge >= HOUR) {
          lastPurge = Date.now();
          const reminders = await queueRenewalReminders(opts.pool, new Date());
          if (reminders) console.info(`[jobs] queued ${reminders} renewal ${reminders === 1 ? "reminder" : "reminders"}`);
          await purge(new Date());
        }
      } while (again);
    } catch (error) {
      console.error("[jobs] run failed; next run in a few seconds", error);
    } finally {
      busy = false;
    }
  }

  const timer = setInterval(() => void tick(), opts.intervalMs ?? 15_000);
  timer.unref();
  setJobKick(() => void tick());
  void tick();
  return {
    tick,
    stop() {
      clearInterval(timer);
      setJobKick(null);
    },
  };
}
