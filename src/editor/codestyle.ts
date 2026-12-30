// コード・テキストエディタの色とフォント(この端末のブラウザに保存)
import { Compartment } from "@codemirror/state";
import { oneDark } from "@codemirror/theme-one-dark";
import type { EditorView } from "@codemirror/view";
import { dialog, h } from "./dom";

interface Style { theme: string; font: string; size: number; bg: string; fg: string }
const KEY = "egm-code-style";
const DEFAULT: Style = { theme: "auto", font: "monospace", size: 14, bg: "", fg: "" };
const FONTS = [["monospace", "標準の等幅"], ["Consolas, monospace", "Consolas"], ["'Courier New', monospace", "Courier New"],
  ["'BIZ UDGothic', monospace", "BIZ UDゴシック"], ["system-ui, sans-serif", "画面と同じ(等幅ではない)"]];

function load(): Style {
  try { return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; }
  catch { return DEFAULT; }
}
let current = load();
const views = new Set<EditorView>();
const slot = new Compartment();
const dark = matchMedia("(prefers-color-scheme: dark)");
const theme = () => (current.theme === "dark" || (current.theme === "auto" && dark.matches) ? oneDark : []);

function applyVars() {
  const root = document.documentElement;
  root.style.setProperty("--code-font", current.font);
  root.style.setProperty("--code-size", `${current.size}px`);
  for (const [name, value] of [["--code-bg", current.bg], ["--code-fg", current.fg]]) {
    if (value) root.style.setProperty(name, value);
    else root.style.removeProperty(name);
  }
}
function refresh() {
  applyVars();
  views.forEach((v) => { v.dispatch({ effects: slot.reconfigure(theme()) }); v.requestMeasure(); });
}
applyVars();
dark.addEventListener("change", refresh);

export const codeTheme = () => slot.of(theme());
/** 開いているエディタを登録する。戻り値で解除 */
export function watchCode(view: EditorView) {
  views.add(view);
  return () => void views.delete(view);
}

export async function codeStyleSettings() {
  const select = (value: string, list: string[][]) => {
    const s = h("select", {}, ...list.map(([v, label]) => h("option", { value: v }, label)));
    s.value = value;
    return s;
  };
  const mode = select(current.theme, [["auto", "画面に合わせる"], ["light", "ライト"], ["dark", "ダーク"]]);
  const font = select(current.font, FONTS);
  const size = h("input", { type: "number", min: "10", max: "32", required: true, value: String(current.size) });
  // 色はチェックした場合だけ上書きする
  const color = (label: string, value: string, fallback: string) => {
    const use = h("input", { type: "checkbox", checked: !!value });
    const input = h("input", { type: "color", value: value || fallback });
    input.oninput = () => { use.checked = true; };
    return { row: h("label", {}, label, h("span", {}, use, "指定する ", input)), get: () => (use.checked ? input.value : "") };
  };
  const bg = color("背景色", current.bg, "#1e1e1e");
  const fg = color("文字色", current.fg, "#e6e6e6");
  if (!(await dialog("コード表示", "保存", h("label", {}, "テーマ", mode), h("label", {}, "フォント", font),
    h("label", {}, "文字の大きさ", size), bg.row, fg.row))) return;
  current = { theme: mode.value, font: font.value, size: Number(size.value) || 14, bg: bg.get(), fg: fg.get() };
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* 保存できなくても今の画面では使える */ }
  refresh();
}
