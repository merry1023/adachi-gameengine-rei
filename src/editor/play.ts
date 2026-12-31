import type { ErrorPlace, GameData } from "../runtime/player";
import { button, h } from "./dom";

export function play(data: GameData, screen: { width: number; height: number }, onClose: () => void, onLog: (text: string, error: boolean, place?: ErrorPlace) => void) {
  const frame = h("iframe", { title: "ゲーム画面" });
  frame.setAttribute("sandbox", "allow-scripts"); // allow-same-originは付けない
  frame.allow = "autoplay"; // 環境音を鳴らす
  frame.style.aspectRatio = `${screen.width} / ${screen.height}`;
  frame.style.width = `min(100%, ${(62 * screen.width) / screen.height}vh)`;
  frame.srcdoc = `<!doctype html><meta charset="utf-8"><style>body{margin:0;overflow:hidden}canvas{display:block}</style>
<body><script src="${new URL("/runtime.js", location.href)}"></script></body>`;
  const log = h("ol", { className: "console" });
  const d = h("dialog", { className: "play-dialog" },
    h("div", { className: "row" }, button("■ 停止", () => d.close(), "primary"), h("span", {}, "ゲーム画面をクリックするとキー入力できます")),
    frame, log);
  const abort = new AbortController();
  addEventListener("message", (e) => {
    if (e.source !== frame.contentWindow) return;
    const { egm, text, place } = e.data ?? {};
    if (egm === "ready") { frame.contentWindow!.postMessage({ egmData: data }, "*"); frame.focus(); }
    else if (egm === "restart") frame.srcdoc = `${frame.srcdoc}`; // 読み直すと最初から
    else if (egm === "log" || egm === "error") {
      log.append(h("li", { className: egm === "error" ? "danger" : "" }, String(text)));
      onLog(String(text), egm === "error", place);
      if (log.children.length > 200) log.firstChild!.remove();
      log.scrollTop = log.scrollHeight;
    }
  }, { signal: abort.signal });
  d.onclose = () => { abort.abort(); d.remove(); onClose(); };
  document.body.append(d);
  d.showModal();
}
