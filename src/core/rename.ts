// 変数の名前を変えたとき、スクリプトとUIの中の名前も書き換える
const BLOCKS = { vars: /^egm_(set|change|get)_shared$/, local: /^egm_(set|get)_local$/ };
export type VarRoot = keyof typeof BLOCKS;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** js内の game.vars.名前 / game.vars["名前"] を置き換える */
export function renameInJs(code: string, root: VarRoot, from: string, to: string) {
  const old = escape(from);
  const pattern = new RegExp(`\\bgame\\s*\\.\\s*${root}\\s*(?:\\.\\s*${old}(?![\\p{ID_Continue}$])|\\[\\s*(["'\`])${old}\\1\\s*\\])`, "gu");
  const plain = /^[\p{ID_Start}$_][\p{ID_Continue}$]*$/u.test(to);
  return code.replace(pattern, () => (plain ? `game.${root}.${to}` : `game.${root}[${JSON.stringify(to)}]`));
}

/** bpの変数ブロックに入力した名前を置き換える */
export function renameInBp(code: string, root: VarRoot, from: string, to: string) {
  let data: unknown, changed = false;
  try { data = JSON.parse(code); } catch { return code; }
  const walk = (node: any) => {
    if (!node || typeof node !== "object") return;
    if (typeof node.type === "string" && BLOCKS[root].test(node.type)) {
      for (const input of [node.inputs?.NAME?.shadow, node.inputs?.NAME?.block]) {
        if (input?.fields?.TEXT === from) { input.fields.TEXT = to; changed = true; }
      }
    }
    Object.values(node).forEach(walk);
  };
  walk(data);
  return changed ? JSON.stringify(data) : code;
}

/** UIの {名前} と、入力欄などの変数名を置き換える(グローバル変数のみ) */
export function renameInUi(code: string, from: string, to: string) {
  let data: unknown, changed = false;
  try { data = JSON.parse(code); } catch { return code; }
  const walk = (node: any) => {
    if (!node || typeof node !== "object") return;
    if (node.variable === from) { node.variable = to; changed = true; }
    if (typeof node.text === "string" && node.text.includes(`{${from}}`)) {
      node.text = node.text.split(`{${from}}`).join(`{${to}}`);
      changed = true;
    }
    Object.values(node).forEach(walk);
  };
  walk(data);
  return changed ? JSON.stringify(data) : code;
}
