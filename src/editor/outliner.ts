// オブジェクト一覧(樹形図の設計者)。検索・表示の切り替え・折りたたみ・種類の表示
import { kindOf } from "../core/objectkinds";
import { generation } from "../core/hierarchy";
import type { Folder } from "../core/project";
import type { SceneObject } from "../core/scene";
import { button, h } from "./dom";

const KINDS: Record<string, string> = { camera: "カメラ", sound: "音", image: "画像", model: "3Dモデル", mesh: "結合", text: "テキスト" };

interface Options {
  objects(): SceneObject[];
  selected(): string[];
  concealed: Set<string>;
  conceal(ids: string[], hide: boolean): void;
  pick(ids: string[], additive: boolean): void;
  select(ids: string[]): void;
  menu(id: string, x: number, y: number): void;
  groupMenu(ids: string[], x: number, y: number): void;
  assign(ids: string[], master: string): void;
  folders(): Folder[];
  addFolder(parent?: string): void;
  folderMenu(id: string, x: number, y: number): void;
  toFolder(ids: string[], folder?: string): void;
  moveFolder(id: string, parent?: string): void;
}

const DRAG = "application/x-egm-object";
const FOLDER_DRAG = "application/x-egm-folder";

export function createOutliner(o: Options) {
  const collapsed = new Set<string>();
  const search = h("input", { type: "search", placeholder: "検索", ariaLabel: "オブジェクトを検索" });
  const list = h("ul", { className: "outliner" });
  const count = h("p", { className: "note" });
  search.oninput = () => render();
  // Shiftは最後に選んだ行からの範囲、Ctrlは1つずつ追加・解除
  const rows = new Map<HTMLElement, string[]>();
  let anchor = "";
  const click = (e: MouseEvent, button: HTMLElement, ids: string[]) => {
    const all = [...list.querySelectorAll<HTMLElement>(".name")];
    const from = all.findIndex((b) => rows.get(b)?.join() === anchor), to = all.indexOf(button);
    if (e.shiftKey && from >= 0) {
      o.select([...new Set(all.slice(Math.min(from, to), Math.max(from, to) + 1).flatMap((b) => rows.get(b) ?? []))]);
    } else {
      anchor = ids.join();
      o.pick(ids, e.ctrlKey || e.metaKey);
    }
  };
  const accepts = (e: DragEvent) => !!e.dataTransfer?.types.some((t) => t === DRAG || t === FOLDER_DRAG);
  /** フォルダ(省略すると一番上の階層)へのドロップ */
  const drop = (folder?: string) => (e: DragEvent) => {
    if (!accepts(e)) return;
    e.preventDefault();
    e.stopPropagation();
    const moved = e.dataTransfer!.getData(FOLDER_DRAG), id = e.dataTransfer!.getData(DRAG);
    if (moved) return o.moveFolder(moved, folder);
    const selected = o.selected();
    if (id) o.toFolder(selected.includes(id) ? selected : [id], folder);
  };
  list.ondragover = (e) => { if (accepts(e)) e.preventDefault(); };
  list.ondrop = drop();

  const row = (key: string, ids: string[], label: string, kind: string, children: HTMLLIElement[]) => {
    const hidden = ids.every((id) => o.concealed.has(id));
    const eye = button(hidden ? "🚫" : "👁", () => o.conceal(ids, !hidden), "eye");
    eye.ariaLabel = hidden ? "表示する" : "一時的に非表示";
    const closed = collapsed.has(key) && !search.value;
    const toggle = button(closed ? "▸" : "▾", () => {
      if (!collapsed.delete(key)) collapsed.add(key);
      render();
    }, "toggle");
    toggle.ariaLabel = closed ? "開く" : "折りたたむ";
    if (!children.length) toggle.style.visibility = "hidden";
    const name = button(label, () => {}, "name");
    name.onclick = (e) => click(e, name, ids);
    rows.set(name, ids);
    name.ariaPressed = String(ids.every((id) => o.selected().includes(id)));
    const line = h("div", { className: "outliner-row" }, eye, toggle, name, h("small", {}, kind));
    return { name, item: h("li", {}, line, ...(children.length && !closed ? [h("ul", {}, ...children)] : [])) };
  };

  function render() {
    const objects = o.objects();
    const word = search.value.trim().toLowerCase();
    const maidsOf = (id: string) => objects.filter((x) => x.master === id);
    const matches = (x: SceneObject): boolean => !word || x.name.toLowerCase().includes(word) || maidsOf(x.id).some(matches);
    const item = (x: SceneObject): HTMLLIElement => {
      const gen = generation(objects, x.id);
      const { name, item: li } = row(x.id, [x.id], `${gen > 1 ? `gen${gen} ` : ""}${x.name}`, KINDS[x.type] ?? kindOf(x.type)?.label ?? "図形", nodes(maidsOf(x.id)));
      name.oncontextmenu = (e) => { e.preventDefault(); o.menu(x.id, e.clientX, e.clientY); };
      name.draggable = true;
      name.ondragstart = (e) => e.dataTransfer!.setData(DRAG, x.id);
      name.ondragover = (e) => e.dataTransfer?.types.includes(DRAG) && e.preventDefault();
      name.ondrop = (e) => {
        const id = e.dataTransfer?.getData(DRAG);
        if (!id || id === x.id) return;
        e.preventDefault();
        e.stopPropagation();
        // 選択中のものをドラッグした場合は、選択全体を移す
        const selected = o.selected();
        o.assign(selected.includes(id) && !selected.includes(x.id) ? selected : [id], x.id);
      };
      return li;
    };
    let number = 0;
    /** 同じmasterを持つ兄弟を並べる。グループは兄弟の中でまとめる */
    function nodes(siblings: SceneObject[]): HTMLLIElement[] {
      const groups = new Map<string, SceneObject[]>();
      for (const x of siblings) if (x.group) groups.set(x.group, [...(groups.get(x.group) ?? []), x]);
      // 1個だけ残ったグループは表示しない
      for (const [key, members] of groups) if (members.length < 2) groups.delete(key);
      const grouped = [...groups].flatMap(([key, members]) => {
        number++;
        const shown = members.filter(matches);
        if (!shown.length) return [];
        const ids = members.map((x) => x.id);
        const { name, item: li } = row(key, ids, `📦 グループ${number}`, "グループ", shown.map(item));
        name.oncontextmenu = (e) => { e.preventDefault(); o.groupMenu(ids, e.clientX, e.clientY); };
        return [li];
      });
      return [...grouped, ...siblings.filter((x) => !groups.has(x.group!) && matches(x)).map(item)];
    }
    const folders = o.folders();
    const known = new Set(folders.map((f) => f.id));
    const roots = objects.filter((x) => !x.master);
    const within = (f: Folder): SceneObject[] => [...roots.filter((x) => x.folder === f.id), ...folders.filter((c) => c.parent === f.id).flatMap(within)];
    const folderNodes = (parent?: string): HTMLLIElement[] => folders.filter((f) => (known.has(f.parent!) ? f.parent : undefined) === parent).flatMap((f) => {
      const children = [...folderNodes(f.id), ...nodes(roots.filter((x) => x.folder === f.id))];
      if (word && !children.length && !f.name.toLowerCase().includes(word)) return [];
      const ids = within(f).map((x) => x.id);
      const { name, item: li } = row(f.id, ids.length ? ids : [f.id], `📁 ${f.name}`, "フォルダ", children);
      name.onclick = (e) => click(e, name, ids);
      rows.set(name, ids);
      name.ariaPressed = "false";
      name.oncontextmenu = (e) => { e.preventDefault(); o.folderMenu(f.id, e.clientX, e.clientY); };
      name.draggable = true;
      name.ondragstart = (e) => e.dataTransfer!.setData(FOLDER_DRAG, f.id);
      name.ondragover = (e) => { if (accepts(e)) e.preventDefault(); };
      name.ondrop = drop(f.id);
      return [li];
    });
    for (const key of [...rows.keys()]) if (!key.isConnected) rows.delete(key);
    list.replaceChildren(...folderNodes(), ...nodes(roots.filter((x) => !known.has(x.folder!))));
    count.textContent = `${objects.length}個のオブジェクト(${o.selected().length}個を選択中)`;
  }

  return { element: h("div", { className: "outliner-pane" }, h("div", { className: "outliner-head" }, search, button("📁＋", () => o.addFolder(), "add-folder")), list, count), render };
}
