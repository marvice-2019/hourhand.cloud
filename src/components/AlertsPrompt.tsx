"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Button } from "./ui/Button";
import { useHostI18n } from "./HostI18nProvider";
import type { HostKey } from "@/lib/i18n/host";
import { alertsPromptFor, blockedHelpFor, type AlertsPromptKind, type AlertsPromptState, type BlockedHelp } from "@/lib/push/prompt";
import { currentSubscription, iosDevice, pushSupported, runningStandalone, turnOnThisDevice } from "./pushDevice";
import { setAlertsPromptShowing } from "./promptSlot";

// Asks the host, at the top of every dashboard page, to turn on phone alerts on this device while they're off here:
// right after sign-up and sign-in, and on each later visit. Not now hides it for the rest of this browser session.
// The Settings card (PhoneAlerts.tsx) does the same job in full; both use pushDevice.ts.

const NOT_NOW = "hh-alerts-not-now";

function snoozed(): boolean {
  try {
    return sessionStorage.getItem(NOT_NOW) === "1";
  } catch {
    return false;
  }
}

function snooze(): void {
  try {
    sessionStorage.setItem(NOT_NOW, "1");
  } catch {}
}

const UNBLOCK: Record<BlockedHelp, HostKey> = {
  iphone: "push.unblockIphone",
  android: "push.unblockAndroid",
  safariMac: "push.unblockSafariMac",
  chromium: "push.unblockChromium",
  other: "push.unblockOther",
};

type View = AlertsPromptKind | "on";

export function AlertsPrompt({ publicKey }: { publicKey: string }) {
  const { t } = useHostI18n();
  // "none" on the server and during hydration: what to show depends on this browser.
  const [view, setView] = useState<View>("none");
  const [help, setHelp] = useState<BlockedHelp>("other");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // On Settings the Phone alerts card does this job; two controls for one thing would disagree until a reload.
  const onSettings = usePathname() === "/dashboard/settings";

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ios = iosDevice();
      const supported = pushSupported();
      const state: AlertsPromptState = {
        serverReady: true, supported, ios, standalone: runningStandalone(),
        permission: supported ? Notification.permission : "default", subscribed: false, snoozed: snoozed(),
      };
      // Only a browser that already allowed alerts can be on; only then is it worth starting the service worker.
      if (state.permission === "granted" && alertsPromptFor(state) === "ask") state.subscribed = (await currentSubscription()) !== null;
      if (cancelled) return;
      setHelp(blockedHelpFor(navigator.userAgent, ios));
      setView(alertsPromptFor(state));
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Tell PwaInstall to wait while this is up.
  useEffect(() => {
    setAlertsPromptShowing(view !== "none" && !onSettings);
    return () => setAlertsPromptShowing(false);
  }, [view, onSettings]);

  if (view === "none" || onSettings) return null;

  const notNow = () => {
    snooze();
    setView("none");
  };

  const turnOn = async () => {
    setBusy(true);
    setFailed(false);
    const res = await turnOnThisDevice(publicKey);
    setBusy(false);
    if (res.ok) setView("on");
    else if (res.reason === "denied") setView("blocked");
    else if (res.reason === "failed") setFailed(true);
  };

  return (
    <section aria-label={t("push.title")} className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-4 py-2 text-sm text-text lg:px-8">
      <p aria-live="polite" className={view === "on" ? "text-success" : undefined}>
        {view === "ask" && t("push.promptAsk")}
        {view === "on" && t("push.promptOn")}
        {view === "iosInstall" && t("push.promptIos")}
        {view === "blocked" && <>{t("push.promptBlocked")} {t(UNBLOCK[help])}</>}
      </p>
      <span className="flex flex-wrap gap-2">
        {view === "ask" && <Button size="sm" onClick={turnOn} loading={busy}>{t("push.promptTurnOn")}</Button>}
        {(view === "ask" || view === "iosInstall") && <Button variant="ghost" size="sm" onClick={notNow} disabled={busy}>{t("push.promptNotNow")}</Button>}
        {view === "blocked" && <Button variant="ghost" size="sm" onClick={notNow}>{t("nav.dismiss")}</Button>}
        {view === "on" && <Button variant="ghost" size="sm" onClick={() => setView("none")}>{t("nav.dismiss")}</Button>}
      </span>
      {failed && <p role="alert" className="w-full text-danger">{t("push.error")}</p>}
    </section>
  );
}
