// 指定したローカルフォルダへの保存と、そこからの復元(File System Access API: Chrome / Edge)
import type { Project } from "./project";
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

/** 前回書いた内容。変わっていないファイルは書き直さない */
const written = new Map<string, string>();

export async function chooseFolder() {
  const handle = await (window as any).showDirectoryPicker({ mode: "readwrite" });
  await store("readwrite", (s) => s.put(handle, "backup"));
  written.clear();
}
export const clearFolder = () => store("readwrite", (s) => s.delete("backup"));
export const allowFolder = async () => (await getFolder())?.requestPermission({ mode: "readwrite" });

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

async function write(root: any, path: string[], content: string | Blob) {
  let dir = root;
  for (const part of path.slice(0, -1)) dir = await dir.getDirectoryHandle(part, { create: true });
  const out = await (await dir.getFileHandle(path[path.length - 1], { create: true })).createWritable();
  await out.write(content);
  await out.close();
}

async function backup(p: Project) {
  const folder = await getFolder();
  if (!folder) return "";
  if ((await folder.queryPermission({ mode: "readwrite" })) !== "granted") return "フォルダの許可が必要です(環境設定)";
  const name = `${safe(p.name)}_${p.id.slice(0, 8)}`;
  const root = await folder.getDirectoryHandle(name, { create: true });
  const files = p.files ?? [];
  const list = [];
  for (const f of files) {
    const { data, code, blob, ...meta } = f;
    if (f.kind === "folder") { list.push(meta); continue; }
    const path = pathOf(f, files);
    const text = f.kind === "js" || f.kind === "bp" || f.kind === "struct";
    const body = text ? code ?? "" : data;
    const key = `${name}/${path.join("/")}`;
    if (body !== undefined && written.get(key) !== body) {
      await write(root, path, text ? body : await (await fetch(body)).blob());
      written.set(key, body);
    }
    list.push({ ...meta, path });
  }
  await write(root, ["project.json"], JSON.stringify({ ...p, files: list }, null, 2));
  return "フォルダにも保存しました";
}

let timer = 0;
let pending: (() => Promise<void>) | undefined;
let queue = Promise.resolve();

export function flushBackup() {
  clearTimeout(timer);
  if (pending) queue = queue.then(pending);
  pending = undefined;
}

/** 操作が落ち着いてから(3秒後に)保存する */
export function scheduleBackup(p: Project, report: (text: string) => void) {
  if (!supported) return;
  pending = () => backup(p).then((text) => { if (text) report(text); }, () => report("フォルダに保存できませんでした"));
  clearTimeout(timer);
  timer = window.setTimeout(flushBackup, 3000);
}

/** バックアップしたプロジェクトのフォルダを読み、project.json相当の文字列を返す */
export async function readBackup() {
  const root = await (window as any).showDirectoryPicker();
  const read = async (path: string[]) => {
    let dir = root;
    for (const part of path.slice(0, -1)) dir = await dir.getDirectoryHandle(part);
    return (await dir.getFileHandle(path[path.length - 1])).getFile() as Promise<File>;
  };
  const project = JSON.parse(await (await read(["project.json"])).text());
  for (const f of project.files ?? []) {
    if (!f.path) continue;
    const file = await read(f.path);
    delete f.path;
    if (f.kind === "js" || f.kind === "bp" || f.kind === "struct") f.code = await file.text();
    else f.data = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result as string);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(file);
    });
  }
  return JSON.stringify(project);
}
