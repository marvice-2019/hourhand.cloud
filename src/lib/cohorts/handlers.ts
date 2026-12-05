import type pg from "pg";
import type { HandlerResult, PaymentDeps } from "../booking";
import { isNamedError } from "../data/types";
import { BOOKING_LIMITS, CONFIRM_PAYMENT_LIMIT, type createRateLimiter } from "../rate-limit";
import {
  confirmEnrolment, enrolmentPaymentRow, publicCohort, startEnrolment,
  type CohortInputError, type EnrolmentStartError, type EnrolmentVerifyError,
} from "./cohorts";

type Limiter = Pick<ReturnType<typeof createRateLimiter>, "take">;

/** POST /api/cohorts/[slug]/[cohort] with { name, email, timezone, idempotencyKey }: the enrolment, and its Razorpay order if paid. */
export async function handleStartEnrolment(
  pool: pg.Pool | null, payments: PaymentDeps | null, slug: string, cohortSlug: string, input: unknown, now: Date,
  limit?: { clientKey: string; limiter: Limiter },
): Promise<HandlerResult> {
  if (!pool) return { status: 404, body: { error: "not_found" } };
  const found = await publicCohort(pool, slug, cohortSlug, now);
  if (!found) return { status: 404, body: { error: "not_found" } };
  const email = typeof (input as Record<string, unknown>)?.email === "string" ? ((input as Record<string, string>).email).trim().toLowerCase() : "";
  if (limit && (!limit.limiter.take(`cohort-ip:${limit.clientKey}`, BOOKING_LIMITS.perIp) || (email && !limit.limiter.take(`cohort-email:${email}`, BOOKING_LIMITS.perEmail)))) {
    return { status: 429, body: { error: "too_many_requests" } };
  }
  // A paid cohort needs a paid plan, Hourhand's Razorpay and the host's Route account: the sale is split at once and
  // Hourhand keeps its commission plus GST (5 Dec 2026). Without the split it can't be sold, never sold commission-free.
  let auth = null;
  if (found.cohort.priceMinor > 0) {
    if (!payments || (await payments.planFor(found.host.id)) === "free") return { status: 409, body: { error: "payments_unavailable" } };
    auth = payments.saleCollectFor ? await payments.saleCollectFor(found.host.id) : null;
    if (!auth) return { status: 409, body: { error: "payments_unavailable" } };
  }
  try {
    const r = await startEnrolment({ pool, auth, orders: auth && payments ? payments.ordersFor(auth) : null }, found, input, now);
    return { status: 200, body: { token: r.token, status: r.status, payment: r.payment && { provider: "razorpay", ...r.payment } } };
  } catch (err) {
    if (isNamedError<CohortInputError>(err, "CohortInputError")) return { status: 400, body: { error: "invalid_request", fields: err.fields } };
    if (isNamedError(err, "CohortFullError")) return { status: 409, body: { error: "full" } };
    if (isNamedError<EnrolmentStartError>(err, "EnrolmentStartError")) return err.message === "payments_unavailable"
      ? { status: 409, body: { error: "payments_unavailable" } } : { status: 502, body: { error: "payment_unavailable" } };
    throw err;
  }
}

/** POST /api/cohorts/pay with { token, paymentId, signature } from Checkout: checked with Razorpay, then the place is given. */
export async function handleConfirmEnrolment(payments: PaymentDeps | null, input: unknown, now: Date, limit?: { clientKey: string; limiter: Limiter }): Promise<HandlerResult> {
  const body = (input ?? {}) as Record<string, unknown>;
  const ok = (v: unknown) => typeof v === "string" && v.length > 0 && v.length <= 200;
  const bad = ["token", "paymentId", "signature"].filter((k) => !ok(body[k]));
  if (bad.length > 0) return { status: 400, body: { error: "invalid_request", fields: Object.fromEntries(bad.map((k) => [k, "Required."])) } };
  if (limit && !limit.limiter.take(`confirm-cohort:${limit.clientKey}`, CONFIRM_PAYMENT_LIMIT)) return { status: 429, body: { error: "too_many_requests" } };
  if (!payments) return { status: 409, body: { error: "payments_unavailable" } };
  const row = await enrolmentPaymentRow(payments.pool, body.token as string);
  if (!row) return { status: 404, body: { error: "not_found" } };
  // The account the order was made on: Hourhand's when it collected for the host (B18), else the host's own.
  const auth = row.collected_via === "platform" ? await (payments.platformAuth?.() ?? null) : await payments.authFor(row.host_id);
  if (!auth) return { status: 409, body: { error: "payments_unavailable" } };
  try {
    const status = await confirmEnrolment({ pool: payments.pool, auth, orders: payments.ordersFor(auth) },
      { token: body.token as string, paymentId: body.paymentId as string, signature: body.signature as string }, now);
    return { status: 200, body: { status } };
  } catch (err) {
    if (isNamedError<EnrolmentVerifyError>(err, "EnrolmentVerifyError")) return { status: 400, body: { error: err.reason } };
    throw err;
  }
}
