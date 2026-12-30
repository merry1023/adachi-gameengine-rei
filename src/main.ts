import { getProject } from "./core/storage";
import { h } from "./editor/dom";
import { renderHome } from "./editor/home";
import { createViewport } from "./editor/viewport";
import "./style.css";

const root = document.getElementById("app")!;

let viewport: ReturnType<typeof createViewport> | undefined;

async function route() {
  viewport?.dispose();
  viewport = undefined;
  try {
    const id = location.hash.match(/^#edit-(.+)$/)?.[1];
    const project = id && (await getProject(id));
    if (!project) return await renderHome(root);
    const header = h("header", {}, h("a", { href: "#" }, "ホームへ戻る"), h("h1", {}, project.name));
    try {
      viewport = createViewport();
      root.replaceChildren(header, viewport.element);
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
