import { describe, expect, it } from "vitest";
import { clockTime, msToNextMinute, WORLD_CLOCKS } from "./clocks";

describe("clockTime", () => {
  const winter = new Date("2026-01-15T00:00:00Z");

  it("gives each city's 24-hour time", () => {
    expect(clockTime(winter, "Asia/Kolkata")).toBe("05:30");
    expect(clockTime(winter, "Asia/Dubai")).toBe("04:00");
    expect(clockTime(winter, "Europe/London")).toBe("00:00");
    expect(clockTime(winter, "America/New_York")).toBe("19:00");
    expect(clockTime(winter, "Asia/Singapore")).toBe("08:00");
  });

  it("follows daylight saving", () => {
    const summer = new Date("2026-07-01T12:05:00Z");
    expect(clockTime(summer, "Europe/London")).toBe("13:05");
    expect(clockTime(summer, "America/New_York")).toBe("08:05");
    expect(clockTime(summer, "Asia/Kolkata")).toBe("17:35");
  });

  it("works for every listed city", () => {
    for (const c of WORLD_CLOCKS) expect(clockTime(winter, c.timeZone)).toMatch(/^\d{2}:\d{2}$/);
  });
});

describe("msToNextMinute", () => {
  it("counts to the next whole minute", () => {
    expect(msToNextMinute(new Date("2026-01-15T10:20:30.250Z"))).toBe(29_750);
    expect(msToNextMinute(new Date("2026-01-15T10:20:00.000Z"))).toBe(60_000);
  });
});
