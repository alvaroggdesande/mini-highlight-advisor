import { describe, expect, it } from "vitest";
import { isTinyLoop, maskToRings } from "./regionMask";
import type { Pt } from "./geometry";

const W = 40, H = 40;
function mask(...rects: [number, number, number, number, number?][]): Uint8Array {
  const m = new Uint8Array(W * H);
  for (const [x0, y0, x1, y1, v = 1] of rects)
    for (let y = y0; y < y1; y++) m.fill(v, y * W + x0, y * W + x1);
  return m;
}
// Even-odd per ring, then union: what the server does.
function refill(rings: Pt[][]): Uint8Array {
  const m = new Uint8Array(W * H);
  for (const r of rings) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let inside = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j], py = y + 0.5;
      if (yi > py !== yj > py && x + 0.5 < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
    if (inside) m[y * W + x] = 1;
  }
  return m;
}

describe("maskToRings", () => {
  it("a square becomes its four corners", () => {
    const [ring, ...rest] = maskToRings(mask([5, 5, 20, 20]), W, H);
    expect(rest).toEqual([]);
    expect(ring).toHaveLength(4);
    expect(ring).toEqual(expect.arrayContaining([[5, 5], [20, 5], [20, 20], [5, 20]]));
  });
  it.each([
    ["a hole", mask([5, 5, 35, 35], [15, 15, 25, 25, 0])],
    ["two holes", mask([2, 2, 38, 38], [5, 5, 12, 12, 0], [20, 20, 30, 30, 0])],
    ["an island inside a hole", mask([2, 2, 38, 38], [8, 8, 32, 32, 0], [15, 15, 25, 25])],
    ["separate areas", mask([2, 2, 10, 10], [20, 20, 35, 35])],
    ["areas touching at a corner", mask([5, 5, 15, 15], [15, 15, 25, 25])],
    ["areas joined around an empty corner", mask([5, 5, 15, 15], [15, 15, 25, 25], [25, 5, 30, 25], [5, 2, 30, 5])],
    ["the whole photo", mask([0, 0, W, H])],
  ])("survives a save and reopen: %s", (_name, m) => {
    expect(refill(maskToRings(m, W, H))).toEqual(m);
  });
  it("a round shape is kept to within its edge pixels", () => {
    const m = new Uint8Array(W * H);
    let edge = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.hypot(x - 20, y - 20) < 14) m[y * W + x] = 1;
    const back = refill(maskToRings(m, W, H));
    for (let i = 0; i < m.length; i++) if (m[i] !== back[i]) edge++;
    expect(edge).toBeLessThan(45);   // circumference is ~88 px
  });
  it("drops crumbs, fills pinholes and handles an empty mask", () => {
    expect(maskToRings(mask([5, 5, 7, 7]), W, H)).toEqual([]);
    expect(refill(maskToRings(mask([5, 5, 30, 30], [10, 10, 12, 12, 0]), W, H))).toEqual(mask([5, 5, 30, 30]));
    expect(maskToRings(mask(), W, H)).toEqual([]);
  });
});

it("isTinyLoop catches slips but not small deliberate loops", () => {
  expect(isTinyLoop([[1, 1], [50, 50]], 1000, 1000)).toBe(true);
  expect(isTinyLoop([[1, 1], [4, 1], [4, 4]], 1000, 1000)).toBe(true);
  expect(isTinyLoop([[0, 0], [20, 0], [20, 20], [0, 20]], 1000, 1000)).toBe(false);
});
