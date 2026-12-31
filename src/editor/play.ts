// 再生は独立したウィンドウで行う。ログの引き出しは Tab+Ctrl+L(または Ctrl+Shift+L)で出す
import type { ErrorPlace, GameData } from "../runtime/player";
import { closeWindow, openWindow } from "./windows";

const SIDES = { right: "右", left: "左", top: "上", bottom: "下" };
type Side = keyof typeof SIDES;
const KEY = "egm-log-side";

/** クリックの処理中に呼ぶ(後からだとブラウザに止められる) */
export function openPlayWindow(screen: { width: number; height: number }) {
  const scale = Math.min(1, (window.screen.availWidth * 0.9) / screen.width, (window.screen.availHeight * 0.85) / screen.height);
  const win = openWindow("再生", screen.width * scale, screen.height * scale, false);
  if (win) win.document.body.className = "play-window";
  return win;
}

export function play(win: Window, data: GameData, onClose: () => void, onLog: (text: string, error: boolean, place?: ErrorPlace) => void, showLog = false) {
  const doc = win.document;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = "") => {
    const node = doc.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  };
  const frame = el("iframe");
  frame.title = "ゲーム画面";
  frame.setAttribute("sandbox", "allow-scripts"); // allow-same-originは付けない
  frame.allow = "autoplay; fullscreen"; // 環境音と全画面表示
  frame.srcdoc = `<!doctype html><meta charset="utf-8"><style>body{margin:0;overflow:hidden}canvas{display:block}</style>
<body><script src="${new URL("/runtime.js", location.href)}"></script></body>`;

  const list = el("ol", "console");
  const handle = el("button", "drawer-handle");
  handle.type = "button";
  handle.title = "クリックで開閉、右クリックで位置を変更";
  const drawer = el("div", "drawer");
  drawer.hidden = true;
  drawer.append(handle, list);
  const menu = el("div", "menu popup");
  menu.hidden = true;

  let side: Side = "right";
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && saved in SIDES) side = saved as Side;
  } catch { /* 保存できない環境では右 */ }
  let open = false;
  const layout = () => {
    drawer.dataset.side = side;
    drawer.classList.toggle("open", open);
    handle.textContent = "ログ";
  };
  const show = () => {
    open = !!drawer.hidden || !open;
    drawer.hidden = false;
    layout();
  };
  handle.onclick = () => { open = !open; layout(); frame.focus(); };
  handle.oncontextmenu = (e) => {
    e.preventDefault();
    menu.replaceChildren(...(Object.keys(SIDES) as Side[]).map((s) => {
      const b = el("button", "", `${s === side ? "✓ " : ""}${SIDES[s]}に表示`);
      b.type = "button";
      b.onclick = () => {
        side = s;
        menu.hidden = true;
        try { localStorage.setItem(KEY, s); } catch { /* 今回だけ反映 */ }
        layout();
      };
      return b;
    }));
    menu.hidden = false;
    menu.style.left = `${Math.min(e.clientX, win.innerWidth - menu.offsetWidth - 4)}px`;
    menu.style.top = `${Math.min(e.clientY, win.innerHeight - menu.offsetHeight - 4)}px`;
  };
  doc.addEventListener("pointerdown", (e) => { if (!menu.contains(e.target as Node)) menu.hidden = true; });

  let tab = false;
  doc.addEventListener("keydown", (e) => {
    if (e.code === "Tab") { tab = true; e.preventDefault(); }
    if (e.code === "KeyL" && e.ctrlKey && (tab || e.shiftKey)) { e.preventDefault(); show(); }
  });
  doc.addEventListener("keyup", (e) => { if (e.code === "Tab") tab = false; });

  win.addEventListener("message", (e) => {
    if (e.source !== frame.contentWindow) return;
    const { egm, text, place } = e.data ?? {};
    if (egm === "ready") { frame.contentWindow!.postMessage({ egmData: data }, "*"); frame.focus(); }
    else if (egm === "drawer") show();
    else if (egm === "log" || egm === "error") {
      list.append(el("li", egm === "error" ? "danger" : "", String(text)));
      onLog(String(text), egm === "error", place);
      if (list.children.length > 500) list.firstChild!.remove();
      list.scrollTop = list.scrollHeight;
    }
  });

  let done = false;
  const close = () => {
    if (done) return;
    done = true;
    clearInterval(watch);
    removeEventListener("pagehide", close);
    closeWindow(win);
    onClose();
  };
  const watch = setInterval(() => { if (win.closed) close(); }, 300);
  addEventListener("pagehide", close);
  doc.body.append(frame, drawer, menu);
  if (showLog) show();
  return close;
}
