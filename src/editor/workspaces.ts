// パネルの配置(表示・左右・大きさ)に名前を付けて、このブラウザに保存する
import { confirmDialog, dialog, h } from "./dom";

const STORE = "egm-workspaces";
export interface Layout { hidden: Record<string, boolean>; swap: boolean; sizes: Record<string, number> }

function load(): [string, Layout][] {
  try {
    const list = JSON.parse(localStorage.getItem(STORE) ?? "[]");
    return Array.isArray(list) ? list.filter((x) => typeof x?.[0] === "string" && x[1]?.hidden && x[1].sizes) : [];
  } catch {
    return [];
  }
}
const store = (list: [string, Layout][], report: (text: string) => void) => {
  try { localStorage.setItem(STORE, JSON.stringify(list)); } catch { report("配置を保存できませんでした"); }
};

export function workspaceItems(current: () => Layout, apply: (layout: Layout) => void, report: (text: string) => void): [string, () => void][] {
  const saveAs = async () => {
    const name = h("input", { maxLength: 30, placeholder: "例: BP編集用" });
    if (!(await dialog("今の配置を保存", "保存", h("label", {}, "名前(同じ名前は上書き)", name))) || !name.value.trim()) return;
    store([...load().filter(([n]) => n !== name.value.trim()), [name.value.trim(), current()]], report);
  };
  const remove = async (name: string) => {
    if (await confirmDialog(`配置「${name}」を削除しても大丈夫か。`)) store(load().filter(([n]) => n !== name), report);
  };
  return [
    ["今の配置を保存…", () => void saveAs()],
    ...load().flatMap(([name, layout]): [string, () => void][] => [
      [`配置「${name}」にする`, () => apply(layout)],
      [`配置「${name}」を削除`, () => void remove(name)],
    ]),
  ];
}
