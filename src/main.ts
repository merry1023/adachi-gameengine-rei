import { getProject } from "./core/storage";
import { h } from "./editor/dom";
import { renderHome } from "./editor/home";
import "./style.css";

const root = document.getElementById("app")!;

async function route() {
  try {
    const id = location.hash.match(/^#edit-(.+)$/)?.[1];
    const project = id && (await getProject(id));
    if (!project) return await renderHome(root);
    root.replaceChildren(
      h("header", {}, h("a", { href: "#" }, "ホームへ戻る"), h("h1", {}, project.name)),
      h("main", {}, h("p", { className: "empty" }, "3Dビューは次の更新で追加します。")));
  } catch {
    root.replaceChildren(h("p", { className: "empty" },
      "ブラウザの保存領域を開けませんでした。シークレットモードを解除して再読み込みしてください。"));
  }
}

addEventListener("hashchange", route);
route();
