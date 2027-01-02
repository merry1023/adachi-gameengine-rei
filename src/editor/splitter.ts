// ウィンドウの端をドラッグして大きさを変える。大きさはこのブラウザに保存する
import { h } from "./dom";

const STORE = "egm-panel-size";
const PANELS = {
  nav: { variable: "--nav-w", area: "nav", min: 120 },
  aside: { variable: "--aside-w", area: "aside", min: 180 },
  content: { variable: "--content-h", area: "content", min: 80 },
};
type Panel = keyof typeof PANELS;

export function createSplitters(editor: HTMLElement, elements: Record<Panel, HTMLElement>) {
  let sizes: Partial<Record<Panel, number>> = {};
  try { sizes = JSON.parse(localStorage.getItem(STORE) ?? "{}") ?? {}; } catch { /* 初期の大きさを使う */ }
  const apply = () => {
    for (const [key, panel] of Object.entries(PANELS)) {
      const size = sizes[key as Panel];
      if (Number.isFinite(size)) editor.style.setProperty(panel.variable, `${size}px`);
      else editor.style.removeProperty(panel.variable);
    }
  };
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(sizes)); } catch { /* 今の画面では有効 */ } };
  apply();

  for (const key of Object.keys(PANELS) as Panel[]) {
    const bar = h("div", { className: `splitter split-${PANELS[key].area}`, title: "ドラッグで大きさを変更(ダブルクリックで元に戻す)" });
    let from: { x: number; y: number; size: number; sign: number } | undefined;
    bar.onpointerdown = (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      bar.setPointerCapture(e.pointerId);
      const r = elements[key].getBoundingClientRect();
      const swapped = editor.classList.contains("swap");
      // 下のウィンドウは上へ、左右は中央へ向かって引くと大きくなる
      const sign = key === "content" ? -1 : (key === "nav") !== swapped ? 1 : -1;
      from = { x: e.clientX, y: e.clientY, size: key === "content" ? r.height : r.width, sign };
    };
    bar.onpointermove = (e) => {
      if (!from) return;
      const moved = key === "content" ? e.clientY - from.y : e.clientX - from.x;
      const max = key === "content" ? innerHeight * 0.6 : innerWidth * 0.35;
      sizes[key] = Math.round(Math.max(PANELS[key].min, Math.min(max, from.size + moved * from.sign)));
      apply();
    };
    bar.onlostpointercapture = () => { if (from) { from = undefined; save(); } };
    bar.ondblclick = () => { delete sizes[key]; apply(); save(); };
    editor.append(bar);
  }
  return {
    reset() { sizes = {}; apply(); save(); },
    get: () => ({ ...sizes }) as Record<string, number>,
    set(next: Record<string, number>) { sizes = { ...next }; apply(); save(); },
  };
}

/** 上下の境目。lowerの高さを変えて、このブラウザに保存する */
export function createRowSplitter(lower: HTMLElement) {
  const KEY = "egm-manager-height";
  const set = (size?: number) => {
    lower.style.height = size ? `${size}px` : "";
    try {
      if (size) localStorage.setItem(KEY, String(size));
      else localStorage.removeItem(KEY);
    } catch { /* 今の画面では有効 */ }
  };
  try {
    const saved = Number(localStorage.getItem(KEY));
    if (saved > 0) lower.style.height = `${saved}px`;
  } catch { /* 初期の高さを使う */ }
  const bar = h("div", { className: "row-splitter", title: "ドラッグで高さを変更(ダブルクリックで元に戻す)" });
  let from: { y: number; size: number } | undefined;
  bar.onpointerdown = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    bar.setPointerCapture(e.pointerId);
    from = { y: e.clientY, size: lower.offsetHeight };
  };
  bar.onpointermove = (e) => {
    if (!from) return;
    const max = (lower.parentElement?.clientHeight ?? 600) - 160; // 一覧の分を残す
    set(Math.round(Math.max(80, Math.min(max, from.size + from.y - e.clientY))));
  };
  bar.onlostpointercapture = () => { from = undefined; };
  bar.ondblclick = () => set();
  return bar;
}
