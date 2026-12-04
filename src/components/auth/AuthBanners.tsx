/** Notes shown above the sign-in and sign-up choices: a closed account, or a sign-in that failed. */
export function AuthBanners({ closed, errors, detail }: { closed: boolean; errors: string[]; detail?: string }) {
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
            ? microsoftMessage(errors)
            : "That link didn't work. It may have expired or been used already. Ask for a new one below."}
          {detail && <span className="mt-1 block text-xs opacity-80">Reason code: {detail}</span>}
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

/**
 * What went wrong with a Microsoft sign-in, from the code Better Auth or Microsoft added after our own "microsoft".
 * Only fixed wording is shown: the codes come from the address bar, so their text is never repeated as a sentence.
 */
export function microsoftMessage(errors: string[]): string {
  const code = errors.find((e) => e !== "microsoft");
  switch (code) {
    case "account_not_linked":
      return "That email already has a Hourhand account. Sign in with an email link below instead.";
    case "unable_to_create_user":
      return "Microsoft didn't confirm that this email belongs to you, so we can't open an account with it. Use an email link below instead.";
    case "email_not_found":
      return "Microsoft didn't share an email address for this account. Use an email link below instead.";
    case "access_denied":
    case "consent_required":
    case "interaction_required":
      return "Microsoft didn't let Hourhand sign you in. Your organisation may need an admin to approve Hourhand first.";
    default:
      return "We couldn't sign you in with Microsoft. Try again, or sign in with an email link below.";
  }
}

/** Reads the error and closed search params the same way on both pages. */
export function authNotices(params: { error?: string | string[]; error_description?: string | string[]; closed?: string }): {
  closed: boolean;
  errors: string[];
  detail?: string;
} {
  // Better Auth appends its own error code to our errorCallbackURL, so "error" can arrive more than once.
  const errors = [params.error ?? []].flat();
  // A short, plain reason code for support: the provider's error code and Microsoft's AADSTS number, nothing else.
  const codes = errors.filter((e) => e !== "microsoft" && e !== "link" && /^[a-z_]{3,40}$/.test(e)).slice(0, 1);
  const description = [params.error_description ?? []].flat().join(" ");
  const aadsts = description.match(/\bAADSTS\d{4,8}\b/)?.[0];
  const detail = [...codes, ...(aadsts ? [aadsts] : [])].join(" ") || undefined;
  return { closed: Boolean(params.closed), errors, ...(detail ? { detail } : {}) };
}

/** One server log line for a failed Microsoft sign-in, so the reason can be read without the person's address bar. */
export function logMicrosoftFailure(notices: { errors: string[]; detail?: string }): void {
  if (notices.errors.includes("microsoft")) console.warn("[auth] Microsoft sign-in failed:", notices.detail ?? "no reason code");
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
