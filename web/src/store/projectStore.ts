import { create } from "zustand";
import type { Crop, PhotoResponse, SampleBook, Settings, Whole, PaintColor, QualityCheck, ProjectManifestDto } from "../api/types";
import { newId } from "../lib/id";
import { defaultCoverage } from "../lib/roles";
import i18next from "i18next";

/** Default label for the n-th angle, translated once i18n is initialised (main.tsx). */
const angleLabel = (n: number) =>
  i18next.isInitialized ? i18next.t("angles.default_label", { n }) : `Angle ${n}`;

export const DEFAULT_SETTINGS: Settings = {
  edge_hl: true, edge_extreme: false, edge_sens: 0.5, relief_cap: true, per_region_norm: false,
  smooth_preview: true,
};

export interface WholeState extends Whole {
  surface?: string;
  tone?: string;
  ramp_midtone?: string;
  ramp_variant?: string;
}

export interface DrawnRegion {
  id: string; name: string; rings: number[][][];
  palette: PaintColor[]; coverage: number[]; material: string; blank: boolean;
  surface?: string;
  tone?: string;
  ramp_midtone?: string;
  ramp_variant?: string;
}

export interface Scheme {
  id: string;
  name: string;
  palettes: { [regionId: string]: PaintColor[] };
  anchor_hex?: string;
}

export interface Book {
  whole: WholeState;
  drawn: DrawnRegion[];
  selected: number;
  hero_hex?: string;
  mood?: string;
  variant?: string;
  anchor_id?: string;   // runtime-only ★ "main colour goes here" region id; undefined = whole mini
  schemes: Scheme[];
}
export interface Angle {
  id: string; label: string;
  photoId?: string; width?: number; height?: number; qualityChecks: QualityCheck[];
  book: Book; settings: Settings;
  preview?: string; resultToken?: string; oslToken?: string; crop?: Crop; error?: string;
  analyzing?: boolean; analyzeNonce?: number;   // runtime-only, never persisted
}

interface State {
  activeAngle: number;
  angles: Angle[];
  projectName: string | null;
  slug: string | null;
  undoSnapshot: { angle: number; book: Book } | null;
  initFromPhoto(res: PhotoResponse, sample?: SampleBook): void;
  addAngle(res: PhotoResponse): void;
  switchAngle(i: number): void;
  renameAngle(i: number, label: string): void;
  removeAngle(i: number): void;
  setSelected(g: number): void;
  addRegion(rings: number[][][], name?: string): void;
  setRegionRings(id: string, rings: number[][][]): void;
  removeRegion(g: number): void;
  renameRegion(g: number, name: string): void;
  toggleBlank(g: number): void;
  setCoverage(cov: number[]): void;
  setBandCount(n: number): void;
  removeBand(i: number): void;
  setPreview(png: string, token: string, crop?: Crop, oslToken?: string | null): void;
  setError(msg?: string): void;
  setAnalyzing(on: boolean, angleId?: string): void;   // default: the active angle
  retryAnalyze(): void;
  setSurface(g: number, surface: string): void;
  setTone(g: number, tone: string): void;
  setMaterial(g: number, material: string): void;
  setHeroHex(hex: string): void;
  setMood(mood: string): void;
  setVariant(variant: string): void;
  setAnchor(id: string | undefined): void;
  setSettings(patch: Partial<Settings>): void;
  setRampState(g: number, midtone: string, variant: string): void;
  setPaletteAt(g: number, palette: PaintColor[]): void;
  setPaletteSlot(g: number, i: number, paint: PaintColor): void;
  setHexSlot(g: number, i: number, hex: string): void;
  saveScheme(name: string): void;
  applyScheme(id: string): void;
  deleteScheme(id: string): void;
  setProjectMeta(name: string, slug: string | null): void;
  initFromProject(manifest: ProjectManifestDto): void;
  snapshotUndo(): void;
  undo(): void;
}

export const activeAngleOf = (s: { angles: Angle[]; activeAngle: number }): Angle | undefined =>
  s.angles[s.activeAngle];
export const activeBookOf = (s: { angles: Angle[]; activeAngle: number }): Book | undefined =>
  activeAngleOf(s)?.book;

/** Index (0 = whole mini, g = drawn[g-1]) of the ★ main-colour region; unknown id → 0. */
export const anchorIndexOf = (book: Book): number =>
  book.drawn.findIndex((r) => r.id === book.anchor_id) + 1;

function makeAngle(res: PhotoResponse, label: string, settings: Settings): Angle {
  return {
    id: newId(), label, photoId: res.photo_id, width: res.width, height: res.height,
    qualityChecks: res.quality_checks,
    book: { whole: res.default_whole, drawn: [], selected: 0, schemes: [] },
    settings,
  };
}

/** The same mini from another side: same parts and paints, but the outlines belong to the old photo. */
function bookForNewPhoto(from: Book): Book {
  const drawn = from.drawn.map((r) => ({ ...r, id: newId(), rings: [], blank: false }));
  return { ...from, drawn, selected: 0, schemes: [], anchor_id: drawn[anchorIndexOf(from) - 1]?.id };
}

function resize<T>(arr: T[], n: number, fill: (i: number) => T): T[] {
  const out = arr.slice(0, n);
  for (let i = out.length; i < n; i++) out.push(fill(i));
  return out;
}

// Immutably update the active angle's book.
function patchBook(s: State, fn: (b: Book) => Book): Partial<State> {
  const angle = s.angles[s.activeAngle];
  if (!angle) return {};
  const angles = s.angles.slice();
  angles[s.activeAngle] = { ...angle, book: fn(angle.book) };
  return { angles };
}
function patchAngle(s: State, i: number, fn: (a: Angle) => Angle): Partial<State> {
  const angle = s.angles[i];
  if (!angle) return {};
  const angles = s.angles.slice();
  angles[i] = fn(angle);
  return { angles };
}

/** A new region starts with the whole mini's paints, so it never turns flat grey. */
function newRegion(book: Book): DrawnRegion {
  const n = book.whole.palette.length;
  return {
    id: newId(), name: "", rings: [],
    palette: book.whole.palette.map((p) => ({ ...p })),
    coverage: defaultCoverage(n),
    material: "matte", blank: false,
  };
}

/** A region with new paints. Its areas must match them one to one, or the server cannot paint it. */
function withPalette<R extends { palette: PaintColor[]; coverage: number[] }>(region: R, palette: PaintColor[]): R {
  const coverage = region.coverage.length === palette.length ? region.coverage : defaultCoverage(palette.length);
  return { ...region, palette, coverage };
}

const INITIAL_STATE = { activeAngle: 0, angles: [] as Angle[], projectName: null as string | null, slug: null as string | null, undoSnapshot: null as { angle: number; book: Book } | null };

export const useProjectStore = create<State>((set) => ({
  ...INITIAL_STATE,

  initFromPhoto: (res, sample) => {
    const angle = makeAngle(res, angleLabel(1), DEFAULT_SETTINGS);
    if (sample) {
      angle.book = {
        ...angle.book, whole: sample.whole,
        drawn: sample.drawn.map((r) => ({ ...r, id: newId(), blank: false })),
      };
    }
    set({ activeAngle: 0, angles: [angle], projectName: null, slug: null, undoSnapshot: null });
  },

  addAngle: (res) => set((s) => {
    // The light belongs to one photo: its position means nothing on another.
    const current = s.angles[s.activeAngle];
    const settings = { ...(current?.settings ?? DEFAULT_SETTINGS), glow: undefined };
    const angle = makeAngle(res, angleLabel(s.angles.length + 1), settings);
    if (current) angle.book = bookForNewPhoto(current.book);
    const angles = s.angles.concat(angle);
    return { angles, activeAngle: angles.length - 1 };
  }),

  switchAngle: (i) => set((s) => (i >= 0 && i < s.angles.length ? { activeAngle: i } : {})),

  renameAngle: (i, label) => set((s) => {
    const clean = label.trim();
    return clean ? patchAngle(s, i, (a) => ({ ...a, label: clean })) : {};
  }),

  removeAngle: (i) => set((s) => {
    if (s.angles.length <= 1) return {};
    const angles = s.angles.slice();
    angles.splice(i, 1);
    const activeAngle = s.activeAngle > i ? s.activeAngle - 1
      : s.activeAngle === i ? Math.max(0, i - 1) : s.activeAngle;
    return { angles, activeAngle };
  }),

  setSelected: (g) => set((s) => patchBook(s, (b) =>
    g >= 0 && g <= b.drawn.length ? { ...b, selected: g } : b)),

  addRegion: (rings, name) => set((s) => patchBook(s, (b) => {
    const region = { ...newRegion(b), rings, name: (name ?? `region ${b.drawn.length + 1}`).trim() };
    const drawn = b.drawn.concat(region);
    return { ...b, drawn, selected: drawn.length };
  })),

  setRegionRings: (id, rings) => set((s) => patchBook(s, (b) => ({
    ...b, drawn: b.drawn.map((r) => (r.id === id ? { ...r, rings } : r)),
  }))),

  removeRegion: (g) => set((s) => patchBook(s, (b) => {
    if (g < 1 || g > b.drawn.length) return b;
    const removedId = b.drawn[g - 1].id;
    const drawn = b.drawn.slice();
    drawn.splice(g - 1, 1);
    const selected = b.selected === g ? g - 1 : b.selected > g ? b.selected - 1 : b.selected;
    const anchor_id = b.anchor_id === removedId ? undefined : b.anchor_id;
    return { ...b, drawn, selected, anchor_id };
  })),

  renameRegion: (g, name) => set((s) => patchBook(s, (b) => {
    const clean = name.trim();
    if (g < 1 || g > b.drawn.length || !clean) return b;
    const drawn = b.drawn.slice();
    drawn[g - 1] = { ...drawn[g - 1], name: clean };
    return { ...b, drawn };
  })),

  toggleBlank: (g) => set((s) => patchBook(s, (b) => {
    if (g < 1 || g > b.drawn.length) return b;
    const drawn = b.drawn.slice();
    drawn[g - 1] = { ...drawn[g - 1], blank: !drawn[g - 1].blank };
    return { ...b, drawn };
  })),

  setCoverage: (cov) => set((s) => patchBook(s, (b) => {
    if (b.selected === 0) return { ...b, whole: { ...b.whole, coverage: cov } };
    const drawn = b.drawn.slice();
    drawn[b.selected - 1] = { ...drawn[b.selected - 1], coverage: cov };
    return { ...b, drawn };
  })),

  setBandCount: (n) => set((s) => patchBook(s, (b) => {
    const cur = b.selected === 0 ? b.whole : b.drawn[b.selected - 1];
    const palette = resize(cur.palette, n, () => ({ name: "band", hex: "#808080" }));
    const raw = resize(cur.coverage, n, () => 1 / n);
    const sum = raw.reduce((a, c) => a + c, 0);
    const coverage = sum > 0 ? raw.map((v) => v / sum) : raw.map(() => 1 / n);
    if (b.selected === 0) return { ...b, whole: { ...b.whole, palette, coverage } };
    const drawn = b.drawn.slice();
    drawn[b.selected - 1] = { ...drawn[b.selected - 1], palette, coverage };
    return { ...b, drawn };
  })),

  removeBand: (i) => set((s) => patchBook(s, (b) => {
    const cur = b.selected === 0 ? b.whole : b.drawn[b.selected - 1];
    const n = cur.palette.length;
    if (n <= 3 || i < 0 || i >= n) return b;
    const palette = cur.palette.filter((_, k) => k !== i);
    const raw = cur.coverage.filter((_, k) => k !== i);
    const sum = raw.reduce((a, c) => a + c, 0);
    const coverage = sum > 0 ? raw.map((v) => v / sum) : raw.map(() => 1 / raw.length);
    if (b.selected === 0) return { ...b, whole: { ...b.whole, palette, coverage } };
    const drawn = b.drawn.slice();
    drawn[b.selected - 1] = { ...drawn[b.selected - 1], palette, coverage };
    return { ...b, drawn };
  })),

  setPreview: (png, token, crop, oslToken) => set((s) =>
    patchAngle(s, s.activeAngle, (a) => ({ ...a, preview: png, resultToken: token, crop, oslToken: oslToken ?? undefined, error: undefined }))),

  setError: (msg) => set((s) => patchAngle(s, s.activeAngle, (a) => ({ ...a, error: msg }))),

  setAnalyzing: (on, angleId) => set((s) => {
    const i = angleId === undefined ? s.activeAngle : s.angles.findIndex((a) => a.id === angleId);
    return i < 0 ? {} : patchAngle(s, i, (a) => ({ ...a, analyzing: on }));
  }),

  retryAnalyze: () => set((s) => patchAngle(s, s.activeAngle,
    (a) => ({ ...a, error: undefined, analyzeNonce: (a.analyzeNonce ?? 0) + 1 }))),

  setSurface: (g, surface) => set((s) => patchBook(s, (b) => {
    if (g === 0) return { ...b, whole: { ...b.whole, surface } };
    const drawn = b.drawn.slice();
    drawn[g - 1] = { ...drawn[g - 1], surface };
    return { ...b, drawn };
  })),

  setTone: (g, tone) => set((s) => patchBook(s, (b) => {
    if (g === 0) return { ...b, whole: { ...b.whole, tone } };
    const drawn = b.drawn.slice();
    drawn[g - 1] = { ...drawn[g - 1], tone };
    return { ...b, drawn };
  })),

  setMaterial: (g, material) => set((s) => patchBook(s, (b) => {
    if (g === 0) return { ...b, whole: { ...b.whole, material } };
    const drawn = b.drawn.slice();
    drawn[g - 1] = { ...drawn[g - 1], material };
    return { ...b, drawn };
  })),

  setHeroHex: (hex) => set((s) => patchBook(s, (b) => ({ ...b, hero_hex: hex }))),

  setMood: (mood) => set((s) => patchBook(s, (b) => ({ ...b, mood }))),

  setVariant: (variant) => set((s) => patchBook(s, (b) => ({ ...b, variant }))),

  setAnchor: (id) => set((s) => patchBook(s, (b) => ({ ...b, anchor_id: id }))),

  setSettings: (patch) => set((s) => patchAngle(s, s.activeAngle,
    (a) => ({ ...a, settings: { ...a.settings, ...patch } }))),

  setRampState: (g, midtone, variant) => set((s) => patchBook(s, (b) => {
    if (g === 0) return { ...b, whole: { ...b.whole, ramp_midtone: midtone, ramp_variant: variant } };
    const drawn = b.drawn.slice();
    drawn[g - 1] = { ...drawn[g - 1], ramp_midtone: midtone, ramp_variant: variant };
    return { ...b, drawn };
  })),

  setPaletteAt: (g, palette) => set((s) => patchBook(s, (b) => {
    if (g === 0) return { ...b, whole: withPalette(b.whole, palette) };
    const drawn = b.drawn.slice();
    drawn[g - 1] = withPalette(drawn[g - 1], palette);
    return { ...b, drawn };
  })),

  setPaletteSlot: (g, i, paint) => set((s) => patchBook(s, (b) => {
    const region = g === 0 ? b.whole : b.drawn[g - 1];
    if (!region) return b;
    const palette = region.palette.slice();
    palette[i] = paint;
    if (g === 0) return { ...b, whole: { ...b.whole, palette } };
    const drawn = b.drawn.slice();
    drawn[g - 1] = { ...drawn[g - 1], palette };
    return { ...b, drawn };
  })),

  setHexSlot: (g, i, hex) => set((s) => patchBook(s, (b) => {
    const region = g === 0 ? b.whole : b.drawn[g - 1];
    if (!region) return b;
    const palette = region.palette.slice();
    palette[i] = { name: "custom", hex, code: "", finish: palette[i]?.finish ?? "matte" };
    if (g === 0) return { ...b, whole: { ...b.whole, palette } };
    const drawn = b.drawn.slice();
    drawn[g - 1] = { ...drawn[g - 1], palette };
    return { ...b, drawn };
  })),

  saveScheme: (name) => set((s) => patchBook(s, (b) => {
    const palettes: { [id: string]: PaintColor[] } = {};
    palettes["__whole__"] = b.whole.palette.slice();
    for (const r of b.drawn) palettes[r.id] = r.palette.slice();
    const scheme: Scheme = { id: newId(), name, palettes, anchor_hex: b.hero_hex };
    return { ...b, schemes: [...b.schemes, scheme] };
  })),

  applyScheme: (id) => set((s) => patchBook(s, (b) => {
    const scheme = b.schemes.find((sc) => sc.id === id);
    if (!scheme) return b;
    const wholePal = scheme.palettes["__whole__"];
    const whole = wholePal ? withPalette(b.whole, wholePal.slice()) : b.whole;
    const drawn = b.drawn.map((r) => {
      const pal = scheme.palettes[r.id];
      return pal ? withPalette(r, pal.slice()) : r;
    });
    return { ...b, whole, drawn };
  })),

  deleteScheme: (id) => set((s) => patchBook(s, (b) => ({
    ...b, schemes: b.schemes.filter((sc) => sc.id !== id),
  }))),

  setProjectMeta: (name, slug) => set({ projectName: name, slug }),

  initFromProject: (manifest) => set({
    activeAngle: manifest.active_angle,
    angles: manifest.angles.map((a) => ({
      id: a.id,
      label: a.label,
      photoId: a.photo_id,
      width: a.width,
      height: a.height,
      qualityChecks: [] as QualityCheck[],
      book: {
        ...a.book,
        // Older saves could hold more areas than paints: see withPalette.
        whole: withPalette(a.book.whole, a.book.whole.palette),
        drawn: a.book.drawn.map((d) => ({ ...withPalette(d, d.palette), blank: d.blank ?? false })),
        anchor_id: undefined,   // runtime-only: never restored from a manifest
      },
      settings: a.settings,
    })),
    projectName: manifest.name,
    slug: manifest.slug,
    undoSnapshot: null,
  }),

  snapshotUndo: () => set((s) => {
    const b = activeBookOf(s);
    return b ? { undoSnapshot: { angle: s.activeAngle, book: structuredClone(b) } } : {};
  }),

  undo: () => set((s) => {
    const snap = s.undoSnapshot;
    if (!snap) return {};
    const angle = s.angles[snap.angle];
    if (!angle) return { undoSnapshot: null };
    const angles = s.angles.slice();
    angles[snap.angle] = { ...angle, book: snap.book };
    return { angles, undoSnapshot: null };
  }),
}));
