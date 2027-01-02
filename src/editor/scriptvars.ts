// 開いているjs・bp・uiで使っている変数を集める
import { javascriptLanguage } from "@codemirror/lang-javascript";

export type Scope = "globals" | "locals" | "file";
export interface ScriptVariable { name: string; scope: Scope }

function fromJs(code: string, add: (scope: Scope, name: string) => void) {
  javascriptLanguage.parser.parse(code).iterate({
    enter(node) {
      const text = () => code.slice(node.from, node.to);
      // let・const・var で作った変数(引数と関数名は含めない)
      if (node.name === "VariableDefinition") {
        for (let p = node.node.parent; p; p = p.parent) {
          if (["VariableDeclaration", "ForSpec", "ForOfSpec", "ForInSpec"].includes(p.name)) { add("file", text()); break; }
          if (!["ArrayPattern", "ObjectPattern", "PatternProperty"].includes(p.name)) break;
        }
      } else if (node.name === "MemberExpression") {
        const m = text().match(/^game\s*\.\s*(vars|local)\s*(?:\.\s*([\p{ID_Start}$_][\p{ID_Continue}$]*)|\[\s*(["'`])((?:(?!\3)[^\\$])+)\3\s*\])$/u);
        if (m) add(m[1] === "vars" ? "globals" : "locals", m[2] ?? m[4]);
      }
    },
  });
}

function fromJson(code: string, kind: "bp" | "ui", add: (scope: Scope, name: string) => void) {
  const walk = (node: any) => {
    if (!node || typeof node !== "object") return;
    if (kind === "bp") {
      const m = typeof node.type === "string" && node.type.match(/^egm_(?:set|change|get)_(shared|local)$/);
      const name = m && (node.inputs?.NAME?.block ?? node.inputs?.NAME?.shadow)?.fields?.TEXT;
      if (m && typeof name === "string") add(m[1] === "shared" ? "globals" : "locals", name);
    } else {
      // UIが使えるのはグローバル変数だけ
      if (typeof node.variable === "string") add("globals", node.variable);
      if (typeof node.text === "string") for (const [, name] of node.text.matchAll(/\{([^{}]+)\}/g)) add("globals", name);
    }
    Object.values(node).forEach(walk);
  };
  const data = JSON.parse(code);
  walk(data);
  // bpの「変数」ジャンルで作ったもの
  if (kind === "bp") for (const v of data.variables ?? []) add("file", v.name);
}

export function scriptVariables(kind: string, code: string): ScriptVariable[] {
  const found = new Map<string, ScriptVariable>();
  const add = (scope: Scope, name: string) => { if (name) found.set(`${scope}:${name}`, { scope, name }); };
  try {
    if (kind === "js") fromJs(code, add);
    else if (kind === "bp" || kind === "ui") fromJson(code, kind, add);
  } catch { /* 書きかけや壊れた中身は、読めたところまで */ }
  const order: Scope[] = ["globals", "locals", "file"];
  return [...found.values()].sort((a, b) => order.indexOf(a.scope) - order.indexOf(b.scope) || a.name.localeCompare(b.name, "ja"));
}
