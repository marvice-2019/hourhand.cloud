import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthBanners, authNotices, logMicrosoftFailure, withPlan, type ChoiceParams } from "@/components/auth/AuthBanners";
import { AuthMethods } from "@/components/auth/AuthMethods";
import { Wordmark } from "@/components/auth/Wordmark";
import { WorldClocks } from "@/components/auth/WorldClocks";
import { LegalLinks } from "@/components/LegalLinks";
import { focusRing } from "@/components/ui/focus";
import { authEnabled } from "@/lib/auth/auth";
import { getSignedInUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

// A faint dot grid behind the card, fading out towards the edges.
const dots = {
  backgroundImage: "radial-gradient(circle, var(--hh-border-input) 1px, transparent 1.5px)",
  backgroundSize: "22px 22px",
  maskImage: "radial-gradient(ellipse at center, #000 30%, transparent 75%)",
  WebkitMaskImage: "radial-gradient(ellipse at center, #000 30%, transparent 75%)",
};

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string | string[]; error_description?: string | string[]; closed?: string } & ChoiceParams> }) {
  const params = await searchParams;
  const { closed, errors, detail } = authNotices(params);
  logMicrosoftFailure({ errors, detail });
  if (authEnabled() && (await getSignedInUser())) redirect("/dashboard/event-types");
  const now = new Date().getTime();

  return (
    <div className="relative isolate flex min-h-dvh flex-col">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 opacity-40" style={dots} />
      <main className="flex flex-1 items-center justify-center px-4 py-10 sm:py-16">
        <div className="w-full max-w-md">
          <div className="rounded-lg border border-border bg-card shadow-pop">
            <div className="p-6 sm:p-8">
              <Wordmark />
              <h1 className="mt-8 font-display text-3xl text-text">Welcome back</h1>
              <p className="mt-1 text-text-muted">Sign in to continue.</p>
              {(closed || errors.length > 0) && (
                <div className="mt-5 grid gap-3">
                  <AuthBanners closed={closed} errors={errors} detail={detail} />
                </div>
              )}
              <div className="mt-6">
                <AuthMethods mode="sign-in" />
              </div>
              <p className="mt-6 text-sm text-text-muted">No password needed. Signing in the first time creates your account.</p>
            </div>
            <p className="rounded-b-lg border-t border-border bg-surface px-6 py-4 text-center text-sm text-text-muted sm:px-8">
              New to Hourhand?{" "}
              <Link href={withPlan("/sign-up", params)} className={`rounded-sm font-semibold text-accent underline-offset-4 hover:underline ${focusRing}`}>
                Create account
              </Link>
            </p>
          </div>
          <LegalLinks className="mt-6 justify-center" />
        </div>
      </main>
      <footer className="px-4 pb-8 pt-2">
        <WorldClocks now={now} />
      </footer>
    </div>
  );
}
