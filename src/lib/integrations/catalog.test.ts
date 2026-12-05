// B37: the Integrations marketplace catalogue: what each app shows, where its button goes, and which card a return opens.
import { describe, expect, it } from "vitest";
import { APPS, appHref, appStatus, APP_IDS, detailFromParams, filterApps, type ConnectedFacts } from "./catalog";

const none: ConnectedFacts = { calendars: new Set(), zoom: false, razorpay: false, stripe: false, whatsappLink: false, whatsappNumber: false, aiKey: false, webhooks: 0, apiKeys: 0 };
const app = (id: string) => APPS.find((a) => a.id === id)!;

describe("integrations marketplace", () => {
  it("lists every app once", () => {
    expect(APPS.map((a) => a.id).sort()).toEqual([...APP_IDS].sort());
  });

  it("shows connected only for what the host actually connected, and never calls an unbuilt app available", () => {
    const f: ConnectedFacts = { ...none, calendars: new Set(["google"]), zoom: true, webhooks: 2 };
    expect(appStatus(app("google_calendar"), f)).toBe("connected");
    expect(appStatus(app("microsoft_calendar"), f)).toBe("available");
    expect(appStatus(app("zoom"), f)).toBe("connected");
    expect(appStatus(app("webhooks"), f)).toBe("connected");
    expect(appStatus(app("api"), f)).toBe("available");
    for (const id of ["hubspot", "salesforce", "instagram"]) expect(appStatus(app(id), { ...f, apiKeys: 3 })).toBe("soon");
  });

  it("sends each button to the app's own setup, and a coming-soon app to the request form", () => {
    expect(appHref(app("zoom"))).toBe("/dashboard/integrations?app=zoom");
    expect(appHref(app("google_calendar"))).toBe("/dashboard/calendars");
    expect(appHref(app("whatsapp_number"))).toBe("/dashboard/whatsapp");
    expect(appHref(app("hubspot"))).toBe("/dashboard/integrations?app=custom&want=hubspot#custom");
  });

  it("opens the card a setup flow comes back to, and ignores unknown or other-page apps", () => {
    expect(detailFromParams({})).toBeNull();
    expect(detailFromParams({ app: "stripe" })).toBe("stripe");
    expect(detailFromParams({ app: "google_calendar" })).toBeNull();
    expect(detailFromParams({ app: "hubspot" })).toBeNull();
    expect(detailFromParams({ app: "nope" })).toBeNull();
    expect(detailFromParams({ app: "custom" })).toBe("custom");
    expect(detailFromParams({ zoom_error: "denied" })).toBe("zoom");
    expect(detailFromParams({ stripe: "active" })).toBe("stripe");
    expect(detailFromParams({ connected: "1" })).toBe("razorpay");
    expect(detailFromParams({ whatsapp: "on" })).toBe("whatsapp_link");
    expect(detailFromParams({ ai: "saved" })).toBe("ai_key");
    expect(detailFromParams({ webhook: "added" })).toBe("webhooks");
    expect(detailFromParams({ apikey: "deleted" })).toBe("api");
    expect(detailFromParams({ request: "sent" })).toBe("custom");
  });

  it("filters by category and by words, ignoring an unknown category", () => {
    const words = (a: { id: string }) => a.id.replace(/_/g, " ");
    expect(filterApps(APPS, words, "payments").map((a) => a.id)).toEqual(["razorpay", "stripe"]);
    expect(filterApps(APPS, words, undefined, "CALENDAR").map((a) => a.id)).toEqual(["google_calendar", "microsoft_calendar", "icloud_calendar"]);
    expect(filterApps(APPS, words, "bogus")).toHaveLength(APPS.length);
    expect(filterApps(APPS, words, "video", "stripe")).toEqual([]);
  });
});
