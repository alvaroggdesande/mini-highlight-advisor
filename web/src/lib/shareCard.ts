import type { TFunction } from "i18next";
import type { PaintColor, StepImageDto } from "../api/types";
import type { Book } from "../store/projectStore";
import { ctx2d } from "./cutout";
import { validHex } from "./color";

export const CARD_W = 1080, CARD_H = 1350;
const PAD = 44, GAP = 16, INNER = CARD_W - 2 * PAD;
export const PHOTO_W = (INNER - GAP) / 2;
export const FOOTER_Y = 1255;
const LIST_BOTTOM = FOOTER_Y - 28, LIST_GAP = 28, COL_GAP = 26;
const HEAD = 34, LINE = 27, ROW_GAP = 20, STRIP = 40, SWATCH = 30;
const MIN_PHOTO = 440;
const APP = "Mini Highlight Advisor", LINK = "mini-highlight-advisor.onrender.com";
const FONT = "system-ui, 'Segoe UI', Roboto, sans-serif";

export interface CardPaint { hex: string; name: string; code: string }
export interface CardPart { name: string; paints: CardPaint[] }

function cardPaint(p: Pick<PaintColor, "hex" | "name" | "code">): CardPaint {
  const hex = validHex(p.hex) ?? "#808080";
  const name = p.name && p.name !== "custom" ? p.name : hex.toUpperCase();
  return { hex, name, code: p.code && p.code !== name ? p.code : "" };   // Citadel codes repeat the name
}

/** The parts shown in the preview, with their paints. */
export function cardParts(book: Book, t: TFunction): CardPart[] {
  const { surface, palette } = book.whole;
  const whole = surface && surface !== "other" ? t(`surfaces.${surface}`) : t("region.whole_mini");
  return [
    { name: whole, paints: palette.map(cardPaint) },
    ...book.drawn.filter((r) => !r.blank && r.rings.length > 0)
      .map((r) => ({ name: r.name, paints: r.palette.map(cardPaint) })),
  ];
}

/** The light's paints, in painting order; nothing when the light misses the mini. */
export function oslPart(steps: StepImageDto[], t: TFunction): CardPart[] {
  const paints = steps.flatMap((s) => (s.paint_hex
    ? [cardPaint({ hex: s.paint_hex, name: s.paint_name ?? "", code: s.paint_code ?? undefined })] : []));
  return paints.length ? [{ name: t("osl.part"), paints }] : [];
}

export interface CardLayout {
  photoY: number; photoH: number;
  mode: "names" | "strips"; scale: number; cols: number; colW: number;
  listY: number; rowYs: number[]; listBottom: number;
  shown: number; hidden: number;
}
/** Width of a text at a font size, in pixels. */
export type Measure = (text: string, px: number) => number;

/** Biggest readable text that fits; colour strips when the names would squeeze the photos. */
export function layoutCard(
  { title, aspect, parts }: { title: string; aspect: number; parts: CardPart[] }, measure: Measure,
): CardLayout {
  const photoY = title.trim() ? 130 : PAD;
  const room = LIST_BOTTOM - photoY - LIST_GAP;
  const natural = PHOTO_W / aspect;
  const minPhoto = Math.min(natural, MIN_PHOTO);
  const n = parts.length;

  const build = (mode: CardLayout["mode"], scale: number, cols: number, heights: number[], shown: number): CardLayout => {
    const listH = heights.reduce((a, b) => a + b, 0) + ROW_GAP * scale * (heights.length - 1);
    const photoH = Math.min(natural, room - listH);
    const listY = photoY + photoH + LIST_GAP + (room - listH - photoH) / 3;
    let y = listY;
    const rowYs = heights.map((h) => { const at = y; y += h + ROW_GAP * scale; return at; });
    return { photoY, photoH, mode, scale, cols, colW: (INNER - COL_GAP * (cols - 1)) / cols,
             listY, rowYs, listBottom: listY + listH, shown, hidden: n - shown };
  };

  let cutNames: CardLayout | null = null;
  for (let s = 16; s >= 10; s--) {
    const scale = s / 10;
    for (const cols of n >= 3 ? [3, 2] : [n]) {
      const heights: number[] = [];
      for (let i = 0; i < n; i += cols) {
        heights.push((HEAD + LINE * Math.max(...parts.slice(i, i + cols).map((p) => p.paints.length))) * scale);
      }
      const layout = build("names", scale, cols, heights, n);
      if (layout.photoH < (scale > 1 ? Math.min(natural, 540) : minPhoto)) continue;
      const fits = parts.every((p) => measure(p.name, 23 * scale) <= layout.colW && p.paints.every((q) =>
        SWATCH * scale + measure(`${q.name}  ${q.code}`, 18.5 * scale) <= layout.colW));
      if (fits) return layout;
      if (scale === 1) cutNames ??= layout;
    }
  }
  if (cutNames) return cutNames;   // no arrangement fits the longest name: cut it with "…"
  const cols = 3, rowH = HEAD + STRIP;
  const maxRows = Math.floor((room - minPhoto + ROW_GAP) / (rowH + ROW_GAP));
  const rows = Math.min(maxRows, Math.ceil(n / cols));
  const shown = n > rows * cols ? rows * cols - 1 : n;   // the last cell says how many are missing
  return build("strips", 1, cols, Array(rows).fill(rowH), shown);
}

export interface CardInput {
  title: string; parts: CardPart[];
  photo: HTMLCanvasElement; plan: HTMLImageElement;
  crop: [number, number, number, number];
  labels: { bare: string; plan: string; madeWith: string; more: (n: number) => string };
}

export function drawCard(canvas: HTMLCanvasElement, input: CardInput) {
  const { title, parts, photo, plan, crop: [y0, y1, x0, x1], labels } = input;
  canvas.width = CARD_W; canvas.height = CARD_H;
  const c = ctx2d(canvas);
  const font = (px: number, weight = 400) => { c.font = `${weight} ${px}px ${FONT}`; };
  const cut = (text: string, max: number) => {
    if (c.measureText(text).width <= max) return text;
    const chars = Array.from(text);
    while (chars.length && c.measureText(`${chars.join("")}…`).width > max) chars.pop();
    return `${chars.join("").trimEnd()}…`;
  };
  const cw = x1 - x0, ch = y1 - y0;
  const l = layoutCard({ title, aspect: cw / ch, parts }, (text, px) => { font(px, 600); return c.measureText(text).width; });

  c.fillStyle = "#1b1a20"; c.fillRect(0, 0, CARD_W, CARD_H);
  c.textBaseline = "middle"; c.fillStyle = "#f1eff6";
  if (title.trim()) { font(46, 650); c.fillText(cut(title.trim(), INNER), PAD, 80); }

  const k = Math.min(PHOTO_W / cw, l.photoH / ch), w = cw * k, h = ch * k;
  c.imageSmoothingQuality = "high";
  [labels.bare, labels.plan].forEach((label, i) => {
    const x = PAD + i * (PHOTO_W + GAP);
    c.save();
    c.beginPath(); c.roundRect(x, l.photoY, PHOTO_W, l.photoH, 10); c.clip();
    c.fillStyle = "#000"; c.fillRect(x, l.photoY, PHOTO_W, l.photoH);
    const dx = x + (PHOTO_W - w) / 2, dy = l.photoY + (l.photoH - h) / 2;
    if (i === 0) c.drawImage(photo, x0, y0, cw, ch, dx, dy, w, h);
    else c.drawImage(plan, dx, dy, w, h);
    font(22);
    c.fillStyle = "rgba(0, 0, 0, 0.65)";
    c.beginPath(); c.roundRect(x + 12, l.photoY + 12, c.measureText(label).width + 28, 38, 19); c.fill();
    c.fillStyle = "#fff"; c.fillText(label, x + 26, l.photoY + 31);
    c.restore();
  });

  const s = l.scale;
  parts.slice(0, l.shown).forEach((part, i) => {
    const x = PAD + (i % l.cols) * (l.colW + COL_GAP), y = l.rowYs[Math.floor(i / l.cols)];
    c.fillStyle = "#f1eff6"; font(23 * s, 650);
    c.fillText(cut(part.name, l.colW), x, y + 14 * s);
    if (l.mode === "strips") {
      c.save(); c.beginPath(); c.roundRect(x, y + HEAD, l.colW, STRIP, 8); c.clip();
      const step = l.colW / part.paints.length;
      part.paints.forEach((p, j) => { c.fillStyle = p.hex; c.fillRect(x + j * step, y + HEAD, step + 1, STRIP); });
      c.restore();
      return;
    }
    part.paints.forEach((p, j) => {
      const cy = y + (HEAD + LINE * (j + 0.5)) * s;
      c.beginPath(); c.arc(x + 10 * s, cy, 9.5 * s, 0, Math.PI * 2);
      c.fillStyle = p.hex; c.fill();
      c.strokeStyle = "rgba(255, 255, 255, 0.25)"; c.lineWidth = 1; c.stroke();
      font(18.5 * s);
      const code = p.code ? c.measureText(`  ${p.code}`).width : 0;
      const name = cut(p.name, l.colW - SWATCH * s - code);
      c.fillStyle = "#f1eff6"; c.fillText(name, x + SWATCH * s, cy);
      if (p.code) {
        const nx = x + SWATCH * s + c.measureText(name).width;
        c.fillStyle = "#9a93ad"; c.fillText(`  ${p.code}`, nx, cy);
      }
    });
  });
  if (l.hidden > 0) {
    font(23); c.fillStyle = "#b9b2cc";
    c.fillText(labels.more(l.hidden), PAD + (l.cols - 1) * (l.colW + COL_GAP), l.rowYs[l.rowYs.length - 1] + HEAD + STRIP / 2);
  }

  c.fillStyle = "#444"; c.fillRect(PAD, FOOTER_Y, INNER, 1);
  font(24); c.fillStyle = "#b9b2cc";
  const made = `${labels.madeWith} `, madeW = c.measureText(made).width;
  c.fillText(made, PAD, FOOTER_Y + 40);
  c.textAlign = "right"; c.fillText(LINK, CARD_W - PAD, FOOTER_Y + 40); c.textAlign = "left";
  font(24, 650); c.fillStyle = "#fff"; c.fillText(APP, PAD + madeW, FOOTER_Y + 40);
}

export function cardFileName(title: string): string {
  const slug = title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
  return `${slug || "mini"}-highlight-plan.png`;
}
