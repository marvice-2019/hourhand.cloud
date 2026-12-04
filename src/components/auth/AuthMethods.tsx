import type { ReactNode } from "react";
import { signInWithGoogle, signInWithMicrosoft } from "@/app/sign-in/actions";
import { PhoneSignInForm } from "@/components/PhoneSignInForm";
import { SignInForm } from "@/components/SignInForm";
import { buttonClasses } from "@/components/ui/Button";
import { focusRing } from "@/components/ui/focus";
import { authEnabled, googleEnabled, microsoftEnabled, phoneEnabled } from "@/lib/auth/auth";
import { otpChannels } from "@/lib/auth/phone";
import { DemoNote } from "./AuthBanners";

export type AuthMode = "sign-in" | "sign-up";

const LABELS: Record<AuthMode, { google: string; microsoft: string; email: string; phone: string }> = {
  "sign-in": { google: "Sign in with Google", microsoft: "Sign in with Microsoft", email: "Email", phone: "Use your mobile number instead" },
  "sign-up": { google: "Continue with Google", microsoft: "Continue with Microsoft", email: "Continue with email", phone: "Continue with phone" },
};

// The main choice: dark ink on the warm page, so the accent stays for the brand and links.
const darkButton = [
  "relative inline-flex h-13 w-full items-center justify-center gap-2 rounded-md bg-text px-5 text-base font-semibold text-bg",
  "transition-opacity duration-(--hh-motion-fast) hover:opacity-90",
  focusRing,
].join(" ");
const lightButton = `${buttonClasses({ variant: "secondary", size: "lg" })} w-full`;

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-5 shrink-0">
      {children}
    </svg>
  );
}
const MailIcon = () => <Icon><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m4 7 8 6 8-6" /></Icon>;
const PhoneIcon = () => <Icon><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></Icon>;
const ChevronIcon = () => (
  <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="ml-auto size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none">
    <path d="m6 9 6 6 6-6" />
  </svg>
);

/** A choice that opens its form in place, for email or phone on the sign-up page. */
function Disclosure({ label, icon, children }: { label: string; icon: ReactNode; children: ReactNode }) {
  return (
    <details className="group rounded-md border border-border-input bg-card">
      <summary className={`flex h-13 cursor-pointer list-none items-center gap-2 rounded-md px-5 text-base font-semibold text-text hover:bg-surface [&::-webkit-details-marker]:hidden ${focusRing}`}>
        {icon}
        {label}
        <ChevronIcon />
      </summary>
      <div className="border-t border-border p-4">{children}</div>
    </details>
  );
}

/**
 * The ways in that this server has switched on: Google, Microsoft, an email link and a phone code. Sign-in and sign-up
 * use the same actions (the first sign-in creates the account); only the labels and the layout differ.
 */
export function AuthMethods({ mode }: { mode: AuthMode }) {
  if (!authEnabled()) return <DemoNote />;
  const labels = LABELS[mode];
  const google = googleEnabled();
  const microsoft = microsoftEnabled();
  const phone = phoneEnabled();

  const providers = (
    <>
      {google && (
        <form action={signInWithGoogle}>
          <button type="submit" className={darkButton}>
            {labels.google}
          </button>
        </form>
      )}
      {microsoft && (
        <form action={signInWithMicrosoft}>
          <button type="submit" className={google ? lightButton : darkButton}>
            {labels.microsoft}
          </button>
        </form>
      )}
    </>
  );

  if (mode === "sign-up") {
    return (
      <div className="grid gap-3">
        {providers}
        <Disclosure label={labels.email} icon={<MailIcon />}>
          <SignInForm />
        </Disclosure>
        {phone && (
          <Disclosure label={labels.phone} icon={<PhoneIcon />}>
            <PhoneSignInForm channels={otpChannels()} />
          </Disclosure>
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      {providers}
      {(google || microsoft) && (
        <div className="my-2 flex items-center gap-3 text-sm text-text-muted" role="separator" aria-label="or">
          <span aria-hidden="true" className="h-px flex-1 bg-border" />
          <span aria-hidden="true">or</span>
          <span aria-hidden="true" className="h-px flex-1 bg-border" />
        </div>
      )}
      <SignInForm />
      {phone && (
        <details className="group mt-2">
          <summary className={`flex cursor-pointer list-none items-center gap-2 rounded-sm py-2 text-sm font-medium text-text-muted hover:text-text [&::-webkit-details-marker]:hidden ${focusRing}`}>
            <PhoneIcon />
            {labels.phone}
            <ChevronIcon />
          </summary>
          <div className="mt-3">
            <PhoneSignInForm channels={otpChannels()} />
          </div>
        </details>
      )}
    </div>
  );
}
