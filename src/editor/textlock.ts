// エディタ内の文字は選択できない。Bキーを押しながらドラッグすると選択できる
import { listenAll } from "./windows";

export function lockTextSelection() {
  const set = (e: Event, on: boolean) => (e.target as Node & { ownerDocument?: Document }).ownerDocument?.body.classList.toggle("allow-select", on);
  listenAll("keydown", (e) => {
    const t = e.target as HTMLElement;
    if (e.code === "KeyB" && !e.ctrlKey && !e.metaKey && !t.closest?.("input, textarea, .cm-editor")) set(e, true);
  });
  listenAll("keyup", (e) => { if (e.code === "KeyB") set(e, false); });
  listenAll("focusout", (e) => { if (!e.relatedTarget) set(e, false); });
}
