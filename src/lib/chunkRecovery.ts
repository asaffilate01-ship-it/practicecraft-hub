const RECOVERY_KEY = "taxlounge-chunk-recovery";
const RETRY_WINDOW_MS = 60_000;
let lastAttempt = 0;

export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk [\w-]+ failed|error loading dynamically imported module/i.test(message);
}

/** One retry per tab per minute, even when session storage is disabled. */
export function claimChunkRecovery(storage: Pick<Storage, "getItem" | "setItem"> | undefined, now = Date.now()): boolean {
  let previous = lastAttempt;
  try {
    previous = Math.max(previous, Number(storage?.getItem(RECOVERY_KEY)) || 0);
  } catch { /* Private browsing can deny storage access. */ }
  if (now - previous < RETRY_WINDOW_MS) return false;
  lastAttempt = now;
  try { storage?.setItem(RECOVERY_KEY, String(now)); } catch { /* The in-memory guard remains active. */ }
  return true;
}

export async function recoverChunkLoad(error: unknown): Promise<boolean> {
  if (!isChunkLoadError(error) || !navigator.onLine) return false;
  let storage: Storage | undefined;
  try { storage = window.sessionStorage; } catch { /* Storage is optional. */ }
  if (!claimChunkRecovery(storage)) return false;
  // Retire only this app's worker and static caches, never auth storage or other apps.
  const cleanup = async () => {
    if ("serviceWorker" in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.filter(r => r.scope === `${window.location.origin}/`).map(r => r.unregister()));
    }
    if ("caches" in window) {
      const names = await window.caches.keys();
      await Promise.all(names.filter(name => name === "taxlounge-route-modules" || name.startsWith(`workbox-precache-v2-${window.location.origin}/`)).map(name => window.caches.delete(name)));
    }
  };
  // A stalled worker must not prevent recovery.
  await Promise.race([cleanup().catch(() => undefined), new Promise(resolve => setTimeout(resolve, 2000))]);
  window.location.reload();
  return true;
}

export function installChunkRecovery(): void {
  window.addEventListener("vite:preloadError", event => {
    const error = (event as Event & { payload?: unknown }).payload;
    if (isChunkLoadError(error)) {
      // Keep the rejection visible to the error boundary if recovery cannot run.
      void recoverChunkLoad(error);
    }
  });
}