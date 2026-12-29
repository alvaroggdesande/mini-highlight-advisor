import type { ProjectAngleDto, ProjectManifestDto, ProjectMeta } from "./types";
import type { Angle } from "../store/projectStore";
import { photoFor, uploadPhoto } from "./client";
import { allProjects, getProject, putProject, removeProject } from "../lib/projectDb";
import type { ProjectRecord } from "../lib/projectDb";
import { downloadFile, jsonBlob } from "../lib/browserStore";

const SCHEMA = 6;
const MAX_FILE = 200e6;

export const slugOf = (name: string) =>
  name.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "project";

function toProjectAngle(a: Angle): ProjectAngleDto {
  // anchor_id (★) is runtime-only: a loaded project always starts with the ★ on whole mini.
  const { anchor_id: _anchor, ...book } = a.book;
  return { id: a.id, label: a.label, photo_id: a.photoId, width: a.width, height: a.height,
           book, settings: a.settings } as ProjectAngleDto;
}

export async function listProjects(): Promise<ProjectMeta[]> {
  return (await allProjects()).map(({ slug, name, updated_at }) => ({ slug, name, updated_at }))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export async function saveProject(name: string, activeAngle: number, angles: Angle[]): Promise<ProjectMeta> {
  const photos: Record<string, Blob> = {};
  for (const { photoId } of angles) {
    const photo = photoId && photoFor(photoId);
    if (!photo) throw new Error("photo missing");
    photos[photoId] = photo;
  }
  const meta = { slug: slugOf(name), name: name.trim(), updated_at: new Date().toISOString() };
  await putProject({ ...meta, active_angle: activeAngle, angles: angles.map(toProjectAngle), photos });
  // Ask the browser not to clear this under disk pressure. It may say no; the project is saved either way.
  void navigator.storage?.persist?.().catch(() => {});
  return meta;
}

/** Sends the photos to the server again and returns the project, ready to open. */
async function prepare({ photos, ...manifest }: ProjectRecord): Promise<ProjectManifestDto> {
  const ids = new Map<string, string>();
  // One at a time: each photo is heavy work for a small server.
  for (const id of new Set(manifest.angles.map((a) => a.photo_id))) {
    if (!photos[id]) throw new Error("photo missing");
    ids.set(id, (await uploadPhoto(photos[id])).photo_id);
  }
  return { ...manifest, angles: manifest.angles.map((a) => ({ ...a, photo_id: ids.get(a.photo_id)! })) };
}

export async function loadProject(slug: string): Promise<ProjectManifestDto> {
  const record = await getProject(slug);
  if (!record) throw new Error("project not found");
  return prepare(record);
}

export const deleteProject = (slug: string) => removeProject(slug);

const toBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(",", 2)[1] ?? "");
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

export async function downloadProject(slug: string): Promise<void> {
  const record = await getProject(slug);
  if (!record) throw new Error("project not found");
  const photos: Record<string, { suffix: string; data_b64: string }> = {};
  for (const [id, blob] of Object.entries(record.photos)) {
    photos[id] = { suffix: blob.type === "image/jpeg" ? ".jpg" : ".png", data_b64: await toBase64(blob) };
  }
  downloadFile(jsonBlob({ schema_version: SCHEMA, ...record, photos }), `${slug}.json`);
}

/** Reads an exported file. Throws unless it is a complete project of the web app. */
export function parseProject(text: string): ProjectRecord {
  const p = JSON.parse(text);
  const okRegion = (r: any) => Array.isArray(r?.palette) && r.palette.length > 0 && Array.isArray(r.coverage);
  const okAngle = (a: any) => typeof a?.id === "string" && typeof a.photo_id === "string" && a.settings &&
    okRegion(a.book?.whole) && Array.isArray(a.book.drawn) &&
    a.book.drawn.every((d: any) => okRegion(d) && Array.isArray(d.rings)) && p.photos?.[a.photo_id]?.data_b64;
  if (p?.schema_version !== SCHEMA || typeof p.name !== "string" || !p.name.trim() ||
      !Array.isArray(p.angles) || !p.angles.length || !p.angles.every(okAngle)) {
    throw new Error("not a project of this app");
  }
  const photos = Object.fromEntries(Object.entries<any>(p.photos).map(([id, { suffix, data_b64 }]) => {
    const raw = atob(data_b64), bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    return [id, new Blob([bytes], { type: /jpe?g/i.test(suffix) ? "image/jpeg" : "image/png" })];
  }));
  return {
    slug: slugOf(p.name), name: p.name.trim(), photos, angles: p.angles,
    updated_at: typeof p.updated_at === "string" ? p.updated_at : new Date().toISOString(),
    active_angle: p.angles[p.active_angle] ? p.active_angle : 0,
  };
}

/** Saves every file; a project that would replace one of yours gets a number. Returns their slugs. */
export async function importProjects(files: File[]): Promise<string[]> {
  const records = await Promise.all(files.map(async (f) => {
    if (f.size > MAX_FILE) throw new Error("file too big");
    return parseProject(await f.text());
  }));
  const taken = new Set((await allProjects()).map((p) => p.slug));
  for (const r of records) {
    const { name } = r;
    for (let n = 2; taken.has(r.slug); n++) { r.name = `${name} (${n})`; r.slug = slugOf(r.name); }
    taken.add(r.slug);
    await putProject(r);
  }
  return records.map((r) => r.slug);
}
