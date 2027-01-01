import { activeDocument, listenAll } from "./windows";

type Props = Record<string, unknown>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Props = {}, ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
}

// 当て字の読みは、元の言葉の上に小さく表示する
const RUBY = /(幻想殺し|打ち止め|一方通行|世界|樹形図の設計者)[(（]([ァ-ヶー・]+)[)）]/;
export function ruby(text: string): (Node | string)[] {
  const found = RUBY.exec(text);
  if (!found) return [text];
  return [text.slice(0, found.index), h("ruby", {}, found[1], h("rt", {}, found[2])), ...ruby(text.slice(found.index + found[0].length))];
}

export const button = (label: string, onclick: () => void, className = "") =>
  h("button", { type: "button", onclick, className, ...(RUBY.test(label) ? { ariaLabel: label } : {}) }, ...ruby(label));

/** 入力欄つきのダイアログ。キャンセルならfalse */
export function dialog(title: string, ok: string, ...body: Node[]): Promise<boolean> {
  return open(title, ok, "キャンセル", body);
}

/** 確認ダイアログ。questionは「～しても大丈夫か。」の形にする */
export const confirmDialog = (question: string, ...body: Node[]) => open(question, "大丈夫だ、問題ない。", "大問題だ。", body);

function open(title: string, ok: string, no: string, body: Node[]): Promise<boolean> {
  return new Promise((resolve) => {
    const d = h("dialog");
    const cancel = button(no, () => d.close());
    d.append(h("form", { method: "dialog" }, h("h2", {}, title), ...body,
      h("menu", {}, cancel, h("button", { value: "ok", className: "primary" }, ok))));
    d.onclose = () => { d.remove(); resolve(d.returnValue === "ok"); };
    activeDocument().body.append(d);
    d.showModal();
    // 名前の欄は、拡張子より前を選んだ状態にする
    const field = [...d.querySelectorAll("input")].find((i) => i.type === "text" && i.value);
    if (field) {
      const dot = field.value.lastIndexOf(".");
      field.focus();
      field.setSelectionRange(0, dot > 0 ? dot : field.value.length);
    }
  });
}

/** 右クリックメニュー。runがない項目は押せない */
export function createPopup() {
  const element = h("div", { className: "menu popup", hidden: true });
  const close = (e: Event) => {
    if ("code" in e ? e.code === "Escape" : !element.contains(e.target as Node)) element.hidden = true;
  };
  const off = [listenAll("pointerdown", close, { capture: true }), listenAll("keydown", close)];
  return {
    element,
    open(x: number, y: number, items: [string, (() => void)?][]) {
      element.replaceChildren(...items.map(([label, run]) => {
        const b = button(label, () => { element.hidden = true; run?.(); });
        b.disabled = !run;
        return b;
      }));
      // 操作したウィンドウに出す
      const doc = activeDocument();
      if (element.ownerDocument !== doc) (doc === document ? document.querySelector(".editor") ?? doc.body : doc.body).append(element);
      const win = doc.defaultView!;
      element.hidden = false;
      element.style.left = `${Math.max(0, Math.min(x, win.innerWidth - element.offsetWidth - 4))}px`;
      element.style.top = `${Math.max(0, Math.min(y, win.innerHeight - element.offsetHeight - 4))}px`;
    },
    dispose() {
      off.forEach((f) => f());
      element.remove();
    },
  };
}
