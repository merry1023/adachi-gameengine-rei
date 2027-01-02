// オブジェクト一覧の下の管理ウィンドウ(変数・レベル)
import { convert, VARIABLE_TYPES, type Variable, type VariableType } from "../core/variables";
import { button, confirmDialog, h } from "./dom";
import { scriptVariables } from "./scriptvars";

interface Options {
  globals(): Variable[];
  locals(): Variable[];
  save(): void;
  report(message: string): void;
  rename(scope: "globals" | "locals", from: string, to: string): Promise<void>;
  /** 開いているjs・bp・ui */
  file(): { name: string; kind: string; code?: string } | undefined;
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
  const used = h("div", { className: "used-vars" });
  const renderFile = () => {
    const file = o.file();
    used.hidden = !file || !["js", "bp", "ui"].includes(file.kind);
    if (!file || used.hidden) return;
    const list = scriptVariables(file.kind, file.code ?? "");
    const LABELS = { globals: "グローバル", locals: "ローカル", file: "ファイル内" };
    used.replaceChildren(h("h3", {}, `「${file.name}」の変数`), ...(list.length ? list.map((v) => {
      const known = v.scope === "file" ? undefined : o[v.scope]().find((x) => x.name === v.name);
      const detail = v.scope === "file" ? "" : known ? `${VARIABLE_TYPES[known.type]} = ${known.value}` : "未登録";
      return h("div", { className: "used-var" }, h("span", {}, v.name), h("small", {}, [LABELS[v.scope], detail].filter(Boolean).join(" / ")));
    }) : [h("p", { className: "note" }, "このファイルでは変数を使っていません。")]));
  };
  const render = () => {
    renderFile();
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
  const variablePane = h("div", {}, used, scopes, button("変数を追加", add), rows, h("p", { className: "note" }, "名前を変えると、スクリプトとUI内の名前も書き換わります。"));

  const pages: [string, HTMLElement][] = [["変数", variablePane], ["レベル", levelPane]];
  const tabs = h("div", { className: "tabs" });
  const open = (page: HTMLElement) => pages.forEach(([, p], i) => {
    p.hidden = p !== page;
    tabs.children[i].classList.toggle("primary", p === page);
  });
  tabs.append(...pages.map(([label, page]) => button(label, () => open(page))));
  open(variablePane);
  return { element: h("div", { className: "manager" }, tabs, ...pages.map(([, p]) => p)), render, renderFile };
}
