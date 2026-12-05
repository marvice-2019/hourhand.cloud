// One banner prompt at a time at the top of the dashboard: while the phone-alerts prompt (AlertsPrompt.tsx) is up,
// the install-app prompt (PwaInstall.tsx) waits. A tiny store both read with useSyncExternalStore.

let alertsShowing = false;
const listeners: Set<() => void> = new Set();

export function setAlertsPromptShowing(showing: boolean): void {
  if (showing === alertsShowing) return;
  alertsShowing = showing;
  for (const l of listeners) l();
}

export const alertsPromptSlot = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  showing: (): boolean => alertsShowing,
  /** Nothing shows on the server or during hydration. */
  showingOnServer: (): boolean => false,
};
