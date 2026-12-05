// Which phone-alerts prompt the dashboard shows on this device (src/components/AlertsPrompt.tsx). Pure, so it can be
// tested without a browser: the component reads the browser and passes what it found.

/** What the dashboard shows: nothing, the ask to turn alerts on, how to unblock them, or the iPhone Home Screen step. */
export type AlertsPromptKind = "none" | "ask" | "blocked" | "iosInstall";

export interface AlertsPromptState {
  /** The server can send alerts: it has a VAPID public key. */
  serverReady: boolean;
  /** The browser has Notification, a service worker and PushManager. */
  supported: boolean;
  /** iPhone or iPad. */
  ios: boolean;
  /** Opened from the Home Screen (display-mode standalone, or navigator.standalone on iOS). */
  standalone: boolean;
  permission: "default" | "granted" | "denied";
  /** This browser already has a push subscription. */
  subscribed: boolean;
  /** The host pressed Not now earlier in this browser session. */
  snoozed: boolean;
}

export function alertsPromptFor(s: AlertsPromptState): AlertsPromptKind {
  if (!s.serverReady || s.snoozed) return "none";
  // iPhone and iPad only allow alerts for a site opened from the Home Screen; Safari in a tab has no PushManager.
  if (s.ios && !s.standalone) return "iosInstall";
  if (!s.supported) return "none";
  if (s.permission === "denied") return "blocked";
  if (s.permission === "granted" && s.subscribed) return "none";
  return "ask";
}

/** iPhone, iPad or iPod; iPadOS Safari says "Macintosh" but has a touch screen. */
export function isIos(userAgent: string, platform: string, maxTouchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1);
}

/** Which steps to show for turning notifications back on after they were blocked. */
export type BlockedHelp = "iphone" | "android" | "safariMac" | "chromium" | "other";

export function blockedHelpFor(userAgent: string, ios: boolean): BlockedHelp {
  if (ios) return "iphone";
  if (/Android/.test(userAgent)) return /Chrome\//.test(userAgent) && !/Firefox|SamsungBrowser|OPR\//.test(userAgent) ? "android" : "other";
  if (/Firefox\/|OPR\//.test(userAgent)) return "other";
  if (/Edg\/|Chrome\//.test(userAgent)) return "chromium";
  if (/Mac OS X/.test(userAgent) && /Safari\//.test(userAgent)) return "safariMac";
  return "other";
}
