// ウィンドウの配置に名前を付けて、このブラウザに保存する
import { button, dialog, h } from "./dom";

export interface Layout { swap: boolean; hidden: Record<string, boolean>; sizes: Record<string, number> }
const STORE = "egm-layouts";

export function loadLayouts(): Record<string, Layout> {
  try { return JSON.parse(localStorage.getItem(STORE) ?? "{}") ?? {}; }
  catch { return {}; }
}
const store = (layouts: Record<string, Layout>) => {
  try { localStorage.setItem(STORE, JSON.stringify(layouts)); return true; }
  catch { return false; }
};

export async function saveLayout(current: Layout) {
  const input = h("input", { required: true, maxLength: 30, placeholder: "モデリング用 など" });
  if (!(await dialog("レイアウトを保存", "保存", h("label", {}, "名前(同じ名前は上書き)", input)))) return;
  const name = input.value.trim();
  if (name) store({ ...loadLayouts(), [name]: current });
}

export async function removeLayout() {
  const layouts = loadLayouts();
  const list = h("div", { className: "search-list" }, ...Object.keys(layouts).map((name) => {
    const b = button(`「${name}」を削除`, () => {
      delete layouts[name];
      store(layouts);
      b.remove();
    });
    return b;
  }));
  await dialog("保存したレイアウト", "閉じる", list);
}
