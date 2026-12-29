type Props = Record<string, unknown>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Props = {}, ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
}

export const button = (label: string, onclick: () => void, className = "") =>
  h("button", { type: "button", onclick, className }, label);

/** 入力欄つきのダイアログ。キャンセルならfalse */
export function dialog(title: string, ok: string, ...body: Node[]): Promise<boolean> {
  return new Promise((resolve) => {
    const d = h("dialog");
    const cancel = button("キャンセル", () => d.close());
    d.append(h("form", { method: "dialog" }, h("h2", {}, title), ...body,
      h("menu", {}, cancel, h("button", { value: "ok", className: "primary" }, ok))));
    d.onclose = () => { d.remove(); resolve(d.returnValue === "ok"); };
    document.body.append(d);
    d.showModal();
  });
}
