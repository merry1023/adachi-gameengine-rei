import { TEMPLATE, type ProjectFile } from "../core/files";
import { button, dialog, h } from "./dom";

interface Options {
  files(): ProjectFile[];
  save(): void;
  open(file: ProjectFile): void;
  usage(id: string): string;
  removed(): void;
}

export const FILE_DRAG = "application/x-egm-file";
const icon = (f: ProjectFile) => (f.kind === "folder" ? "📁" : "📜");

export function createContent(o: Options) {
  let folder: string | undefined;
  const path = h("nav", { className: "crumbs" });
  const grid = h("div", { className: "tiles" });
  const search = h("input", { type: "search", placeholder: "検索" });
  search.oninput = () => render();
  const menu = h("div", { className: "menu", hidden: true });

  const changed = () => { o.save(); render(); };

  const ask = async (title: string, value: string) => {
    const input = h("input", { value, required: true, maxLength: 60 });
    return (await dialog(title, "決定", h("label", {}, "名前", input))) ? input.value.trim() : "";
  };
  const unique = (name: string, self?: string) => {
    const ext = name.endsWith(".js") ? ".js" : "";
    const stem = name.slice(0, name.length - ext.length);
    let result = name;
    for (let n = 2; o.files().some((f) => f.id !== self && f.parent === folder && f.name === result); n++) result = `${stem} ${n}${ext}`;
    return result;
  };
  const create = async (kind: ProjectFile["kind"]) => {
    let name = await ask(kind === "js" ? "新しいjsファイル" : "新しいフォルダ", kind === "js" ? "script.js" : "新しいフォルダ");
    if (!name) return;
    if (kind === "js" && !name.endsWith(".js")) name += ".js";
    o.files().push({ id: crypto.randomUUID(), name: unique(name), kind, parent: folder, ...(kind === "js" && { code: TEMPLATE }) });
    changed();
  };
  const rename = async (f: ProjectFile) => {
    let name = await ask("名前を変更", f.name);
    if (!name) return;
    if (f.kind === "js" && !name.endsWith(".js")) name += ".js";
    f.name = unique(name, f.id);
    changed();
  };
  const remove = async (f: ProjectFile) => {
    const ids = new Set([f.id]);
    for (let size = 0; size !== ids.size; ) {
      size = ids.size;
      o.files().forEach((x) => x.parent && ids.has(x.parent) && ids.add(x.id));
    }
    const used = [...ids].map(o.usage).filter((u) => u !== "なし").join("、");
    if (!(await dialog(`「${f.name}」を削除しますか?`, "削除する",
      h("p", {}, (f.kind === "folder" ? "中のファイルも削除します。" : "") + (used ? `使用中: ${used}。` : "") + "元に戻せません。")))) return;
    const files = o.files();
    for (let i = files.length - 1; i >= 0; i--) if (ids.has(files[i].id)) files.splice(i, 1);
    o.removed();
    render();
  };

  const showMenu = (e: MouseEvent, items: [string, () => void][]) => {
    e.preventDefault();
    e.stopPropagation();
    menu.replaceChildren(...items.map(([label, run]) => button(label, () => { menu.hidden = true; run(); })));
    menu.hidden = false;
    menu.style.left = `${Math.min(e.clientX, innerWidth - 170)}px`;
    menu.style.top = `${Math.min(e.clientY, innerHeight - menu.offsetHeight - 8)}px`;
  };
  const newItems: [string, () => void][] = [["新しいjsファイル", () => create("js")], ["新しいフォルダ", () => create("folder")]];

  const dropInto = (el: HTMLElement, parent?: string) => {
    el.ondragover = (e) => e.dataTransfer?.types.includes(FILE_DRAG) && e.preventDefault();
    el.ondrop = (e) => {
      const f = o.files().find((x) => x.id === e.dataTransfer?.getData(FILE_DRAG));
      if (!f) return;
      e.preventDefault();
      // フォルダを自分の中へは移動しない
      for (let p = parent; p; p = o.files().find((x) => x.id === p)?.parent) if (p === f.id) return;
      f.parent = parent;
      f.name = o.files().some((x) => x !== f && x.parent === parent && x.name === f.name) ? `移動した ${f.name}` : f.name;
      changed();
    };
  };
  const go = (id?: string) => { folder = id; search.value = ""; render(); };

  function render() {
    const files = o.files();
    const trail: ProjectFile[] = [];
    for (let p = folder; p; ) {
      const f = files.find((x) => x.id === p);
      if (!f) break;
      trail.unshift(f);
      p = f.parent;
    }
    path.replaceChildren(...[undefined, ...trail].map((f) => {
      const b = button(f?.name ?? "アセット", () => go(f?.id));
      dropInto(b, f?.id);
      return b;
    }));
    const q = search.value.toLowerCase();
    const shown = files.filter((f) => (q ? f.name.toLowerCase().includes(q) : f.parent === folder))
      .sort((a, b) => Number(b.kind === "folder") - Number(a.kind === "folder") || a.name.localeCompare(b.name, "ja"));
    grid.replaceChildren(...shown.map((f) => {
      const open = () => (f.kind === "folder" ? go(f.id) : o.open(f));
      const b = button(`${icon(f)} ${f.name}`, () => {});
      b.ondblclick = open;
      b.onkeydown = (e) => e.key === "Enter" && (e.preventDefault(), open());
      b.draggable = true;
      b.ondragstart = (e) => e.dataTransfer!.setData(FILE_DRAG, f.id);
      b.oncontextmenu = (e) => showMenu(e, [["開く", open], ["名前を変更", () => rename(f)], ["削除", () => remove(f)]]);
      if (f.kind === "folder") dropInto(b, f.id);
      return b;
    }));
    if (!shown.length) grid.append(h("p", {}, q ? "見つかりません。" : "右クリックか＋でファイルを作れます。"));
  }

  grid.oncontextmenu = (e) => showMenu(e, newItems);
  const element = h("div", { className: "content" },
    h("div", { className: "toolbar" }, button("＋", () => {}), path, search), grid, menu);
  const plus = element.querySelector("button")!;
  plus.ariaLabel = "新規作成";
  plus.onclick = (e) => showMenu(e, newItems);
  element.onkeydown = (e) => e.stopPropagation(); // Deleteなどでオブジェクトが消えないように
  const abort = new AbortController();
  addEventListener("pointerdown", (e) => { if (!menu.contains(e.target as Node)) menu.hidden = true; }, { signal: abort.signal });
  return { element, render, dispose: () => abort.abort() };
}
