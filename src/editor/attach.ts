import type { ProjectFile } from "../core/files";
import { FILE_DRAG } from "./content";
import { button, h } from "./dom";

/** スクリプトのアタッチ欄(オブジェクト・レベル・全体で共通) */
export function attachBox(title: string, ids: string[], files: ProjectFile[], change: (next: string[]) => void, kinds: ProjectFile["kind"][] = ["js", "bp"]) {
  const scripts = files.filter((f) => kinds.includes(f.kind));
  const add = (id: string) => scripts.some((f) => f.id === id) && !ids.includes(id) && change([...ids, id]);
  const rows = ids.flatMap((id, i) => {
    const file = scripts.find((f) => f.id === id);
    if (!file) return [];
    const up = button("↑", () => {
      const next = [...ids];
      [next[i - 1], next[i]] = [next[i], next[i - 1]];
      change(next);
    });
    up.disabled = i === 0;
    return [h("div", { className: "attached" }, h("span", {}, file.name), up, button("✕", () => change(ids.filter((x) => x !== id))))];
  });
  const select = h("select", { ariaLabel: `${title}に追加` }, h("option", { value: "" }, "＋ 追加"),
    ...scripts.filter((f) => !ids.includes(f.id)).map((f) => h("option", { value: f.id }, f.name)));
  select.onchange = () => add(select.value);
  const zone = h("div", { className: "drop" }, `${kinds.join("・")}ファイルをここにD&D`, select);
  zone.ondragover = (e) => e.dataTransfer?.types.includes(FILE_DRAG) && e.preventDefault();
  zone.ondrop = (e) => { e.preventDefault(); add(e.dataTransfer!.getData(FILE_DRAG)); };
  return h("section", {}, h("h3", {}, title), ...rows, zone);
}
