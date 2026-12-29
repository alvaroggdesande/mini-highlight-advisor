import type { Recipe } from "../api/types";

/** Small personal data, kept in this browser only. */
const COLLECTION = "mha.collection", RECIPES = "mha.recipes";

function read(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? "null"); } catch { return null; }
}
/** Throws when the browser refuses (full or blocked storage): the caller must tell the painter. */
function write(key: string, value: unknown) { localStorage.setItem(key, JSON.stringify(value)); }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

export function readOwned(): string[] {
  const v = read(COLLECTION);
  return Array.isArray(v) ? v.filter((c): c is string => typeof c === "string") : [];
}
export function writeOwned(codes: Iterable<string>) { write(COLLECTION, [...codes].sort()); }

const isRecipe = (r: unknown): r is Recipe =>
  isObject(r) && typeof r.name === "string" && Array.isArray(r.steps) && r.steps.length > 0 &&
  r.steps.every((s) => isObject(s) && typeof s.hex === "string" && typeof s.label === "string");

export function readRecipes(): Recipe[] {
  const v = read(RECIPES);
  return Array.isArray(v) ? v.filter(isRecipe) : [];
}
/** Adds recipes; one with the same name replaces the old one. */
export function addRecipes(recipes: Recipe[]) {
  const byName = new Map([...readRecipes(), ...recipes].map((r) => [r.name, r]));
  write(RECIPES, [...byName.values()]);
}

/** The list inside an exported file, e.g. {"owned": [...]}. */
export function listInFile(text: string, key: "owned" | "recipes"): unknown[] {
  const v: unknown = JSON.parse(text);
  if (!isObject(v) || !Array.isArray(v[key])) throw new Error(`not a "${key}" file`);
  return v[key];
}
export function recipesInFile(text: string): Recipe[] {
  const list = listInFile(text, "recipes").filter(isRecipe);
  if (!list.length) throw new Error("no recipes in this file");
  return list;
}

export function downloadFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);   // some phones read it after the click
}
export const jsonBlob = (value: unknown) => new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
