/** The cities shown along the bottom of the sign-in page, India first. */
export const WORLD_CLOCKS = [
  { label: "India", timeZone: "Asia/Kolkata" },
  { label: "Dubai", timeZone: "Asia/Dubai" },
  { label: "London", timeZone: "Europe/London" },
  { label: "New York", timeZone: "America/New_York" },
  { label: "Singapore", timeZone: "Asia/Singapore" },
] as const;

/**
 * The time at `at` in `timeZone` as 24-hour "HH:MM". Built from the hour and minute parts only, so the server and the
 * browser produce the same text whatever their Intl data says about AM/PM spacing.
 */
export function clockTime(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const part = (type: "hour" | "minute") => parts.find((p) => p.type === type)?.value ?? "00";
  return `${part("hour")}:${part("minute")}`;
}

/** Milliseconds from `at` until the next whole minute, so a clock can tick when the minute changes. */
export function msToNextMinute(at: Date): number {
  return 60_000 - (at.getTime() % 60_000);
}
