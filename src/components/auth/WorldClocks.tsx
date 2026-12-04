"use client";

import { useEffect, useState } from "react";
import { clockTime, msToNextMinute, WORLD_CLOCKS } from "./clocks";

/**
 * A row of city clocks. The first render uses the server's `now`, so the page arrives with real times and nothing moves
 * when it hydrates; after that the clocks tick on each new minute.
 */
export function WorldClocks({ now }: { now: number }) {
  const [at, setAt] = useState(now);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      setAt(Date.now());
      timer = setTimeout(tick, msToNextMinute(new Date()));
    };
    timer = setTimeout(tick, msToNextMinute(new Date()));
    return () => clearTimeout(timer);
  }, []);

  const date = new Date(at);
  return (
    <ul aria-label="Time now around the world" className="flex flex-wrap justify-center gap-x-6 gap-y-3 sm:gap-x-10">
      {WORLD_CLOCKS.map((c) => (
        <li key={c.timeZone} className="flex flex-col items-center">
          <span className="text-xs font-medium uppercase tracking-wider text-text-muted">{c.label}</span>
          <time suppressHydrationWarning className="font-display text-lg text-text tabular-nums">
            {clockTime(date, c.timeZone)}
          </time>
        </li>
      ))}
    </ul>
  );
}
