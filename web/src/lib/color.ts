import type { PaintColor } from "../api/types";

export function validHex(value: string | undefined | null): string | null {
  if (!value) return null;
  const hex = value.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{3}$/.test(hex)) return `#${hex.split("").map((c) => c + c).join("")}`;
  if (/^[0-9a-f]{6}$/.test(hex)) return `#${hex}`;
  return null;
}

export function paletteHasValidHexes(palette: PaintColor[]): boolean {
  return palette.every((paint) => validHex(paint.hex));
}

/** CIE L* (0 black .. 100 white) of a hex colour; 0 for an invalid one. */
export function lightness(hex: string): number {
  const h = validHex(hex);
  if (!h) return 0;
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y;
}

/** Drops smaller than this are not visible at the desk, so they don't count. */
const LIGHTNESS_TOLERANCE = 1;

/** True when some layer is darker than the one below it. */
export function isRampOutOfOrder(palette: PaintColor[]): boolean {
  return palette.some((p, i) =>
    i > 0 && lightness(p.hex) < lightness(palette[i - 1].hex) - LIGHTNESS_TOLERANCE);
}

export function sortDarkToLight(palette: PaintColor[]): PaintColor[] {
  return palette.slice().sort((a, b) => lightness(a.hex) - lightness(b.hex));
}
