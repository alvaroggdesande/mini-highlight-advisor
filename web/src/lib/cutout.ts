// Background removal in the browser. The photo never leaves the device for this:
// only the model file is downloaded (once, then cached).
//
//  - big model (ISNet, 88 MB): near-perfect on held minis, but needs the graphics card
//    (27 s without it), so only on computers with WebGPU + 16-bit floats;
//  - small model (U2-Netp, 4.6 MB): everywhere else.

export interface ModelSpec {
  url: string; backup?: string; bytes: number; size: number; sha256?: string;
  mean: readonly number[]; std: readonly number[]; gpu: boolean;
}

export const BIG_MODEL: ModelSpec = {
  url: "https://huggingface.co/imgly/isnet-general-onnx/resolve/440dea96dd4a3b06bbbf5abec3e26569dd7ec49f/onnx/model_fp16.onnx",
  sha256: "2eb4b5dda7ec41c617e59706e5aafa1f978c9a5f983d2518d9f0ae4d6eb04f20",
  bytes: 88_152_708, size: 1024, mean: [0.5, 0.5, 0.5], std: [1, 1, 1], gpu: true,
};
export const SMALL_MODEL: ModelSpec = {
  // This repo's own file through a CDN: the free host only has 5 GB of traffic a month.
  url: "https://cdn.jsdelivr.net/gh/alvaroggdesande/mini-highlight-advisor@43c0a34b4fb61f6ce265c4907c515800bbb9cd85/web/public/models/u2netp.onnx",
  backup: "/models/u2netp.onnx",
  sha256: "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8",
  bytes: 4_574_861, size: 320, mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225], gpu: false,
};

const MAX_SIDE = 1200;       // the server analyses at 768 px, so this loses nothing
const MODEL_CACHE = "mha-models-v1";

export const canCutOut = (): boolean =>
  typeof createImageBitmap === "function" && typeof document !== "undefined";

function newCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
}
export function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("canvas is not available");
  return ctx;
}

export async function photoToCanvas(blob: Blob): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
  try {
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const c = newCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
    ctx2d(c).drawImage(bmp, 0, 0, c.width, c.height);
    return c;
  } finally { bmp.close(); }
}

/** True when at least 2% of the pixels are see-through: the background is already gone. */
export function hasTransparency(rgba: Uint8ClampedArray): boolean {
  let clear = 0;
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] < 128) clear++;
  return clear > (rgba.length / 4) * 0.02;
}

/** RGBA pixels -> normalised planar RGB, the layout both models expect. */
export function toTensorData(rgba: Uint8ClampedArray, mean: readonly number[], std: readonly number[]): Float32Array {
  const n = rgba.length / 4;
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 3; c++) out[c * n + i] = (rgba[i * 4 + c] / 255 - mean[c]) / std[c];
  return out;
}

/** Model scores -> RGBA whose alpha is the mask: firm inside and outside, soft only at the edge. */
export function scoresToMask(scores: ArrayLike<number>): Uint8ClampedArray {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < scores.length; i++) { lo = Math.min(lo, scores[i]); hi = Math.max(hi, scores[i]); }
  const out = new Uint8ClampedArray(scores.length * 4);
  if (!(hi > lo)) return out;
  for (let i = 0; i < scores.length; i++)
    out[i * 4 + 3] = (((scores[i] - lo) / (hi - lo) - 0.3) / 0.4) * 255;
  return out;
}

export async function pickModel(): Promise<ModelSpec> {
  const nav = navigator as Navigator & { gpu?: { requestAdapter(): Promise<any> } };
  if (/Mobi|Android/i.test(nav.userAgent) || !nav.gpu) return SMALL_MODEL;
  try {
    const adapter: any = await nav.gpu.requestAdapter();
    const software = adapter?.info?.isFallbackAdapter ?? adapter?.isFallbackAdapter;
    return adapter?.features.has("shader-f16") && !software ? BIG_MODEL : SMALL_MODEL;
  } catch { return SMALL_MODEL; }
}

async function download(spec: ModelSpec, onProgress: (f: number) => void): Promise<ArrayBuffer> {
  const cache = typeof caches === "undefined" ? null : await caches.open(MODEL_CACHE).catch(() => null);
  const hit = await cache?.match(spec.url);
  if (hit) return hit.arrayBuffer();
  let res = await fetch(spec.url).catch(() => null);
  if (!res?.ok && spec.backup) res = await fetch(spec.backup);
  if (!res) throw new Error("model download failed");
  if (!res.ok || !res.body) throw new Error(`model download failed (${res.status})`);
  const parts: BlobPart[] = [];
  let got = 0;
  for (const reader = res.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value as BlobPart); got += value.length;
    onProgress(Math.min(1, got / spec.bytes));
  }
  const buf = await new Blob(parts).arrayBuffer();
  if (buf.byteLength !== spec.bytes) throw new Error("model download is incomplete");
  if (spec.sha256 && crypto.subtle) {
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))]
      .map((b) => b.toString(16).padStart(2, "0")).join("");
    if (hash !== spec.sha256) throw new Error("model file does not match its checksum");
  }
  await cache?.put(spec.url, new Response(buf.slice(0))).catch(() => {});   // full disk: just not cached
  return buf;
}

type Predict = (input: Float32Array) => Promise<Float32Array>;
const loaded = new Map<string, Promise<Predict>>();

async function createPredictor(spec: ModelSpec, onProgress: (f: number) => void): Promise<Predict> {
  const [ort, bytes] = await Promise.all([
    spec.gpu ? import("onnxruntime-web/webgpu") : import("onnxruntime-web/wasm"),
    download(spec, onProgress),
  ]);
  // The runtime's binary (15-28 MB) comes from a CDN, compressed, instead of the free host.
  ort.env.wasm.wasmPaths = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ort.env.versions.web}/dist/`;
  ort.env.wasm.numThreads = 1;   // more needs cross-origin isolation headers
  const session = await ort.InferenceSession.create(bytes, { executionProviders: [spec.gpu ? "webgpu" : "wasm"] });
  return async (input) => {
    const out = await session.run({
      [session.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, spec.size, spec.size]) });
    return (await out[session.outputNames[0]].getData()) as Float32Array;
  };
}

let queue: Promise<unknown> = Promise.resolve();   // a session can only run one photo at a time

async function runModel(spec: ModelSpec, photo: HTMLCanvasElement, onProgress: (f: number) => void) {
  let predictor = loaded.get(spec.url);
  if (!predictor) {
    predictor = createPredictor(spec, onProgress);
    loaded.set(spec.url, predictor);
    predictor.catch(() => loaded.delete(spec.url));   // allow another try later
  }
  const predict = await predictor;
  const small = newCanvas(spec.size, spec.size);
  const sctx = ctx2d(small);
  sctx.imageSmoothingQuality = "high";
  sctx.drawImage(photo, 0, 0, spec.size, spec.size);
  const { data } = sctx.getImageData(0, 0, spec.size, spec.size);
  const job = queue.then(() => predict(toTensorData(data, spec.mean, spec.std)));
  queue = job.catch(() => {});
  const image = sctx.createImageData(spec.size, spec.size);
  image.data.set(scoresToMask(await job));
  sctx.putImageData(image, 0, 0);
  const mask = newCanvas(photo.width, photo.height);
  const mctx = ctx2d(mask);
  mctx.imageSmoothingQuality = "high";
  mctx.drawImage(small, 0, 0, mask.width, mask.height);
  return mask;
}

/** Canvas whose alpha says what to keep. Throws when no model can run. */
export async function findMini(photo: HTMLCanvasElement, onProgress: (f: number) => void = () => {}): Promise<HTMLCanvasElement> {
  const { data } = ctx2d(photo).getImageData(0, 0, photo.width, photo.height);
  if (hasTransparency(data)) return copyCanvas(photo);
  const spec = await pickModel();
  try { return await runModel(spec, photo, onProgress); }
  catch (e) {
    if (spec === SMALL_MODEL) throw e;
    return runModel(SMALL_MODEL, photo, onProgress);
  }
}

export function copyCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = newCanvas(src.width, src.height);
  ctx2d(c).drawImage(src, 0, 0);
  return c;
}

/** The photo with everything outside the mask made transparent, as a PNG. */
export async function applyMask(photo: HTMLCanvasElement, mask: HTMLCanvasElement): Promise<Blob> {
  const out = copyCanvas(photo);
  const ctx = ctx2d(out);
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(mask, 0, 0);
  const blob = await new Promise<Blob | null>((r) => out.toBlob(r, "image/png"));
  if (!blob) throw new Error("could not save the cut-out");
  return blob;
}
