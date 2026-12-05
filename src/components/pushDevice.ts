// Phone alerts on this one browser: what it supports, its push subscription, and turning alerts on. Shared by the
// Settings card (PhoneAlerts.tsx) and the dashboard-wide prompt (AlertsPrompt.tsx). Browser-only: call from effects
// and click handlers, never while rendering on the server.

import { turnOnPushAlerts } from "@/app/dashboard/settings/push-actions";
import { isIos } from "@/lib/push/prompt";

/** The VAPID public key as the bytes pushManager.subscribe wants. */
function keyBytes(base64url: string): Uint8Array {
  const raw = atob(base64url.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64url.length / 4) * 4, "="));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** "Chrome on Android": enough for the host to tell their devices apart. Never sent anywhere but our own server. */
export function deviceName(): string {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser"; // i18n-ignore: not copy
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad|iPod/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : ""; // i18n-ignore: not copy
  return os ? `${browser} on ${os}` : browser; // i18n-ignore: not copy
}

export function iosDevice(): boolean {
  return isIos(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
}

/** Opened from the Home Screen or as an installed app. */
export function runningStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** iPhone and iPad only allow alerts for a site added to the Home Screen and opened from there. */
export function needsInstall(): boolean {
  return iosDevice() && !runningStandalone();
}

/** The browser can do web push at all. */
export function pushSupported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window; // i18n-ignore: not copy
}

export async function registration(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register("/sw.js");
  return navigator.serviceWorker.ready;
}

/** This browser's push subscription, if it has one. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  return (await registration()).pushManager.getSubscription();
}

export type TurnOnResult = { ok: true; devices: number } | { ok: false; reason: "denied" | "dismissed" | "failed" };

/**
 * Asks for permission and subscribes this browser. Call it straight from a click: some browsers only show the
 * permission question during the tap that asked for it.
 */
export async function turnOnThisDevice(publicKey: string): Promise<TurnOnResult> {
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return { ok: false, reason: permission === "denied" ? "denied" : "dismissed" };
    const reg = await registration();
    // A subscription made with an older key can't be reused: drop it and make a new one.
    const old = await reg.pushManager.getSubscription();
    if (old) await old.unsubscribe();
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) as BufferSource });
    const res = await turnOnPushAlerts(sub.toJSON(), deviceName());
    if (res.ok) return { ok: true, devices: res.devices };
    await sub.unsubscribe();
    return { ok: false, reason: "failed" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
