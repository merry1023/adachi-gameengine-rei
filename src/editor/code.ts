import { redo } from "@codemirror/commands";
import { keymap } from "@codemirror/view";
import { timeFx } from "./timefx";
import { javascript } from "@codemirror/lang-javascript";
import { hoverTooltip } from "@codemirror/view";
import { basicSetup, EditorView } from "codemirror";
import { codeTheme, watchCode } from "./codestyle";
import { h } from "./dom";
import { SYNC_HINTS } from "../core/hints";

// game.wait や game.audio.lyricTime などに重ねるとヒントを出す
const syncHint = hoverTooltip((view, pos) => {
  const line = view.state.doc.lineAt(pos);
  for (const found of line.text.matchAll(/\bgame\.(?:audio\.)?(lyricTime|lyricGap|bgmTime|wait)\b/g)) {
    const from = line.from + found.index, to = from + found[0].length;
    if (pos < from || pos > to) continue;
    return { pos: from, end: to, create: () => ({ dom: h("div", { className: "sync-hint" }, SYNC_HINTS[found[1]]) }) };
  }
  return null;
});

/** onInputは入力のたび、onSaveは少し手が止まったときに呼ぶ */
export function createCodeView(text: string, onInput: (text: string) => void, onSave: () => void, js = true) {
  const element = h("div", { className: "code" });
  let timer = 0;
  let pending: string | undefined;
  const flush = () => {
    if (pending === undefined) return;
    clearTimeout(timer);
    onInput(pending);
    pending = undefined;
    onSave();
  };
  const view = new EditorView({
    doc: text,
    parent: element,
    extensions: [keymap.of([{ key: "Mod-Shift-z", run: redo, preventDefault: true }]), basicSetup, codeTheme(), js ? [javascript(), syncHint] : EditorView.lineWrapping, EditorView.updateListener.of((u) => {
      for (const t of u.transactions) if (t.isUserEvent("undo") || t.isUserEvent("redo")) timeFx(t.isUserEvent("undo") ? "undo" : "redo");
      if (!u.docChanged) return;
      pending = u.state.doc.toString();
      if (js) onInput(pending); // 再生にすぐ反映する
      clearTimeout(timer);
      timer = window.setTimeout(flush, 400);
    })],
  });
  const unwatch = watchCode(view);
  // 保存前にタブを閉じようとしたら、保存を始めて確認を出す
  const leaving = (e: BeforeUnloadEvent) => {
    if (pending === undefined) return;
    flush();
    e.preventDefault();
  };
  addEventListener("beforeunload", leaving);
  const reveal = ({ line }: { line?: number }) => {
    if (!line) return;
    const at = view.state.doc.line(Math.min(line, view.state.doc.lines));
    view.dispatch({ selection: { anchor: at.from, head: at.to }, effects: EditorView.scrollIntoView(at.from, { y: "center" }) });
  };
  return { element, reveal, focus: () => view.focus(), destroy() { removeEventListener("beforeunload", leaving); flush(); unwatch(); view.destroy(); element.remove(); } };
}
