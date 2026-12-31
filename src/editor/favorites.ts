// お気に入りの一覧
import { button, h } from "./dom";
import { activeDocument } from "./windows";

export interface Favorite { label: string; open(): void }

export function showFavorites(objects: Favorite[], files: Favorite[]) {
  const d = h("dialog", { className: "asset-dialog" });
  const close = () => { d.close(); d.remove(); };
  const section = (title: string, list: Favorite[]) => [h("h3", {}, title), list.length
    ? h("div", { className: "search-list" }, ...list.map((f) => button(f.label, () => { close(); f.open(); })))
    : h("p", {}, "右クリックのメニューから登録できます。")];
  d.append(h("h2", {}, "お気に入り"), ...section("オブジェクト", objects), ...section("ファイル", files), h("div", { className: "row" }, button("閉じる", close)));
  d.onclose = () => d.remove();
  activeDocument().body.append(d);
  d.showModal();
}
