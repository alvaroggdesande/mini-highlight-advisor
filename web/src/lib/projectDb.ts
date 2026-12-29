import type { ProjectManifestDto } from "../api/types";

/** A saved project with its photos, by photo id. */
export interface ProjectRecord extends ProjectManifestDto { photos: Record<string, Blob> }

const STORE = "projects";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("mini-highlight-advisor", 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: "slug" }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode), req = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);   // only now is it really on disk
      tx.onerror = tx.onabort = () => reject(tx.error ?? req.error);
    });
  } finally { db.close(); }
}

export const allProjects = () => run<ProjectRecord[]>("readonly", (s) => s.getAll());
export const getProject = (slug: string) => run<ProjectRecord | undefined>("readonly", (s) => s.get(slug));
export const putProject = (p: ProjectRecord) => run("readwrite", (s) => s.put(p));
export const removeProject = (slug: string) => run("readwrite", (s) => s.delete(slug));
