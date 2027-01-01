// ブロックの追加メニュー(検索と、ジャンル別の階層)
import { button, h, ruby } from "../editor/dom";
import type { Entry } from "./catalog";

const STORE = "egm-bp-favorites";
const load = (): string[] => {
  try { return JSON.parse(localStorage.getItem(STORE) ?? "[]"); } catch { return []; }
};

export function createAddMenu(root: () => Entry[], choose: (entry: Entry, x: number, y: number) => void) {
  const search = h("input", { type: "search", placeholder: "ブロックを検索", ariaLabel: "ブロックを検索" });
  const crumbs = h("nav", { className: "crumbs" });
  const list = h("div", { className: "add-list" });
  const element = h("div", { className: "add-menu", hidden: true }, search, crumbs, list);
  let trail: Extract<Entry, { children: unknown }>[] = [];
  let at = { x: 0, y: 0 };

  const close = () => (element.hidden = true);
  const keyOf = (e: Entry) => ("block" in e ? `${e.block.type}:${e.label}` : "");
  /** ☆を付けたブロックを集めたジャンル */
  const top = (): Entry[] => {
    const liked = load();
    const mine = () => flatten(root(), []).map(([e]) => e).filter((e, i, all) => liked.includes(keyOf(e)) && all.findIndex((x) => keyOf(x) === keyOf(e)) === i);
    return liked.length ? [{ label: "★お気に入り", children: mine }, ...root()] : root();
  };
  const row = (entry: Entry, path = ""): HTMLElement => {
    const b = button("", () => {
      if ("children" in entry) {
        trail.push(entry);
        search.value = "";
        render();
        search.focus();
      } else {
        close();
        choose(entry, at.x, at.y);
      }
    });
    b.append(h("span", {}, ...ruby(entry.label)), h("small", {}, "children" in entry ? "▸" : path));
    if ("children" in entry) return b;
    const liked = load().includes(keyOf(entry));
    const star = button(liked ? "★" : "☆", () => {
      const rest = load().filter((k) => k !== keyOf(entry));
      try { localStorage.setItem(STORE, JSON.stringify(liked ? rest : [...rest, keyOf(entry)])); } catch { /* 保存できない環境 */ }
      render();
      search.focus();
    });
    star.ariaLabel = `${entry.label}を${liked ? "お気に入りから外す" : "お気に入りに追加"}`;
    return h("div", { className: "add-row" }, b, star);
  };
  /** 検索用に、全部の階層をたどる */
  const flatten = (entries: Entry[], path: string[]): [Entry, string][] => entries.flatMap((e) =>
    "children" in e ? flatten(e.children(), [...path, e.label]) : [[e, path.join(" / ")] as [Entry, string]]);

  function render() {
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    const rows = words.length
      ? flatten(root(), []).filter(([e, path]) => words.every((w) => `${path} ${e.label}`.toLowerCase().includes(w))).map(([e, path]) => row(e, path))
      : (trail.at(-1)?.children() ?? top()).map((e) => row(e));
    list.replaceChildren(...(rows.length ? rows : [h("p", { className: "note" }, "見つかりません")]));
    crumbs.replaceChildren(...[undefined, ...trail].map((t, i) => button(t?.label ?? "すべて", () => {
      trail = trail.slice(0, i);
      search.value = "";
      render();
    })));
    crumbs.hidden = !trail.length || !!words.length;
  }

  search.oninput = render;
  element.onkeydown = (e) => {
    e.stopPropagation();
    const items = [...list.querySelectorAll<HTMLButtonElement>("button:first-child")];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "Escape") close();
    else if (e.key === "Enter" && e.target === search) items[0]?.click();
    else if (e.key === "ArrowDown") items[Math.min(i + 1, items.length - 1)]?.focus();
    else if (e.key === "ArrowUp") (i > 0 ? items[i - 1] : search).focus();
    else return;
    e.preventDefault();
  };
  const outside = (e: Event) => { if (!element.contains(e.target as Node)) close(); };
  addEventListener("pointerdown", outside, true);

  return {
    element,
    close,
    /** ブロックを置く位置を、メニューの位置と別にする */
    center(x: number, y: number) { at = { x, y }; },
    open(x: number, y: number) {
      at = { x, y };
      trail = [];
      search.value = "";
      element.hidden = false;
      render();
      element.style.left = `${Math.max(4, Math.min(x, innerWidth - element.offsetWidth - 4))}px`;
      element.style.top = `${Math.max(4, Math.min(y, innerHeight - element.offsetHeight - 4))}px`;
      search.focus();
    },
    dispose() { removeEventListener("pointerdown", outside, true); },
  };
}
