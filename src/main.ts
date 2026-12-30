import { blockContextMenu } from "./editor/windows";
import { getProject } from "./core/storage";
import { h } from "./editor/dom";
import { renderHome } from "./editor/home";
import { createEditor } from "./editor/editor";
import "./style.css";

const root = document.getElementById("app")!;

let editor: ReturnType<typeof createEditor> | undefined;

let shownHash = location.hash;

async function route() {
  // 編集中の画像があるまま画面を移ると失われるので確認する
  if (location.hash !== shownHash && editor?.unsaved() && !confirm("保存していない画像の編集があります。破棄して移動しますか?")) {
    history.replaceState(null, "", shownHash || location.pathname);
    return;
  }
  shownHash = location.hash;
  editor?.dispose();
  editor = undefined;
  try {
    const id = location.hash.match(/^#edit-(.+)$/)?.[1];
    const project = id && (await getProject(id));
    if (!project) return await renderHome(root);
    const header = h("header", {}, h("a", { href: "#" }, "ホームへ戻る"), h("h1", {}, project.name));
    try {
      editor = createEditor(project);
      root.replaceChildren(header, editor.element);
    } catch {
      root.replaceChildren(header, h("p", { className: "empty" },
        "3D表示を開始できませんでした。ブラウザのWebGL(ハードウェアアクセラレーション)を確認してください。"));
    }
  } catch {
    root.replaceChildren(h("p", { className: "empty" },
      "ブラウザの保存領域を開けませんでした。シークレットモードを解除して再読み込みしてください。"));
  }
}

addEventListener("hashchange", route);
route();

blockContextMenu();
