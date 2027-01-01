// オブジェクト一覧の下の管理ウィンドウ(変数・レベル)
import { convert, VARIABLE_TYPES, type Variable, type VariableType } from "../core/variables";
import { button, confirmDialog, h } from "./dom";

interface Options {
  globals(): Variable[];
  locals(): Variable[];
  save(): void;
  report(message: string): void;
  rename(scope: "globals" | "locals", from: string, to: string): Promise<void>;
}

export function createManager(o: Options, levelPane: HTMLElement) {
  let scope: "globals" | "locals" = "globals";
  const rows = h("div", { className: "var-rows" });
  const select = (value: string, options: Record<string, string>, change: (v: string) => void, label: string) => {
    const s = h("select", { ariaLabel: label }, ...Object.entries(options).map(([v, text]) => h("option", { value: v }, text)));
    s.value = value;
    s.onchange = () => change(s.value);
    return s;
  };
  const row = (v: Variable) => {
    const name = h("input", { value: v.name, ariaLabel: "変数名", maxLength: 40 });
    name.onchange = async () => {
      const next = name.value.trim();
      if (!next || o[scope]().some((x) => x !== v && x.name === next)) {
        o.report("変数名が空か、同じ名前があります");
        name.value = v.name;
        return;
      }
      const from = v.name;
      v.name = next;
      await o.rename(scope, from, next);
      o.save();
    };
    const type = select(v.type, VARIABLE_TYPES, (t) => {
      v.type = t as VariableType;
      v.value = convert(v.value, v.type);
      o.save();
      render();
    }, "型");
    let value: HTMLElement;
    if (v.type === "boolean") {
      value = select(String(v.value), { false: "偽", true: "真" }, (x) => { v.value = x === "true"; o.save(); }, "初期値");
    } else {
      const input = h("input", { type: v.type === "number" ? "number" : "text", value: String(v.value), ariaLabel: "初期値", step: "any" });
      input.onchange = () => { v.value = convert(input.value, v.type); o.save(); };
      value = input;
    }
    return h("div", { className: "var-row" }, name, type, value, button("削除", async () => {
      if (!(await confirmDialog(`変数「${v.name}」を削除しても大丈夫か。`))) return;
      const list = o[scope]();
      list.splice(list.indexOf(v), 1);
      o.save();
      render();
    }));
  };
  const render = () => {
    const list = o[scope]();
    rows.replaceChildren(...(list.length ? list.map(row) : [h("p", { className: "note" }, "変数はありません。")]));
  };
  const scopes = select(scope, { globals: "グローバル(全レベル共通)", locals: "ローカル(このレベル)" }, (v) => {
    scope = v as typeof scope;
    render();
  }, "変数の範囲");
  const add = () => {
    const list = o[scope]();
    let n = 1;
    while (list.some((x) => x.name === `変数${n}`)) n++;
    list.push({ id: crypto.randomUUID(), name: `変数${n}`, type: "number", value: 0 });
    o.save();
    render();
  };
  const variablePane = h("div", {}, scopes, button("変数を追加", add), rows, h("p", { className: "note" }, "名前を変えると、スクリプトとUI内の名前も書き換わります。"));

  const pages: [string, HTMLElement][] = [["変数", variablePane], ["レベル", levelPane]];
  const tabs = h("div", { className: "tabs" });
  const open = (page: HTMLElement) => pages.forEach(([, p], i) => {
    p.hidden = p !== page;
    tabs.children[i].classList.toggle("primary", p === page);
  });
  tabs.append(...pages.map(([label, page]) => button(label, () => open(page))));
  open(variablePane);
  return { element: h("div", { className: "manager" }, tabs, ...pages.map(([, p]) => p)), render };
}
