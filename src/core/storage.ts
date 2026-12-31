// 保存処理はここにまとめる(後でFirebaseを追加できるように)
// 素材の本体はBlobとしてblobsに分けて保存し、画面側ではこれまで通り file.data(data URL)で扱う
import type { Project } from "./project";
import type { ProjectFile } from "./files";

let db: Promise<IDBDatabase> | undefined;

function open() {
  return (db ??= new Promise((resolve, reject) => {
    const req = indexedDB.open("easygame-maker", 3);
    req.onupgradeneeded = () => {
      const names = req.result.objectStoreNames;
      if (!names.contains("projects")) req.result.createObjectStore("projects", { keyPath: "id" });
      if (!names.contains("blobs")) req.result.createObjectStore("blobs");
      if (!names.contains("backups")) req.result.createObjectStore("backups", { keyPath: ["id", "at"] });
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
  // 別のタブの保存と、使わない素材の掃除が重ならないようにする
  const result = queue.then(() => (navigator.locks ? navigator.locks.request("easygame-maker", job) : job()) as Promise<T>);
  queue = result.catch(() => {});
  return result;
};

// 自動バックアップ: 上書きする前の状態を、5分以上あけて20件まで残す
export interface Backup { id: string; at: number; saved: number; project: Project }
const INTERVAL = 5 * 60 * 1000;
const KEEP = 20;
const rangeOf = (id: string) => IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]);

/** forceなら間隔に関係なく残す */
function keepBackup(tx: IDBTransaction, id: string, force = false) {
  const backups = tx.objectStore("backups");
  const old = tx.objectStore("projects").get(id);
  old.onsuccess = () => {
    if (!old.result) return;
    const all = backups.getAll(rangeOf(id));
    all.onsuccess = () => {
      const list = all.result as Backup[];
      const newest = Math.max(0, ...list.map((b) => b.saved));
      if (!force && Date.now() - newest < INTERVAL) return;
      backups.put({ id, at: old.result.updatedAt, saved: Date.now(), project: old.result });
      const others = list.filter((b) => b.at !== old.result.updatedAt);
      others.slice(0, Math.max(0, others.length - KEEP + 1)).forEach((b) => backups.delete([id, b.at]));
    };
  };
}

/** 新しい順 */
export async function listBackups(id: string) {
  await queue;
  const list = await wait<Backup[]>((await open()).transaction("backups").objectStore("backups").getAll(rangeOf(id)));
  return list.reverse();
}

/** 今の状態を残してから、バックアップの状態に戻す */
export function restoreBackup(backup: Backup) {
  return enqueue(async () => {
    const tx = (await open()).transaction(["projects", "backups"], "readwrite");
    const finished = done(tx);
    keepBackup(tx, backup.id, true);
    // 上の読み込みが先に発行されているので、上書き前の状態が残る
    tx.objectStore("projects").put({ ...backup.project, updatedAt: Date.now() });
    await finished;
  });
}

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
    const tx = base.transaction(["projects", "blobs", "backups"], "readwrite");
    keepBackup(tx, snapshot.id);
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

/** どのプロジェクトやバックアップからも使われていない素材の本体を消す */
function sweep(tx: IDBTransaction) {
  const all = tx.objectStore("projects").getAll();
  all.onsuccess = () => {
    const kept = tx.objectStore("backups").getAll();
    kept.onsuccess = () => {
      const left = [...(all.result as Project[]), ...(kept.result as Backup[]).map((b) => b.project)];
      const used = new Set(left.flatMap((p) => p.files ?? []).map((f) => f.blob));
      const blobs = tx.objectStore("blobs");
      const keys = blobs.getAllKeys();
      keys.onsuccess = () => keys.result.forEach((key) => used.has(key as string) || blobs.delete(key));
    };
  };
}

/** 起動時に呼ぶ。上書きや削除で使わなくなった素材を片付ける */
export function sweepBlobs() {
  return enqueue(async () => {
    const tx = (await open()).transaction(["projects", "blobs", "backups"], "readwrite");
    const finished = done(tx);
    sweep(tx);
    await finished;
  });
}

/** プロジェクトを消し、どこからも使われなくなった素材の本体も消す */
export function deleteProject(id: string) {
  return enqueue(async () => {
    const tx = (await open()).transaction(["projects", "blobs", "backups"], "readwrite");
    const finished = done(tx);
    tx.objectStore("projects").delete(id);
    tx.objectStore("backups").delete(rangeOf(id));
    sweep(tx);
    await finished;
  });
}
