import { button, h } from "./dom";

export type MenuItem = [label: string, run?: () => void];

/** 横並びのメニュー。runがない項目は押せない */
export function createMenubar(menus: [string, () => MenuItem[]][], signal: AbortSignal) {
  const bar = h("div", { className: "menubar" });
  const pop = h("div", { className: "menu", hidden: true });
  for (const [title, items] of menus) {
    const top = button(title, () => {
      pop.replaceChildren(...items().map(([label, run]) => {
        const b = button(label, () => { pop.hidden = true; run?.(); });
        b.disabled = !run;
        return b;
      }));
      const r = top.getBoundingClientRect();
      pop.style.left = `${r.left}px`;
      pop.style.top = `${r.bottom}px`;
      pop.hidden = false;
    });
    bar.append(top);
  }
  bar.append(pop);
  addEventListener("pointerdown", (e) => { if (!bar.contains(e.target as Node)) pop.hidden = true; }, { signal });
  addEventListener("keydown", (e) => { if (e.code === "Escape") pop.hidden = true; }, { signal });
  return bar;
}
