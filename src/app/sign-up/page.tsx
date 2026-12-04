import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthBanners, authNotices, logMicrosoftFailure, withPlan, type ChoiceParams } from "@/components/auth/AuthBanners";
import { AuthMethods } from "@/components/auth/AuthMethods";
import { SignUpShowcase } from "@/components/auth/SignUpShowcase";
import { Wordmark } from "@/components/auth/Wordmark";
import { focusRing } from "@/components/ui/focus";
import { authEnabled } from "@/lib/auth/auth";
import { getSignedInUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

const link = `rounded-sm underline underline-offset-4 hover:text-text ${focusRing}`;

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ error?: string | string[]; error_description?: string | string[]; closed?: string } & ChoiceParams> }) {
  const params = await searchParams;
  const { closed, errors, detail } = authNotices(params);
  logMicrosoftFailure({ errors, detail });
  if (authEnabled() && (await getSignedInUser())) redirect("/dashboard/event-types");

  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex flex-col px-4 py-6 sm:px-8 lg:px-12 xl:px-16">
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <Wordmark />
          <p className="text-sm text-text-muted">
            Already have an account?{" "}
            <Link href={withPlan("/sign-in", params)} className={`rounded-sm font-semibold text-accent underline-offset-4 hover:underline ${focusRing}`}>
              Sign in
            </Link>
          </p>
        </header>

        <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10 lg:py-16">
          <h1 className="font-display text-[2rem] leading-tight text-text sm:text-5xl sm:leading-[1.1]">
            Claim hourhand.cloud/<wbr />
            <span className="text-accent">yourname</span>
          </h1>
          <p className="mt-4 text-lg text-text-muted">Free to start. Your booking link, payments and reminders in one place.</p>
          {(closed || errors.length > 0) && (
            <div className="mt-6 grid gap-3">
              <AuthBanners closed={closed} errors={errors} detail={detail} />
            </div>
          )}
          <div className="mt-8">
            <AuthMethods mode="sign-up" />
          </div>
          <p className="mt-5 text-sm text-text-muted">No password needed. If you already have an account, this signs you in.</p>
        </main>

        <footer className="mx-auto w-full max-w-md text-sm text-text-muted">
          By creating an account you agree to the{" "}
          <Link href="/terms" className={link}>
            Terms
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className={link}>
            Privacy Policy
          </Link>
          .
        </footer>
      </div>
      <SignUpShowcase />
    </div>
  );
}
