// 編集操作のショートカットキー。このブラウザに保存する(カメラの移動キーは「キー設定」)
import { dialog, h } from "./dom";

const ACTIONS = { undo: "MANDAM(元に戻す)", redo: "キング・クリムゾン(やり直し)", duplicate: "複製",
  selectAll: "すべて選択", delete: "削除", search: "検索・コマンド" } as const;
export type Shortcut = keyof typeof ACTIONS;
const DEFAULTS: Record<Shortcut, string> = { undo: "Ctrl+KeyZ", redo: "Ctrl+KeyY", duplicate: "Ctrl+KeyD",
  selectAll: "Ctrl+KeyA", delete: "Delete", search: "Ctrl+KeyP" };
const STORE = "egm-shortcuts";
// ブラウザが先に使うので、割り当てても動かないキー
const RESERVED = ["Ctrl+KeyW", "Ctrl+KeyT", "Ctrl+KeyN", "Ctrl+Shift+KeyW", "Ctrl+Shift+KeyT", "Ctrl+Shift+KeyN"];

let cache: Record<Shortcut, string> | undefined;
const load = () => {
  if (cache) return cache;
  try { return (cache = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORE) ?? "{}") }); }
  catch { return (cache = { ...DEFAULTS }); }
};

const combo = (e: KeyboardEvent) => `${e.ctrlKey || e.metaKey ? "Ctrl+" : ""}${e.altKey ? "Alt+" : ""}${e.shiftKey ? "Shift+" : ""}${e.code}`;
const show = (key: string) => key.replace(/(Key|Digit)(?=\w+$)/, "");
export const shortcutLabel = (action: Shortcut) => show(load()[action]);

/** 押されたキーに割り当てた操作。初期設定のままなら、BackspaceとCtrl+Shift+Zも使える */
export function shortcutOf(e: KeyboardEvent): Shortcut | undefined {
  const keys = load(), pressed = combo(e);
  const found = (Object.keys(ACTIONS) as Shortcut[]).find((a) => keys[a] === pressed);
  if (found) return found;
  if (keys.delete === DEFAULTS.delete && e.code === "Backspace" && !e.ctrlKey && !e.metaKey && !e.altKey) return "delete";
  if (keys.redo === DEFAULTS.redo && pressed === "Ctrl+Shift+KeyZ") return "redo";
}

export async function shortcutSettings(report: (text: string) => void) {
  const next = { ...load() };
  const rows = (Object.keys(ACTIONS) as Shortcut[]).map((action) => {
    const input = h("input", { readOnly: true, value: show(next[action]) });
    input.onkeydown = (e) => {
      if (["Tab", "Escape", "Enter"].includes(e.code) || /^(Control|Shift|Alt|Meta)/.test(e.code)) return;
      e.preventDefault();
      e.stopPropagation();
      next[action] = combo(e);
      input.value = show(next[action]);
    };
    return h("label", {}, ACTIONS[action], input);
  });
  const reset = h("input", { type: "checkbox" });
  if (!(await dialog("ショートカット設定", "保存", h("p", { className: "note" }, "欄を選んで、割り当てたいキーを押してください。"),
    ...rows, h("label", { className: "check" }, reset, "初期設定に戻す")))) return;
  const result = reset.checked ? DEFAULTS : next;
  const values = Object.values(result) as string[];
  // 1文字だけのキーは、G・R・Sやカメラ移動とぶつかる
  if (values.some((k) => !/^(Ctrl\+|Alt\+)|^(Shift\+)?(Delete|F\d+)$/.test(k))) return report("Ctrl・Altと組み合わせるか、Delete・Fキーを使ってください");
  if (values.some((k) => RESERVED.includes(k))) return report("ブラウザが使うキーは割り当てられません");
  if (new Set(values).size < values.length) return report("同じキーが重複しているため、保存しませんでした");
  cache = { ...result };
  try { localStorage.setItem(STORE, JSON.stringify(cache)); } catch { /* 今の画面では使える */ }
  report("ショートカットを保存しました");
}
