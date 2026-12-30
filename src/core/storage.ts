// 保存処理はここにまとめる(後でFirebaseを追加できるように)
// 素材の本体はBlobとしてblobsに分けて保存し、画面側ではこれまで通り file.data(data URL)で扱う
import type { Project } from "./project";
import type { ProjectFile } from "./files";

let db: Promise<IDBDatabase> | undefined;

function open() {
  return (db ??= new Promise((resolve, reject) => {
    const req = indexedDB.open("easygame-maker", 2);
    req.onupgradeneeded = () => {
      const names = req.result.objectStoreNames;
      if (!names.contains("projects")) req.result.createObjectStore("projects", { keyPath: "id" });
      if (!names.contains("blobs")) req.result.createObjectStore("blobs");
    };
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
  }));
}

const wait = <T>(req: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
const done = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = tx.onabort = () => reject(tx.error);
});

/** data URL → 保存済みのBlobのID。同じ中身を何度も書かないため */
const ids = new Map<string, string>();

// 書き込みは順番に行う(古い内容で上書きしないように)
let queue: Promise<unknown> = Promise.resolve();
const enqueue = <T>(job: () => Promise<T>) => {
  const result = queue.then(job);
  queue = result.catch(() => {});
  return result;
};

export function saveProject(p: Project) {
  // 呼ばれた時点の内容を控える(素材の文字列はコピーしない)
  const snapshot: Project = { ...p, levels: structuredClone(p.levels), files: p.files?.map((f) => ({ ...f })), updatedAt: Date.now() };
  return enqueue(async () => {
    const base = await open();
    const stored = new Set(await wait(base.transaction("blobs").objectStore("blobs").getAllKeys()));
    const added: [string, Blob][] = [];
    for (const f of snapshot.files ?? []) {
      if (!f.data) continue;
      let id = ids.get(f.data);
      if (!id || (!stored.has(id) && !added.some(([key]) => key === id))) {
        id = crypto.randomUUID();
        added.push([id, await (await fetch(f.data)).blob()]);
        ids.set(f.data, id);
      }
      f.blob = id;
      delete f.data;
    }
    const tx = base.transaction(["projects", "blobs"], "readwrite");
    for (const [id, blob] of added) tx.objectStore("blobs").put(blob, id);
    tx.objectStore("projects").put(snapshot);
    await done(tx);
  });
}

const toDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result as string);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

async function getStored(id: string) {
  await queue;
  return wait<Project | undefined>((await open()).transaction("projects").objectStore("projects").get(id));
}

/** 素材の中身まで読み込む */
export async function getProject(id: string) {
  const project = await getStored(id);
  for (const f of (project?.files ?? []) as ProjectFile[]) {
    if (!f.blob) continue;
    const blob = await wait<Blob | undefined>((await open()).transaction("blobs").objectStore("blobs").get(f.blob));
    if (blob) {
      f.data = await toDataUrl(blob);
      ids.set(f.data, f.blob);
    }
  }
  return project;
}

/** 一覧用。素材の中身は読み込まない */
export async function listProjects() {
  await queue;
  const all = await wait<Project[]>((await open()).transaction("projects").objectStore("projects").getAll());
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

/** プロジェクトを消し、どこからも使われなくなった素材の本体も消す */
export function deleteProject(id: string) {
  return enqueue(async () => {
    const tx = (await open()).transaction(["projects", "blobs"], "readwrite");
    const done_ = done(tx);
    const projects = tx.objectStore("projects"), blobs = tx.objectStore("blobs");
    projects.delete(id);
    const all = projects.getAll();
    all.onsuccess = () => {
      const used = new Set((all.result as Project[]).flatMap((p) => p.files ?? []).map((f) => f.blob));
      const keys = blobs.getAllKeys();
      keys.onsuccess = () => keys.result.forEach((key) => used.has(key as string) || blobs.delete(key));
    };
    await done_;
  });
}
