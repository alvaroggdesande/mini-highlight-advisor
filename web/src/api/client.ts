import { readRecipes } from "../lib/browserStore";
import type { AnalyzeRequest, AnalyzeResponse, PhotoResponse, SamplePhoto, SampleBook, StepsResponse, PlansManifest } from "./types";

// The free host sits behind Cloudflare, which answers request bursts with
// 429 (or 503 while the instance wakes). Retry those a few times with backoff,
// honouring Retry-After, before surfacing the error.
const RETRY_STATUSES = new Set([429, 503]);
const RETRY_DELAYS_MS = [1000, 2000, 4000];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function retryDelay(res: Response, attempt: number): number {
  const header = Number(res.headers?.get("Retry-After"));
  if (Number.isFinite(header) && header > 0) return Math.min(header, 10) * 1000;
  return RETRY_DELAYS_MS[attempt];
}

export async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(input, init);
    if (!RETRY_STATUSES.has(res.status) || attempt >= RETRY_DELAYS_MS.length) return res;
    await sleep(retryDelay(res, attempt));
  }
}

/** Error text for a failed response; HTML pages (e.g. Cloudflare challenges) are
 *  replaced by a short message instead of dumping markup into the UI. */
async function errorText(res: Response): Promise<string> {
  const body = await res.text();
  if (/^\s*</.test(body)) {
    return res.status === 429 || res.status === 503
      ? `${res.status} The server is busy — wait a moment and try again.`
      : `${res.status} Unexpected server response.`;
  }
  return `${res.status} ${body}`;
}

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error(await errorText(res));
  return res.json() as Promise<T>;
}

export class TokenExpiredError extends Error {
  constructor() { super("token expired"); }
}

/** Photos of this visit by id, to send one again when the server has forgotten it. */
const photos = new Map<string, Blob>();
export const photoFor = (id: string) => photos.get(id);

export async function uploadPhoto(file: Blob, name = "upload.png"): Promise<PhotoResponse> {
  const fd = new FormData();
  fd.append("file", file, name);
  const res = await json<PhotoResponse>(await apiFetch("/api/photo", { method: "POST", body: fd }));
  photos.set(res.photo_id, file);
  return res;
}

/** A request about a photo. If the server restarted and lost the photo, sends it and asks once more. */
async function withPhoto(id: string, send: () => Promise<Response>): Promise<Response> {
  const res = await send(), photo = photoFor(id);
  if (res.status !== 404 || !photo) return res;
  await uploadPhoto(photo);
  return send();
}

export const fetchPhotoImage = (id: string) => withPhoto(id, () => fetch(`/api/photo/${id}/image`));

export async function analyze(req: AnalyzeRequest): Promise<AnalyzeResponse> {
  return json<AnalyzeResponse>(await withPhoto(req.photo_id, () => apiFetch("/api/analyze", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req),
  })));
}

export async function listSamplePhotos(): Promise<SamplePhoto[]> {
  return json<SamplePhoto[]>(await apiFetch("/api/samples/photos"));
}

export async function sampleBook(id: string): Promise<SampleBook> {
  return json<SampleBook>(await apiFetch(`/api/samples/photos/${id}/book`));
}

export async function samplePhotoBlob(id: string): Promise<Blob> {
  const res = await apiFetch(`/api/samples/photos/${id}`);
  if (!res.ok) throw new Error(`${res.status}`);
  return res.blob();
}

import type {
  CatalogResponse, MatchRequest, MatchResult,
  SchemeGenerateRequest, SchemeGenerateResponse,
  RampGenerateRequest, RampGenerateResponse,
  Recipe,
} from "./types";

export async function fetchCatalog(): Promise<CatalogResponse> {
  return json<CatalogResponse>(await apiFetch("/api/catalog"));
}

export async function matchPaint(req: MatchRequest): Promise<MatchResult> {
  return json<MatchResult>(await apiFetch("/api/match", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req),
  }));
}

export async function generateScheme(req: SchemeGenerateRequest): Promise<SchemeGenerateResponse> {
  return json<SchemeGenerateResponse>(await apiFetch("/api/scheme/generate", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req),
  }));
}

export async function generateRamp(req: RampGenerateRequest): Promise<RampGenerateResponse> {
  return json<RampGenerateResponse>(await apiFetch("/api/ramp/generate", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req),
  }));
}

/** Built-in recipes plus the painter's own, which live in this browser. */
export async function listRecipes(): Promise<{ recipes: Recipe[] }> {
  const builtin = await json<{ recipes: Recipe[] }>(await apiFetch("/api/recipes"));
  return { recipes: [...builtin.recipes, ...readRecipes()] };
}

export async function fetchSteps(token: string, plan?: string): Promise<StepsResponse> {
  let url = `/api/steps?token=${encodeURIComponent(token)}`;
  if (plan !== undefined) url += `&plan=${encodeURIComponent(plan)}`;
  const res = await apiFetch(url);
  if (res.status === 409) throw new TokenExpiredError();
  if (!res.ok) throw new Error(await errorText(res));
  return res.json() as Promise<StepsResponse>;
}

export async function fetchPlanNames(token: string): Promise<PlansManifest> {
  const res = await apiFetch(`/api/plans?token=${encodeURIComponent(token)}`);
  if (res.status === 409) throw new TokenExpiredError();
  if (!res.ok) throw new Error(await errorText(res));
  return res.json() as Promise<PlansManifest>;
}
