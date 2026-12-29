import { copyCanvas, ctx2d } from "./cutout";
import { decimate, type Pt } from "./geometry";

const EPSILON = 1;        // px a traced edge may move when simplified
const MIN_AREA = 9;       // px; smaller islands and holes are brush crumbs
const MIN_LOOP = 0.0001;  // share of the photo; a smaller loop is a slip

// Right, down, left, up.
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];

/** Positive for outer edges, negative for holes, as traced below. */
function signedArea(ring: Pt[]): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

function contains(ring: Pt[], [x, y]: Pt): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Walk every edge between filled and empty pixels, keeping filled on the right. */
function trace(filled: Uint8Array, w: number, h: number): Pt[][] {
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && filled[y * w + x] > 0;
  const seen = new Uint8Array(w * h);   // top edges already walked; every loop has one
  const loops: Pt[][] = [];
  for (let sy = 0; sy < h; sy++) for (let sx = 0; sx < w; sx++) {
    if (seen[sy * w + sx] || !at(sx, sy) || at(sx, sy - 1)) continue;
    const loop: Pt[] = [];
    let x = sx, y = sy, d = 0;
    do {
      if (d === 0) seen[y * w + x] = 1;
      loop.push([x, y]);
      x += DX[d]; y += DY[d];
      const r = (d + 1) % 4;
      // The two pixels ahead of this corner, to the right and left of the heading.
      const cx = x + (DX[d] + DX[r] - 1) / 2, cy = y + (DY[d] + DY[r] - 1) / 2;
      if (!at(cx, cy)) d = r;
      else if (at(cx - DX[r], cy - DY[r])) d = (d + 3) % 4;
    } while (x !== sx || y !== sy || d !== 0);
    loops.push(loop);
  }
  return loops;
}

const simplify = (loop: Pt[]): Pt[] => decimate([...loop, loop[0]], EPSILON).slice(0, -1);

/** Join a hole to its outer ring by a zero-width cut: rings are plain filled polygons. */
function cutHole(outer: Pt[], hole: Pt[]): Pt[] {
  let best = Infinity, oi = 0, hi = 0;
  outer.forEach((o, i) => hole.forEach((p, j) => {
    const d = (o[0] - p[0]) ** 2 + (o[1] - p[1]) ** 2;
    if (d < best) { best = d; oi = i; hi = j; }
  }));
  return [...outer.slice(0, oi + 1), ...hole.slice(hi), ...hole.slice(0, hi + 1), ...outer.slice(oi)];
}

export function maskToRings(filled: Uint8Array, w: number, h: number): Pt[][] {
  const loops = trace(filled, w, h).map((loop) => ({ loop, area: signedArea(loop) }));
  const outers = loops.filter((l) => l.area >= MIN_AREA).sort((a, b) => a.area - b.area)
    .map((l) => ({ loop: l.loop, ring: simplify(l.loop) }))
    .filter((o) => o.ring.length >= 3);
  for (const { loop, area } of loops) {
    if (area > -MIN_AREA) continue;
    const hole = simplify(loop);
    // A hole's first top edge has the filled pixel under it: that pixel is in the owner.
    const inside: Pt = [loop[0][0] + 0.5, loop[0][1] + 0.5];
    const owner = outers.find((o) => contains(o.loop, inside));   // smallest first
    if (owner && hole.length >= 3) owner.ring = cutHole(owner.ring, hole);
  }
  return outers.map((o) => o.ring);
}

export const isTinyLoop = (loop: Pt[], w: number, h: number): boolean =>
  loop.length < 3 || Math.abs(signedArea(loop)) < MIN_LOOP * w * h;

function path(ctx: CanvasRenderingContext2D, ring: number[][], kx = 1, ky = 1) {
  ctx.beginPath();
  ring.forEach(([x, y], i) => (i ? ctx.lineTo(x * kx, y * ky) : ctx.moveTo(x * kx, y * ky)));
  ctx.closePath();
}

export function fillLoop(mask: HTMLCanvasElement, loop: Pt[]) {
  const ctx = ctx2d(mask);
  ctx.globalCompositeOperation = "source-over";
  path(ctx, loop);
  ctx.fill();
}

/** Rings in image pixels (srcW x srcH) drawn on a mask the size of `like`. */
export function ringsToMask(rings: number[][][], like: HTMLCanvasElement, srcW: number, srcH: number): HTMLCanvasElement {
  const mask = copyCanvas(like);
  const ctx = ctx2d(mask);
  ctx.clearRect(0, 0, mask.width, mask.height);
  for (const ring of rings) {
    path(ctx, ring, mask.width / srcW, mask.height / srcH);
    ctx.fill("evenodd");   // the server's fill rule
  }
  return mask;
}

export function canvasToRings(mask: HTMLCanvasElement, srcW: number, srcH: number): number[][][] {
  const { width: w, height: h } = mask;
  const { data } = ctx2d(mask).getImageData(0, 0, w, h);
  const filled = new Uint8Array(w * h);
  for (let i = 0; i < filled.length; i++) filled[i] = data[i * 4 + 3] >= 128 ? 1 : 0;
  return maskToRings(filled, w, h).map((ring) => ring.map(([x, y]) => [(x * srcW) / w, (y * srcH) / h]));
}

export function outline(ctx: CanvasRenderingContext2D, rings: number[][][], kx: number, ky: number, colour: string, width: number) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  for (const ring of rings) { path(ctx, ring, kx, ky); ctx.stroke(); }
}
