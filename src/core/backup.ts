// 指定したローカルフォルダとの同期と読み込み(File System Access API: Chrome / Edge)
import { confirmDialog, h } from "../editor/dom";
import { parseProject, type Project } from "./project";
import type { ProjectFile } from "./files";

export const supported = "showDirectoryPicker" in window;

// ハンドルは専用のDBに覚えておく
function store<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open("easygame-maker-fs", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("handles");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("handles", mode);
      const req = op(tx.objectStore("handles"));
      tx.oncomplete = () => { open.result.close(); resolve(req.result as T); };
      tx.onabort = () => { open.result.close(); reject(tx.error); };
    };
  });
}
const getFolder = () => store<any>("readonly", (s) => s.get("backup"));

/** このエディタが書いたファイルの記録。これに載っているものだけを削除する */
interface Entry { hash: string; time: number; size: number }
interface Manifest { dir: string; files: Record<string, Entry>; folders: string[]; syncedAt: number }
const getManifest = (id: string) => store<Manifest | undefined>("readonly", (s) => s.get(`m:${id}`));
const putManifest = (id: string, m: Manifest) => store("readwrite", (s) => s.put(m, `m:${id}`));

export type Source = "browser" | "folder";
export const getSource = (): Source => (localStorage.getItem("egm-source") === "folder" ? "folder" : "browser");
export const setSource = (source: Source) => localStorage.setItem("egm-source", source);

export async function chooseFolder() {
  const handle = await (window as any).showDirectoryPicker({ mode: "readwrite" });
  await store("readwrite", (s) => s.clear()); // 別のフォルダの記録は使わない
  await store("readwrite", (s) => s.put(handle, "backup"));
}
export const clearFolder = () => store("readwrite", (s) => s.clear());
export const allowFolder = async () => (await getFolder())?.requestPermission({ mode: "readwrite" });
/** "none"=未指定 / "denied"=許可が必要 / "ok" */
export async function folderState() {
  const folder = await getFolder();
  if (!folder) return "none";
  return (await folder.queryPermission({ mode: "readwrite" })) === "granted" ? "ok" : "denied";
}

const isText = (f: ProjectFile) => f.kind === "js" || f.kind === "bp" || f.kind === "struct" || f.kind === "ui" || f.kind === "sef";
const safe = (name: string) => name.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").replace(/^\.+$|[. ]+$/g, "_") || "_";

function pathOf(f: ProjectFile, files: ProjectFile[]) {
  const parts: string[] = [];
  for (let x: ProjectFile | undefined = f; x && parts.length < 50; x = files.find((y) => y.id === x!.parent)) {
    const current = x;
    // 名前が重なる場合はIDを付けて区別する
    const same = files.some((y) => y !== current && y.parent === current.parent && safe(y.name) === safe(current.name));
    parts.unshift(same ? `${current.id.slice(0, 8)}_${safe(current.name)}` : safe(current.name));
  }
  return ["assets", ...parts];
}

const folderName = (p: { name: string; id: string }) => `${safe(p.name)}_${p.id.slice(0, 8)}`;

async function dirAt(root: any, parts: string[], create = false) {
  for (const part of parts) root = await root.getDirectoryHandle(part, { create });
  return root;
}
/** ファイルがなければundefined */
async function fileAt(root: any, path: string): Promise<File | undefined> {
  const parts = path.split("/");
  try {
    return await (await (await dirAt(root, parts.slice(0, -1))).getFileHandle(parts[parts.length - 1])).getFile();
  } catch (error) {
    if ((error as Error).name === "NotFoundError") return undefined;
    throw error;
  }
}
async function write(root: any, path: string, content: Blob) {
  const parts = path.split("/");
  const dir = await dirAt(root, parts.slice(0, -1), true);
  const out = await (await dir.getFileHandle(parts[parts.length - 1], { create: true })).createWritable();
  await out.write(content);
  await out.close();
}
/** 空でないフォルダは消さない */
async function remove(root: any, path: string) {
  const parts = path.split("/");
  try {
    await (await dirAt(root, parts.slice(0, -1))).removeEntry(parts[parts.length - 1]);
  } catch (error) {
    if (!["NotFoundError", "InvalidModificationError"].includes((error as Error).name)) throw error;
  }
}

const digest = async (blob: Blob) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()))].map((n) => n.toString(16).padStart(2, "0")).join("");
const entry = (hash: string, file: File): Entry => ({ hash, time: file.lastModified, size: file.size });
const touched = (file: File, e: Entry) => file.lastModified !== e.time || file.size !== e.size;

/** 変わった分だけ書き、なくなった分は消す */
async function sync(p: Project) {
  const folder = await getFolder();
  if (!folder) return "";
  if ((await folder.queryPermission({ mode: "readwrite" })) !== "granted") return "フォルダの許可が必要です(環境設定)";
  const old = await getManifest(p.id);
  const dir = folderName(p);
  const root = await folder.getDirectoryHandle(dir, { create: true });

  const next = new Map<string, Blob>();
  const folders: string[] = [];
  const list = [];
  const files = p.files ?? [];
  for (const f of files) {
    const { data, code, blob, ...meta } = f;
    if (f.kind === "folder") {
      folders.push(pathOf(f, files).join("/"));
      list.push(meta);
      continue;
    }
    const path = pathOf(f, files);
    if (isText(f)) next.set(path.join("/"), new Blob([code ?? ""]));
    else if (data !== undefined) next.set(path.join("/"), await (await fetch(data)).blob());
    list.push({ ...meta, path });
  }
  const { updatedAt, ...body } = p;
  next.set("project.json", new Blob([JSON.stringify({ ...body, files: list }, null, 2)]));

  // 書き換え・削除の前に、外で変更されていないか調べる
  const writes: [string, Blob, string][] = [];
  const deletes: string[] = [];
  const conflicts: string[] = [];
  const result: Manifest = { dir, files: {}, folders, syncedAt: 0 };
  const before = old?.dir === dir ? old.files : {};
  for (const [path, blob] of next) {
    const hash = await digest(blob);
    const was = before[path];
    const disk = await fileAt(root, path);
    if (was && disk && was.hash === hash) { result.files[path] = was; continue; }
    if (disk && (await digest(disk)) === hash) { result.files[path] = entry(hash, disk); continue; }
    if (disk && path !== "project.json" && (!was || touched(disk, was))) conflicts.push(path);
    writes.push([path, blob, hash]);
  }
  const oldRoot = old && (old.dir === dir ? root : await folder.getDirectoryHandle(old.dir).catch(() => undefined));
  for (const [path, was] of Object.entries(old?.files ?? {})) {
    if (!oldRoot || (old!.dir === dir && next.has(path))) continue;
    const disk = await fileAt(oldRoot, path);
    if (!disk) continue;
    if (path !== "project.json" && touched(disk, was)) conflicts.push(path);
    deletes.push(path);
  }
  const overwrite = !conflicts.length ||
    await confirmDialog("フォルダ側の変更を、エディタの内容で上書きしても大丈夫か。",
      h("p", {}, `変更されているファイル: ${conflicts.join(", ")}`), h("p", {}, "「大問題だ。」を選ぶと、フォルダ側を残します。"));
  const keep = new Set(overwrite ? [] : conflicts);

  // 先に消す(大文字小文字を区別しない環境で、改名後のファイルを消さないように)
  for (const path of deletes) if (!keep.has(path)) await remove(oldRoot, path);
  for (const [path, blob, hash] of writes) {
    if (keep.has(path)) {
      // 残す。エディタで次に変更したときに、もう一度確認する
      result.files[path] = { hash, time: before[path]?.time ?? 0, size: before[path]?.size ?? -1 };
      continue;
    }
    await write(root, path, blob);
    result.files[path] = entry(hash, (await fileAt(root, path))!);
  }
  for (const path of folders) await dirAt(root, path.split("/"), true);
  if (oldRoot) {
    const stale = old!.folders.filter((f) => old!.dir !== dir || !folders.includes(f)).sort((a, b) => b.length - a.length);
    for (const path of stale) await remove(oldRoot, path);
    if (old!.dir !== dir) {
      await remove(oldRoot, "assets");
      await remove(folder, old!.dir);
    }
  }
  result.syncedAt = Date.now();
  await putManifest(p.id, result);
  return "フォルダに保存しました";
}

let timer = 0;
let pending: (() => Promise<void>) | undefined;
let queue: Promise<unknown> = Promise.resolve();

export function flushBackup() {
  clearTimeout(timer);
  if (pending) queue = queue.then(pending);
  pending = undefined;
}

/** 操作が落ち着いてから(3秒後に)保存する */
export function scheduleBackup(p: Project, report: (text: string) => void) {
  if (!supported) return;
  pending = () => sync(p).then((text) => { if (text) report(text); }, () => report("フォルダに保存できませんでした"));
  clearTimeout(timer);
  timer = window.setTimeout(flushBackup, 3000);
}

const toDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result as string);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

/** project.jsonと素材を読む。フォルダにない素材はfallbackの内容を使う */
async function read(root: any, fallback?: Project) {
  const json = await fileAt(root, "project.json");
  if (!json) return undefined;
  const project = JSON.parse(await json.text());
  const seen: Record<string, Entry> = { "project.json": entry(await digest(json), json) };
  const missing: string[] = [];
  for (const f of project.files ?? []) {
    if (!f.path) continue;
    const file = await fileAt(root, f.path.join("/"));
    const kept = fallback?.files?.find((x) => x.id === f.id);
    if (file) {
      seen[f.path.join("/")] = entry(await digest(file), file);
      if (isText(f)) f.code = await file.text();
      else f.data = await toDataUrl(file);
    } else {
      missing.push(f.name);
      if (kept) Object.assign(f, { code: kept.code, data: kept.data });
    }
    delete f.path;
  }
  return { project, seen, missing };
}

/** 開くときにフォルダの内容を読む。使わない場合はundefined */
export async function openFromFolder(browser: Project): Promise<Project | undefined> {
  flushBackup();
  await queue;
  const folder = await getFolder();
  if (!folder) return undefined;
  const manifest = await getManifest(browser.id);
  const dir = manifest?.dir ?? folderName(browser);
  const root = await folder.getDirectoryHandle(dir).catch(() => undefined);
  if (!root) return undefined;
  // ブラウザ側にフォルダへ反映していない変更がある場合は、どちらを使うか聞く
  if (manifest && browser.updatedAt > manifest.syncedAt &&
    !(await confirmDialog("フォルダから読み込んでも大丈夫か。",
      h("p", {}, "ブラウザ側に、フォルダへ未反映の変更があります。「大問題だ。」を選ぶと、ブラウザの内容を使います。")))) return undefined;
  const found = await read(root, browser);
  if (!found) return undefined;
  if (found.missing.length) alert(`フォルダにないファイルは、ブラウザの内容を使います: ${found.missing.join(", ")}`);
  const project = { ...parseProject(JSON.stringify(found.project)), id: browser.id };
  await putManifest(browser.id, {
    dir, files: found.seen, syncedAt: Date.now(),
    folders: (found.project.files ?? []).filter((f: ProjectFile) => f.kind === "folder")
      .map((f: ProjectFile) => pathOf(f, found.project.files).join("/")),
  });
  return project;
}

/** プロジェクト削除時に、このエディタが書いたファイルを消す(他のファイルは残す) */
export async function removeProjectFolder(id: string) {
  flushBackup();
  await queue;
  const folder = await getFolder();
  const manifest = await getManifest(id);
  if (!folder || !manifest) return;
  if ((await folder.queryPermission({ mode: "readwrite" })) !== "granted") return;
  const root = await folder.getDirectoryHandle(manifest.dir).catch(() => undefined);
  if (root) {
    for (const [path, was] of Object.entries(manifest.files)) {
      const disk = await fileAt(root, path);
      if (disk && (path === "project.json" || !touched(disk, was))) await remove(root, path);
    }
    for (const path of [...manifest.folders].sort((a, b) => b.length - a.length)) await remove(root, path);
    await remove(root, "assets");
    await remove(folder, manifest.dir);
  }
  await store("readwrite", (s) => s.delete(`m:${id}`));
}

/** フォルダを選んで読み込み、project.json相当の文字列を返す */
export async function readBackup() {
  const found = await read(await (window as any).showDirectoryPicker());
  if (!found) throw new Error("project.jsonがありません");
  return JSON.stringify(found.project);
}
