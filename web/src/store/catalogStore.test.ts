import { describe, it, expect, beforeEach, vi } from "vitest";
import { useCatalogStore } from "./catalogStore";
import * as client from "../api/client";
import type { PaintColor } from "../api/types";

const reset = () => useCatalogStore.setState({ paints: [], status: "idle", error: undefined });
const fakePaint = (code: string): PaintColor => ({ name: "P", hex: "#aabbcc", code, finish: "matte" });

describe("catalogStore", () => {
  beforeEach(() => {
    reset();
    vi.restoreAllMocks();
  });

  it("fetch transitions idle → loading → ready", async () => {
    vi.spyOn(client, "fetchCatalog").mockResolvedValue({ paints: [fakePaint("X1")] });
    expect(useCatalogStore.getState().status).toBe("idle");
    await useCatalogStore.getState().fetch();
    const s = useCatalogStore.getState();
    expect(s.status).toBe("ready");
    expect(s.paints).toHaveLength(1);
  });

  it("fetch is idempotent — second call is a no-op", async () => {
    const spy = vi.spyOn(client, "fetchCatalog").mockResolvedValue({ paints: [fakePaint("X1")] });
    await useCatalogStore.getState().fetch();
    await useCatalogStore.getState().fetch();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("findByCode returns matching paint", async () => {
    vi.spyOn(client, "fetchCatalog").mockResolvedValue({ paints: [fakePaint("X1"), fakePaint("X2")] });
    await useCatalogStore.getState().fetch();
    expect(useCatalogStore.getState().findByCode("X2")).toMatchObject({ code: "X2" });
    expect(useCatalogStore.getState().findByCode("NOPE")).toBeUndefined();
  });

  it("fetch sets error status on rejection", async () => {
    vi.spyOn(client, "fetchCatalog").mockRejectedValue(new Error("network"));
    await useCatalogStore.getState().fetch();
    expect(useCatalogStore.getState().status).toBe("error");
  });
});

describe("catalogStore — collection", () => {
  const store = () => useCatalogStore.getState();
  const saved = () => JSON.parse(localStorage.getItem("mha.collection") ?? "null");
  beforeEach(() => {
    vi.restoreAllMocks(); localStorage.clear();
    useCatalogStore.setState({ paints: [fakePaint("X1"), { ...fakePaint("X2"), name: "Mephiston Red" }], ownedCodes: new Set(), notSaved: false });
  });

  it("ticking and unticking is kept for the next visit", () => {
    store().toggleOwned("X1"); store().toggleOwned("X2"); store().toggleOwned("X1");
    expect(saved()).toEqual(["X2"]);
    useCatalogStore.setState({ ownedCodes: new Set() });
    store().loadCollection();
    expect(store().ownedCodes).toEqual(new Set(["X2"]));
  });

  it("keeps what another tab ticked", () => {
    localStorage.setItem("mha.collection", '["X2"]');
    store().toggleOwned("X1");
    expect(saved()).toEqual(["X1", "X2"]);
  });

  it("damaged data counts as empty instead of breaking the app", () => {
    localStorage.setItem("mha.collection", "{oops");
    store().loadCollection();
    expect(store().ownedCodes.size).toBe(0);
  });

  it("says so when the browser refuses to save, and keeps every tick on screen", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("", "QuotaExceededError"); });
    store().toggleOwned("X1"); store().toggleOwned("X2");
    expect(store().ownedCodes).toEqual(new Set(["X1", "X2"]));
    expect(store().notSaved).toBe(true);
  });

  it("imports add to the collection, by code or by an old unique name, and skip unknown paints", () => {
    store().toggleOwned("X1");
    expect(store().addOwned(["Mephiston Red", "nope", 5])).toBe(1);
    expect(saved()).toEqual(["X1", "X2"]);
  });
});
