import { javascript } from "@codemirror/lang-javascript";
import { basicSetup, EditorView } from "codemirror";
import type { ProjectFile } from "../core/files";
import { button, h } from "./dom";

export function openCode(file: ProjectFile, usage: string, onChange: () => void) {
  const host = h("div", { className: "code" });
  const d = h("dialog", { className: "code-dialog" });
  d.append(h("div", { className: "row" }, h("h2", {}, file.name), h("span", {}, `使用先: ${usage}`), button("閉じる", () => d.close())), host);
  let timer = 0;
  const view = new EditorView({
    doc: file.code ?? "",
    parent: host,
    extensions: [basicSetup, javascript(), EditorView.updateListener.of((u) => {
      if (!u.docChanged) return;
      file.code = u.state.doc.toString();
      clearTimeout(timer);
      timer = window.setTimeout(onChange, 400);
    })],
  });
  d.onclose = () => { clearTimeout(timer); onChange(); view.destroy(); d.remove(); };
  document.body.append(d);
  d.showModal();
  view.focus();
}
