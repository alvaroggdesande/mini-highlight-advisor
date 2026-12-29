import { create } from "zustand";
import { fetchCatalog } from "../api/client";
import { readOwned, writeOwned } from "../lib/browserStore";
import type { PaintColor } from "../api/types";

interface CatalogState {
  paints: PaintColor[];
  status: "idle" | "loading" | "ready" | "error";
  error?: string;
  ownedCodes: Set<string>;
  notSaved: boolean;   // the browser refused to store the collection
  fetch(): Promise<void>;
  findByCode(code: string): PaintColor | undefined;
  loadCollection(): void;
  toggleOwned(code: string): void;
  addOwned(entries: unknown[]): number;
}

export const useCatalogStore = create<CatalogState>((set, get) => ({
  paints: [],
  status: "idle",
  ownedCodes: new Set<string>(),
  notSaved: false,

  fetch: async () => {
    const { status } = get();
    if (status === "ready" || status === "loading") return;
    set({ status: "loading" });
    try {
      const res = await fetchCatalog();
      set({ paints: res.paints, status: "ready" });
    } catch (e) {
      set({ status: "error", error: String(e) });
    }
  },

  findByCode: (code) => get().paints.find((p) => p.code === code),

  loadCollection: () => set({ ownedCodes: new Set(readOwned()) }),

  toggleOwned: (code) => {
    // Start from what is stored, so a second tab's ticks are kept; from memory if nothing can be stored.
    const next = new Set(get().notSaved ? get().ownedCodes : readOwned());
    if (get().ownedCodes.has(code)) next.delete(code);
    else next.add(code);
    set({ ownedCodes: next, notSaved: !store(next) });
  },

  /** Adds imported paints: codes, or names from old files. Returns how many were recognised. */
  addOwned: (entries) => {
    const { paints, ownedCodes } = get();
    const found = new Set<string>();
    for (const e of entries) {
      const named = paints.filter((p) => p.name === e);
      const paint = paints.find((p) => p.code === e) ?? (named.length === 1 ? named[0] : undefined);
      if (paint?.code) found.add(paint.code);
    }
    const next = new Set([...ownedCodes, ...found]);
    set({ ownedCodes: next, notSaved: !store(next) });
    return found.size;
  },
}));

function store(codes: Set<string>): boolean {
  try { writeOwned(codes); return true; } catch { return false; }
}
