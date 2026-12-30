// ブロック(.bp)からJavaScriptへの一方通行の変換
import * as Blockly from "blockly/core";
import { javascriptGenerator as gen } from "blockly/javascript";
import "./blocks";

// 生成するコードが使う名前は、ユーザーの変数名・関数名に使わせない
gen.addReservedWords("obj,game,dt,loops,need,guard,start,update,o,g,t");
gen.INFINITE_LOOP_TRAP = "guard();\n"; // 終わらない繰り返しで画面が固まらないように

const HEADER = `// bpファイルから自動生成
let obj = null, game = null, dt = 0, loops = 0;
function need(target) {
  if (!target) throw new Error("対象のオブジェクトがありません(全体・レベルに付けた場合は「名前が〜のオブジェクト」を使ってください)");
  return target;
}
function guard() {
  if (++loops > 100000) throw new Error("繰り返しが多すぎるので止めました");
}
`;

export function generate(workspace: Blockly.Workspace) {
  gen.init(workspace);
  const starts: string[] = [], updates: string[] = [];
  for (const block of workspace.getTopBlocks(true)) {
    if (!block.isEnabled()) continue;
    if (block.type === "egm_start") starts.push(gen.statementToCode(block, "DO"));
    else if (block.type === "egm_update") updates.push(gen.statementToCode(block, "DO"));
    else if (block.type.startsWith("procedures_def")) gen.blockToCode(block); // 関数の定義
  }
  const initial = workspace.getVariableMap().getAllVariables().map((v) => `${gen.getVariableName(v.getId())} = 0;\n`).join("");
  return HEADER + gen.finish(`${initial}
function start(o, g) {
  obj = o; game = g; dt = 0; loops = 0;
${starts.join("")}}

function update(o, g, t) {
  obj = o; game = g; dt = t; loops = 0;
${updates.join("")}}
`);
}

/** 保存されている内容(JSON)を画面なしで読み込んで変換する */
export function compile(source: string) {
  const workspace = new Blockly.Workspace();
  try {
    if (source) Blockly.serialization.workspaces.load(JSON.parse(source), workspace);
    return generate(workspace);
  } finally {
    workspace.dispose();
  }
}
