/** Which step you were on, per photo and part, kept across reloads: a phone
 *  browser often drops the page while you paint. */
const key = (photoId: string, region: string) => `paintAlong:${photoId}:${region}`;

export function loadStep(photoId: string, region: string): number {
  try {
    const n = Number(localStorage.getItem(key(photoId, region)));
    return Number.isInteger(n) && n > 0 ? n : 0;
  } catch { return 0; }
}

export function saveStep(photoId: string, region: string, step: number): void {
  try { localStorage.setItem(key(photoId, region), String(step)); } catch { /* storage blocked or full */ }
}
