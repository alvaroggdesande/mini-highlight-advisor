import { useEffect } from "react";

/** Keep the screen on while mounted: at the desk your hands hold a brush, not the
 *  phone. The browser drops the lock when the page is hidden, so take it again on
 *  return. Unsupported or refused (e.g. battery saver) = the screen just dims. */
export function useWakeLock() {
  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let done = false;

    async function acquire() {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (done) next.release().catch(() => {});
        else lock = next;
      } catch { /* refused */ }
    }
    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      done = true;
      document.removeEventListener("visibilitychange", acquire);
      lock?.release().catch(() => {});
    };
  }, []);
}
