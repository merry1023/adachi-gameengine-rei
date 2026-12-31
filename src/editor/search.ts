// Ctrl+P: ファイルとオブジェクトを名前で探す
import { button, h } from "./dom";
import { activeDocument } from "./windows";

export interface Hit { label: string; kind: string; run(): void }

export function openSearch(hits: Hit[]) {
  const input = h("input", { type: "search", placeholder: "ファイル・オブジェクト・コマンドを検索" });
  const list = h("div", { className: "search-list" });
  const d = h("dialog", { className: "search-dialog" }, input, list);
  let shown: Hit[] = [];
  const pick = (hit: Hit) => { d.close(); d.remove(); hit.run(); };
  const render = () => {
    const q = input.value.toLowerCase();
    shown = hits.filter((x) => `${x.label} ${x.kind}`.toLowerCase().includes(q)).slice(0, 100);
    list.replaceChildren(...shown.map((x) => button(`${x.label}(${x.kind})`, () => pick(x))));
    if (!shown.length) list.append(h("p", {}, "見つかりません。"));
  };
  input.oninput = render;
  input.onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing && shown[0]) { e.preventDefault(); pick(shown[0]); }
  };
  d.onclose = () => d.remove();
  activeDocument().body.append(d);
  render();
  d.showModal();
  input.focus();
}
