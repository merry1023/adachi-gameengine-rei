// 保存処理はここにまとめる(後でFirebaseを追加できるように)
import type { Project } from "./project";

let db: Promise<IDBDatabase> | undefined;

function open() {
  return (db ??= new Promise((resolve, reject) => {
    const req = indexedDB.open("easygame-maker", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("projects", { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

async function run<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const tx = (await open()).transaction("projects", mode);
  const req = op(tx.objectStore("projects"));
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(req.result as T);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export const listProjects = async () =>
  (await run<Project[]>("readonly", (s) => s.getAll())).sort((a, b) => b.updatedAt - a.updatedAt);
export const getProject = (id: string) => run<Project | undefined>("readonly", (s) => s.get(id));
export const saveProject = (p: Project) => run("readwrite", (s) => s.put({ ...p, updatedAt: Date.now() }));
export const deleteProject = (id: string) => run("readwrite", (s) => s.delete(id));
