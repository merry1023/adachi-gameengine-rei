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

// ---- ファイル内の変数の作成と編集 ----

export type Literal = { type: "number" | "string" | "boolean"; value: string; from: number; to: number };

/** jsの変数が、数値・文字・真偽の値で作られていれば、その場所と値 */
export function jsLiteral(code: string, name: string): Literal | undefined {
  let found: Literal | undefined;
  javascriptLanguage.parser.parse(code).iterate({
    enter(node) {
      if (found || node.name !== "VariableDefinition" || code.slice(node.from, node.to) !== name || node.node.parent?.name !== "VariableDeclaration") return;
      const equals = node.node.nextSibling, v = equals?.name === "Equals" ? equals.nextSibling : null;
      if (!v) return;
      const text = code.slice(v.from, v.to), at = { from: v.from, to: v.to };
      if (/^-?(\d+(\.\d+)?|\.\d+)$/.test(text)) found = { type: "number", value: text, ...at };
      else if (v.name === "BooleanLiteral") found = { type: "boolean", value: text, ...at };
      else if (v.name === "String" && !text.slice(1, -1).includes("\\")) found = { type: "string", value: text.slice(1, -1), ...at };
    },
  });
  return found;
}

export function setJsValue(code: string, name: string, type: Literal["type"], value: string | number | boolean) {
  const at = jsLiteral(code, name);
  return at ? code.slice(0, at.from) + (type === "string" ? JSON.stringify(String(value)) : String(value)) + code.slice(at.to) : code;
}

export const isIdentifier = (name: string) => /^[\p{ID_Start}$_][\p{ID_Continue}$]*$/u.test(name) &&
  !/^(await|break|case|catch|class|const|continue|debugger|default|delete|do|else|enum|export|extends|false|finally|for|function|if|import|in|instanceof|let|new|null|return|static|super|switch|this|throw|true|try|typeof|var|void|while|with|yield|game|obj|dt)$/.test(name);

/** jsの変数名を変える。同じ名前が複数の場所で作られている(または新しい名前が使われている)場合はundefined */
export function renameJsVariable(code: string, from: string, to: string) {
  let defined = 0, taken = false;
  const edits: { from: number; to: number; text: string }[] = [];
  javascriptLanguage.parser.parse(code).iterate({
    enter(node) {
      const text = code.slice(node.from, node.to);
      const names = ["VariableDefinition", "VariableName", "PropertyDefinition", "PatternProperty"];
      if (!names.includes(node.name)) return;
      if (text === to && node.name !== "PropertyDefinition") taken = true;
      if (text !== from) return;
      if (node.name === "VariableDefinition") defined++;
      if (node.name === "VariableDefinition" || node.name === "VariableName") edits.push({ from: node.from, to: node.to, text: to });
      // { a } の省略形は、プロパティ名を残す
      else if (node.node.parent?.name === "Property" && !node.node.nextSibling) edits.push({ from: node.from, to: node.to, text: `${from}: ${to}` });
      else if (node.name === "PatternProperty" && !node.node.firstChild) edits.push({ from: node.from, to: node.to, text: `${from}: ${to}` });
    },
  });
  if (defined !== 1 || taken) return;
  return edits.sort((a, b) => b.from - a.from).reduce((c, e) => c.slice(0, e.from) + e.text + c.slice(e.to), code);
}

export const addJsVariable = (code: string, name: string) => `let ${name} = 0;\n${code}`;

/** bpの「変数」ジャンルの変数を増やす・名前を変える */
export function addBpVariable(code: string, name: string) {
  const data = code.trim() ? JSON.parse(code) : {};
  (data.variables ??= []).push({ name, id: crypto.randomUUID() });
  return JSON.stringify(data);
}
export function renameBpVariable(code: string, from: string, to: string) {
  const data = JSON.parse(code);
  if (data.variables?.some((v: { name: string }) => v.name === to)) return;
  for (const v of data.variables ?? []) if (v.name === from) v.name = to;
  return JSON.stringify(data);
}

/** bpの変数の型と初期値。決めていない変数は、数値の0で始まる */
export function bpValue(code: string, name: string): { type: "number" | "string" | "boolean"; value: string } | undefined {
  try {
    const data = JSON.parse(code);
    const id = data.variables?.find((v: { name: string }) => v.name === name)?.id;
    if (!id) return;
    const typed = data.egmVarTypes?.[id];
    return typed ? { type: typed.type, value: String(typed.value) } : { type: "number", value: "0" };
  } catch { return; }
}
export function setBpValue(code: string, name: string, type: "number" | "string" | "boolean", value: string | number | boolean) {
  const data = JSON.parse(code);
  const id = data.variables?.find((v: { name: string }) => v.name === name)?.id;
  if (id) (data.egmVarTypes ??= {})[id] = { type, value };
  return JSON.stringify(data);
}
