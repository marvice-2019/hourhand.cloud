import type { ReactNode } from "react";
import { ClockIcon, GlobeIcon } from "@/components/booking-icons";

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-5">
      {children}
    </svg>
  );
}

// Each point is something Hourhand does today, as the home page describes it.
const POINTS: { icon: ReactNode; title: string; body: string }[] = [
  {
    icon: <Icon><rect x="3" y="6" width="18" height="13" rx="2.5" /><path d="M3 10h18M7 15h4" /></Icon>,
    title: "Get paid by UPI",
    body: "Clients pay at booking, straight to your own Razorpay account.",
  },
  {
    icon: <Icon><path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z" /><path d="M9 10c.5 2 2 3.5 4 4" /></Icon>,
    title: "Message guests on WhatsApp",
    body: "Run your day, move bookings and send WhatsApp messages from one place.",
  },
  {
    icon: <Icon><path d="M4 5h9M8.5 3v2M6 5c0 4 3 7 6 8M11 5c0 3-3 7-7 8" /><path d="m13 21 4-9 4 9M14.5 18h5" /></Icon>,
    title: "Booking pages in Indian languages",
    body: "Clients can book in Hindi, Tamil, Telugu, Kannada and more.",
  },
  {
    icon: <Icon><rect x="3" y="5" width="18" height="16" rx="2.5" /><path d="M3 10h18M8 3v4M16 3v4M8 15l2 2 4-4" /></Icon>,
    title: "Works with Google Calendar",
    body: "Your calendar and your booking page stay in sync.",
  },
];

const SLOTS = ["7:00 am", "8:30 am", "10:00 am", "5:00 pm"];

/** The sign-up page's right half: a sample booking page and what Hourhand does. Wide screens only. */
export function SignUpShowcase() {
  return (
    <aside aria-label="What you get" className="relative hidden overflow-hidden bg-surface lg:flex lg:flex-col lg:justify-center lg:px-12 xl:px-20">
      <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-pill bg-highlight/20 blur-3xl" />

      {/* A sample booking page, like the one on the home page. Decorative: the list below says what it shows. */}
      <div aria-hidden="true" className="relative mx-auto w-full max-w-md">
        <div className="flex items-center gap-2 rounded-t-lg border border-b-0 border-border bg-card px-4 py-2.5">
          <span className="size-2.5 rounded-pill bg-border" />
          <span className="size-2.5 rounded-pill bg-border" />
          <span className="size-2.5 rounded-pill bg-border" />
          <span className="ml-3 flex-1 truncate rounded-pill bg-surface px-3 py-1 text-xs text-text-muted">
            hourhand.cloud/<span className="font-semibold text-accent">asha</span>
          </span>
        </div>
        <div className="rounded-b-lg border border-border bg-card p-5 shadow-pop">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-pill bg-accent font-semibold text-on-accent">AR</span>
            <div>
              <p className="font-semibold text-text">
                Asha Rao <span className="font-normal text-text-muted">· Yoga teacher</span>
              </p>
              <p className="font-display text-lg text-text">Private yoga class</p>
            </div>
          </div>
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-text-muted">
            <li className="flex items-center gap-1.5"><ClockIcon />60 min</li>
            <li className="flex items-center gap-1.5"><GlobeIcon />India time (IST)</li>
            <li className="flex items-center gap-1.5">₹1,200</li>
          </ul>
          <p className="mt-5 text-sm font-semibold text-text">Fri 12 June</p>
          <ul className="mt-2 grid grid-cols-2 gap-2">
            {SLOTS.map((s, i) => (
              <li
                key={s}
                className={
                  i === 1
                    ? "rounded-md border border-accent bg-accent px-3 py-2 text-center text-sm font-semibold text-on-accent"
                    : "rounded-md border border-border-input px-3 py-2 text-center text-sm text-text"
                }
              >
                {s}
              </li>
            ))}
          </ul>
          <p className="mt-4 rounded-md bg-surface px-3 py-2 text-center text-sm font-semibold text-text">Pay ₹1,200 by UPI and book</p>
        </div>
      </div>

      <ul className="relative mx-auto mt-12 grid w-full max-w-md gap-5">
        {POINTS.map((p) => (
          <li key={p.title} className="flex gap-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-md bg-card text-accent shadow-card">{p.icon}</span>
            <div>
              <p className="font-semibold text-text">{p.title}</p>
              <p className="text-sm text-text-muted">{p.body}</p>
            </div>
          </li>
        ))}
      </ul>
    </aside>
  );
}
