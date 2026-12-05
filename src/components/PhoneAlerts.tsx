"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { sendTestPushAlert, turnOffPushAlerts, turnOnPushAlerts, type PushActionResult } from "@/app/dashboard/settings/push-actions";
import { currentSubscription, deviceName, needsInstall, pushSupported, turnOnThisDevice } from "./pushDevice";

// The Settings card's controls for phone alerts on this one device. The server keeps one row per device
// (src/lib/push); this asks the browser for permission and a push address, and hands it over.

export interface PhoneAlertsLabels {
  unsupported: string; installFirst: string; blocked: string; on: string; devices: string;
  turnOn: string; turnOff: string; test: string; testSent: string; error: string;
}

type State = "checking" | "unsupported" | "install" | "blocked" | "off" | "on";

export function PhoneAlerts({ publicKey, initialDevices, labels }: { publicKey: string; initialDevices: number; labels: PhoneAlertsLabels }) {
  const [state, setState] = useState<State>("checking");
  const [devices, setDevices] = useState(initialDevices);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!pushSupported()) {
        if (!cancelled) setState(needsInstall() ? "install" : "unsupported");
        return;
      }
      if (Notification.permission === "denied") { if (!cancelled) setState("blocked"); return; }
      const sub = await currentSubscription();
      if (cancelled) return;
      setState(sub && Notification.permission === "granted" ? "on" : "off");
      // Already on here: save it again, in case the server dropped it or the push address changed.
      if (sub && Notification.permission === "granted") {
        const res = await turnOnPushAlerts(sub.toJSON(), deviceName());
        if (!cancelled && res.ok) setDevices(res.devices);
      }
    })().catch(() => { if (!cancelled) setState("unsupported"); });
    return () => { cancelled = true; };
  }, []);

  const done = (res: PushActionResult, okText?: string) => {
    if (res.ok) { setDevices(res.devices); setNote(okText ? { ok: true, text: okText } : null); }
    else setNote({ ok: false, text: labels.error });
  };

  const turnOn = async () => {
    setBusy(true); setNote(null);
    try {
      const res = await turnOnThisDevice(publicKey);
      if (res.ok) { setState("on"); setDevices(res.devices); }
      else if (res.reason === "denied") setState("blocked");
      else if (res.reason === "failed") setNote({ ok: false, text: labels.error });
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setBusy(true); setNote(null);
    try {
      const sub = await currentSubscription();
      if (sub) await sub.unsubscribe();
      done(await turnOffPushAlerts(sub?.endpoint ?? ""));
      setState("off");
    } catch {
      setNote({ ok: false, text: labels.error });
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true); setNote(null);
    try { done(await sendTestPushAlert(), labels.testSent); } catch { setNote({ ok: false, text: labels.error }); } finally { setBusy(false); }
  };

  if (state === "checking") return null;
  if (state === "unsupported") return <p className="mt-3 text-sm text-text">{labels.unsupported}</p>;
  if (state === "install") return <p className="mt-3 text-sm text-text">{labels.installFirst}</p>;
  if (state === "blocked") return <p className="mt-3 text-sm text-text">{labels.blocked}</p>;
  return (
    <div className="mt-4">
      {state === "on" && <p className="text-sm text-success">{labels.on}</p>}
      {devices > 0 && <p className="mt-1 text-sm text-text-muted">{labels.devices.replace("{n}", String(devices))}</p>}
      <div className="mt-3 flex flex-wrap gap-3">
        {state === "on" ? (
          <>
            <Button onClick={test} loading={busy}>{labels.test}</Button>
            <Button variant="secondary" onClick={turnOff} disabled={busy}>{labels.turnOff}</Button>
          </>
        ) : (
          <Button onClick={turnOn} loading={busy}>{labels.turnOn}</Button>
        )}
      </div>
      {note && <p role={note.ok ? "status" : "alert"} className={`mt-2 text-sm ${note.ok ? "text-success" : "text-danger"}`}>{note.text}</p>}
    </div>
  );
}
