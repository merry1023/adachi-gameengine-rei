// 一時退避スペースの一覧
import { isSceneObject, type SceneObject } from "../core/scene";
import { button, h } from "./dom";
import { activeDocument } from "./windows";

export function showStash(stash: SceneObject[], restore: (id: string) => void, remove: (id: string) => void) {
  const d = h("dialog", { className: "asset-dialog" });
  const close = () => { d.close(); d.remove(); };
  const ids = new Set(stash.map((o) => o.id));
  const count = (id: string): number => stash.filter((o) => o.master === id).reduce((n, o) => n + 1 + count(o.id), 0);
  // 一緒に退避したmaidは、masterの行にまとめる
  const rows = stash.filter(isSceneObject).filter((o) => !o.master || !ids.has(o.master)).map((o) => {
    const maids = count(o.id);
    return h("div", { className: "row" }, h("span", {}, maids ? `${o.name}(maid ${maids}体)` : o.name),
      button("このレベルに戻す", () => { close(); restore(o.id); }), button("削除", () => { close(); remove(o.id); }, "danger"));
  });
  d.append(h("h2", {}, "一時退避スペース"), ...(rows.length ? rows : [h("p", {}, "オブジェクトを右クリックして「一時退避」で移せます。")]), h("div", { className: "row" }, button("閉じる", close)));
  d.onclose = () => d.remove();
  activeDocument().body.append(d);
  d.showModal();
}
