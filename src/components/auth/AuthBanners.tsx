/** Notes shown above the sign-in and sign-up choices: a closed account, or a sign-in that failed. */
export function AuthBanners({ closed, errors }: { closed: boolean; errors: string[] }) {
  return (
    <>
      {closed && (
        <p role="status" className="rounded-md bg-surface p-3 text-sm text-text">
          Your account is closed and you&apos;ve been signed out everywhere. Your data will be deleted in 30 days.
        </p>
      )}
      {errors.length > 0 && (
        <p role="alert" className="rounded-md bg-danger-bg p-3 text-sm text-danger">
          {errors.includes("microsoft")
            ? "We couldn't sign you in with Microsoft. If you already have a Hourhand account with that email, sign in with an email link below instead."
            : "That link didn't work. It may have expired or been used already. Ask for a new one below."}
        </p>
      )}
    </>
  );
}

/** Shown in place of the sign-in choices when this copy runs without accounts. */
export function DemoNote() {
  return (
    <p className="rounded-md bg-surface p-4 text-sm text-text-muted">
      This copy is running on demo data, so there is nothing to sign in to. Start it with HOURHAND_DATA=postgres to use real accounts.
    </p>
  );
}

/** Reads the error and closed search params the same way on both pages. */
export function authNotices(params: { error?: string | string[]; closed?: string }): { closed: boolean; errors: string[] } {
  // Better Auth appends its own error code to our errorCallbackURL, so "error" can arrive more than once.
  return { closed: Boolean(params.closed), errors: [params.error ?? []].flat() };
}

/** The pricing page's plan links add these; sign-in and sign-up pass them along when linking to each other. */
const CHOICE_KEYS = ["plan", "billing", "currency"] as const;
export type ChoiceParams = Partial<Record<(typeof CHOICE_KEYS)[number], string | string[]>>;

/** `path` with the plan choice from the pricing page kept, dropping anything that isn't a short plain word. */
export function withPlan(path: string, params: ChoiceParams): string {
  const kept = new URLSearchParams();
  for (const key of CHOICE_KEYS) {
    const raw = params[key];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (value && /^[A-Za-z]{1,20}$/.test(value)) kept.set(key, value);
  }
  const query = kept.toString();
  return query ? `${path}?${query}` : path;
}
