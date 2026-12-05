import { describe, expect, it } from "vitest";
import { alertsPromptFor, blockedHelpFor, isIos, type AlertsPromptState } from "./prompt";

const base: AlertsPromptState = { serverReady: true, supported: true, ios: false, standalone: false, permission: "default", subscribed: false, snoozed: false };
const at = (over: Partial<AlertsPromptState>) => alertsPromptFor({ ...base, ...over });

describe("alertsPromptFor", () => {
  it("asks a host whose alerts are off on this device", () => {
    expect(at({})).toBe("ask");
    // Allowed before but not subscribed (the server dropped it, or it was turned off in Settings): ask again.
    expect(at({ permission: "granted" })).toBe("ask");
  });

  it("shows nothing once alerts are on here", () => {
    expect(at({ permission: "granted", subscribed: true })).toBe("none");
  });

  it("shows nothing after Not now, for the rest of the session", () => {
    expect(at({ snoozed: true })).toBe("none");
    expect(at({ snoozed: true, permission: "denied" })).toBe("none");
    expect(at({ snoozed: true, ios: true })).toBe("none");
  });

  it("shows nothing when the server can't send alerts", () => {
    expect(at({ serverReady: false })).toBe("none");
    expect(at({ serverReady: false, ios: true })).toBe("none");
  });

  it("shows nothing in a browser without web push", () => {
    expect(at({ supported: false })).toBe("none");
  });

  it("explains how to unblock when the browser won't ask again", () => {
    expect(at({ permission: "denied" })).toBe("blocked");
    expect(at({ permission: "denied", subscribed: true })).toBe("blocked");
  });

  it("sends iPhone and iPad hosts to the Home Screen first", () => {
    expect(at({ ios: true, supported: false })).toBe("iosInstall");
    expect(at({ ios: true, supported: true })).toBe("iosInstall");
    // Opened from the Home Screen: the normal ask, or nothing on an iOS too old for web push.
    expect(at({ ios: true, standalone: true })).toBe("ask");
    expect(at({ ios: true, standalone: true, supported: false })).toBe("none");
    expect(at({ ios: true, standalone: true, permission: "denied" })).toBe("blocked");
  });
});

const UA = {
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
  safariMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
  chromeMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  edgeWin: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0",
  androidChrome: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36",
  samsung: "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/24.0 Chrome/117.0.0.0 Mobile Safari/537.36",
  firefox: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0",
};

describe("isIos", () => {
  it("knows iPhone, and iPad that calls itself a Mac", () => {
    expect(isIos(UA.iphone, "iPhone", 5)).toBe(true);
    expect(isIos(UA.ipad, "MacIntel", 5)).toBe(true);
    expect(isIos(UA.safariMac, "MacIntel", 0)).toBe(false);
    expect(isIos(UA.androidChrome, "Linux armv8l", 5)).toBe(false);
  });
});

describe("blockedHelpFor", () => {
  it("picks the steps for the host's browser", () => {
    expect(blockedHelpFor(UA.iphone, true)).toBe("iphone");
    expect(blockedHelpFor(UA.ipad, true)).toBe("iphone");
    expect(blockedHelpFor(UA.androidChrome, false)).toBe("android");
    expect(blockedHelpFor(UA.chromeMac, false)).toBe("chromium");
    expect(blockedHelpFor(UA.edgeWin, false)).toBe("chromium");
    expect(blockedHelpFor(UA.safariMac, false)).toBe("safariMac");
    expect(blockedHelpFor(UA.samsung, false)).toBe("other");
    expect(blockedHelpFor(UA.firefox, false)).toBe("other");
  });
});
