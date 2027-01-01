// フォントのプルダウン。右クリックで配布ページを開ける
import { EXTRA_FONTS, loadFonts } from "../core/fonts";
import { FONTS } from "../core/scene";
import { button, h } from "./dom";

export function fontPicker(value: string, choose: (id: string) => void) {
  const list = h("div", { className: "font-list", hidden: true });
  const menu = h("div", { className: "font-list", hidden: true });
  const withLink = (b: HTMLButtonElement, id: string) => {
    b.oncontextmenu = (e) => {
      e.preventDefault();
      const url = EXTRA_FONTS.find((f) => f.id === id)?.url;
      menu.replaceChildren(url
        ? button("配布ページを開く", () => { menu.hidden = true; open(url, "_blank", "noopener"); })
        : h("p", {}, "このフォントに配布ページはありません"));
      menu.hidden = false;
    };
    return b;
  };
  const current = withLink(button(`${FONTS[value as keyof typeof FONTS]} ▾`, () => {
    list.hidden = !list.hidden;
    menu.hidden = true;
  }), value);
  list.append(...Object.entries(FONTS).map(([id, label]) => {
    const extra = EXTRA_FONTS.find((f) => f.id === id);
    const b = button(extra && !extra.file ? `${label}(要インストール)` : label, () => void loadFonts(id).then(() => choose(id)));
    if (extra) b.style.fontFamily = `"${extra.family}", sans-serif`;
    return withLink(b, id);
  }));
  return h("div", { className: "font-picker" }, current, menu, list);
}
