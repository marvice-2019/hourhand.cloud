import { describe, expect, it } from "vitest";
import { queryWords, searchArticles, type Searchable } from "./search";

const article = (id: string, title: string, text = "", keywords: string[] = []): Searchable => ({ id, order: 10, title, description: "", keywords, headings: [], text });

describe("help search", () => {
  const all = [
    article("calendars/connect-google", "Connect Google Calendar", "Busy times are read every few minutes.", ["gmail"]),
    article("calendars/sync-light", "The sync light", "When Google Calendar can't be checked your page pauses."),
    article("payments/refunds", "Refunds", "Money goes back to the guest."),
  ];

  it("needs every word, and ranks title matches first", () => {
    expect(searchArticles(all, "google calendar").map((a) => a.id)).toEqual(["calendars/connect-google", "calendars/sync-light"]);
    expect(searchArticles(all, "google refunds")).toEqual([]);
  });

  it("matches keywords and word starts", () => {
    expect(searchArticles(all, "gmail").map((a) => a.id)).toEqual(["calendars/connect-google"]);
    expect(searchArticles(all, "refund").map((a) => a.id)).toEqual(["payments/refunds"]);
  });

  it("ignores empty and one-letter queries", () => {
    expect(searchArticles(all, "")).toEqual([]);
    expect(searchArticles(all, " a ! ")).toEqual([]);
    expect(queryWords("Google, google CALENDAR")).toEqual(["google", "calendar"]);
  });
});
