type Lab = [number, number, number];

const toLinear = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const f = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);

function lab(r: number, g: number, b: number): Lab {
  const [R, G, B] = [toLinear(r), toLinear(g), toLinear(b)];
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.9505);
  const y = f(0.2126 * R + 0.7152 * G + 0.0722 * B);
  const z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const chroma = (c: Lab) => Math.hypot(c[1], c[2]);
/** Lightness counts half: a lit and a shaded part of one cloak are the same colour to a painter. */
const distance = (a: Lab, b: Lab) => Math.hypot((a[0] - b[0]) / 2, a[1] - b[1], a[2] - b[2]);

export const toHex = (rgb: number[]) =>
  `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

const SMALLEST = 0.002;   // share of the picture below which a colour is noise
const GROUPS = 16, ROUNDS = 8, APART = 15;

interface Bin { rgb: number[]; lab: Lab; n: number }

/** The main colours of a picture (RGBA pixels), most important first. */
export function mainColours(rgba: Uint8ClampedArray, max = 6): string[] {
  const table = new Map<number, number[]>();   // colour cell -> [r, g, b, count]
  let total = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    total++;
    const key = ((rgba[i] >> 4) << 8) | ((rgba[i + 1] >> 4) << 4) | (rgba[i + 2] >> 4);
    const cell = table.get(key) ?? [0, 0, 0, 0];
    for (let c = 0; c < 3; c++) cell[c] += rgba[i + c];
    cell[3]++;
    table.set(key, cell);
  }
  if (!total) return [];
  const bins: Bin[] = [...table.values()].map(([r, g, b, n]) => {
    const rgb = [r / n, g / n, b / n];
    return { rgb, lab: lab(rgb[0], rgb[1], rgb[2]), n };
  }).sort((a, b) => b.n - a.n);

  // Start from colours far from each other, then let each group settle on its middle.
  const seeds = bins.filter((b) => b.n >= total * SMALLEST / 4);
  let centres: Lab[] = [bins[0].lab];
  while (centres.length < GROUPS) {
    let far: Bin | null = null, gap = APART / 2;
    for (const b of seeds) {
      const d = Math.min(...centres.map((c) => distance(b.lab, c)));
      if (d > gap) { gap = d; far = b; }
    }
    if (!far) break;
    centres.push(far.lab);
  }
  let groups: Bin[][] = [];
  for (let round = 0; round < ROUNDS; round++) {
    groups = centres.map(() => []);
    for (const b of bins) {
      let best = 0;
      for (let k = 1; k < centres.length; k++) if (distance(b.lab, centres[k]) < distance(b.lab, centres[best])) best = k;
      groups[best].push(b);
    }
    groups = groups.filter((g) => g.length);
    centres = groups.map((g) => {
      const n = g.reduce((a, b) => a + b.n, 0);
      return [0, 1, 2].map((c) => g.reduce((a, b) => a + b.lab[c] * b.n, 0) / n) as Lab;
    });
  }

  const found = groups.map((g) => {
    const n = g.reduce((a, b) => a + b.n, 0);
    // The stronger half speaks for the group; averaging in shadows and glare makes it dull.
    const strong = g.slice().sort((a, b) => chroma(b.lab) - chroma(a.lab));
    const rgb = [0, 0, 0];
    let used = 0;
    for (const b of strong) {
      if (used >= n / 2) break;
      for (let c = 0; c < 3; c++) rgb[c] += b.rgb[c] * b.n;
      used += b.n;
    }
    const mean = rgb.map((v) => v / used), l = lab(mean[0], mean[1], mean[2]);
    return { rgb: mean, lab: l, share: n / total, score: Math.sqrt(n / total) * (0.4 + chroma(l) / 50) };
  }).filter((c) => c.share >= SMALLEST).sort((a, b) => b.score - a.score);

  const picked: typeof found = [];
  for (const c of found) {
    if (picked.length === max) break;
    if (picked.every((p) => distance(p.lab, c.lab) >= APART)) picked.push(c);
  }
  return picked.map((c) => toHex(c.rgb));
}

/** Average colour of a small patch, so one odd pixel does not decide. Null on see-through parts. */
export function patchColour(rgba: Uint8ClampedArray): string | null {
  const sum = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    for (let c = 0; c < 3; c++) sum[c] += rgba[i + c];
    n++;
  }
  return n ? toHex(sum.map((v) => v / n)) : null;
}
