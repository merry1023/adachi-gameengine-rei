import { javascript } from "@codemirror/lang-javascript";
import { basicSetup, EditorView } from "codemirror";
import type { ProjectFile } from "../core/files";
import { h } from "./dom";

export function createCodeView(file: ProjectFile, onChange: () => void) {
  const element = h("div", { className: "code" });
  let timer = 0;
  const flush = () => { if (timer) { clearTimeout(timer); timer = 0; onChange(); } };
  const view = new EditorView({
    doc: file.code ?? "",
    parent: element,
    extensions: [basicSetup, javascript(), EditorView.updateListener.of((u) => {
      if (!u.docChanged) return;
      file.code = u.state.doc.toString();
      clearTimeout(timer);
      timer = window.setTimeout(flush, 400);
    })],
  });
  return { element, focus: () => view.focus(), destroy() { flush(); view.destroy(); element.remove(); } };
}
