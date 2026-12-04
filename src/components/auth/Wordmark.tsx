import Link from "next/link";
import { focusRing } from "@/components/ui/focus";

/** The Hourhand name with its clock mark, linking home. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <Link href="/" className={["inline-flex items-center gap-2 rounded-sm text-text", focusRing, className].filter(Boolean).join(" ")}>
      <svg aria-hidden="true" focusable="false" viewBox="0 0 32 32" className="size-7 text-accent">
        <circle cx="16" cy="16" r="13" fill="none" stroke="currentColor" strokeWidth="2.5" />
        <path d="M16 9v7l5 3" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="font-display text-xl font-semibold tracking-tight">Hourhand</span>
    </Link>
  );
}
