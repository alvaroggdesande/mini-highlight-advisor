// Anonymous visit counts (GoatCounter: no cookies, no personal data). The script tag is in
// index.html; it skips localhost, and an ad blocker may stop it, so nothing here may fail.
type Counter = { count?: (hit: { path: string; title: string; event: boolean }) => void };

const sent = new Set<string>();

/** Count that this visitor got this far, once per visit. */
export function track(step: string): void {
  const counter = (window as { goatcounter?: Counter }).goatcounter;
  if (sent.has(step) || !counter?.count) return;
  sent.add(step);
  try { counter.count({ path: `app: ${step}`, title: step, event: true }); }
  catch (e) { console.warn("visit not counted", e); }
}
