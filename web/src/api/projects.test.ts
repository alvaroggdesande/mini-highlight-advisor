import { describe, it, expect, vi, beforeEach } from "vitest";
import { deleteProject, downloadProject, importProjects, listProjects, loadProject, parseProject, saveProject, slugOf } from "./projects";
import type { ProjectRecord } from "../lib/projectDb";
import type { Angle } from "../store/projectStore";

const { db, uploadPhoto, photoFor, downloadFile } = vi.hoisted(() => ({
  db: new Map<string, any>(), uploadPhoto: vi.fn(), photoFor: vi.fn(), downloadFile: vi.fn(),
}));
vi.mock("../lib/projectDb", () => ({
  allProjects: async () => [...db.values()], getProject: async (s: string) => db.get(s),
  putProject: async (p: ProjectRecord) => { db.set(p.slug, p); }, removeProject: async (s: string) => { db.delete(s); },
}));
vi.mock("./client", () => ({ uploadPhoto, photoFor }));
vi.mock("../lib/browserStore", async (orig) => ({ ...(await orig<object>()), downloadFile }));

const region = { palette: [{ name: "a", hex: "#111111" }], coverage: [1], material: "matte" };
const angle = (photoId = "p1") => ({
  id: "a1", label: "Front", photoId, width: 4, height: 5, qualityChecks: [], preview: "data:big", resultToken: "t",
  settings: { edge_hl: true }, book: { whole: region, drawn: [], selected: 0, schemes: [], anchor_id: "x" },
}) as unknown as Angle;

beforeEach(() => {
  db.clear(); vi.clearAllMocks();
  photoFor.mockReturnValue(new Blob(["photo"], { type: "image/png" }));
  uploadPhoto.mockResolvedValue({ photo_id: "new" });
});

describe("projects in the browser", () => {
  it("saves the plan and its photo, without previews or the ★", async () => {
    await saveProject(" Rat Ogre ", 0, [angle()]);
    const p = db.get("rat-ogre");
    expect(p).toMatchObject({ name: "Rat Ogre", active_angle: 0 });
    expect(p.photos.p1).toBeInstanceOf(Blob);
    expect(JSON.stringify(p.angles)).not.toMatch(/anchor_id|data:big|"t"/);
    expect((await listProjects()).map((x) => x.name)).toEqual(["Rat Ogre"]);
    await deleteProject("rat-ogre");
    expect(await listProjects()).toEqual([]);
  });

  it("refuses to save a project whose photo is missing", async () => {
    photoFor.mockReturnValue(undefined);
    await expect(saveProject("x", 0, [angle()])).rejects.toThrow("photo missing");
    expect(db.size).toBe(0);
  });

  it("opening sends each photo once and uses the id the server gives", async () => {
    await saveProject("x", 0, [angle(), angle()]);
    const p = await loadProject("x");
    expect(uploadPhoto).toHaveBeenCalledOnce();
    expect(p.angles.map((a) => a.photo_id)).toEqual(["new", "new"]);
  });

  it("an exported file can be imported again, and never replaces an existing project", async () => {
    await saveProject("Rat Ogre", 0, [angle()]);
    await downloadProject("rat-ogre");
    const text = await (downloadFile.mock.calls[0][0] as Blob).text();
    expect(await importProjects([new File([text], "a.json"), new File([text], "b.json")])).toEqual(["rat-ogre-2", "rat-ogre-3"]);
    expect(await db.get("rat-ogre-2").photos.p1.text()).toBe("photo");
    expect(db.get("rat-ogre-2").name).toBe("Rat Ogre (2)");
  });

  it("rejects files that are not complete projects", () => {
    const good = { schema_version: 6, name: "x", active_angle: 0, photos: { p1: { suffix: ".png", data_b64: "eA==" } },
                   angles: [{ id: "a", photo_id: "p1", settings: {}, book: { whole: region, drawn: [] } }] };
    expect(parseProject(JSON.stringify(good)).slug).toBe("x");
    for (const bad of [{}, null, { ...good, schema_version: 5 }, { ...good, angles: [] }, { ...good, photos: {} },
                       { ...good, angles: [{ ...good.angles[0], book: {} }] }]) {
      expect(() => parseProject(JSON.stringify(bad))).toThrow();
    }
  });

  it("names keep their accents and never end up empty", () => {
    expect(slugOf("  Señor Ñu! ")).toBe("señor-ñu");
    expect(slugOf("!!!")).toBe("project");
  });
});
