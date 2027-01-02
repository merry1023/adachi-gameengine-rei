// UIのブロック。対象は一覧から選び、IDで覚える(名前を変えても壊れない)
import * as Blockly from "blockly/core";
import { javascriptGenerator as gen, Order } from "blockly/javascript";
import type { ProjectFile } from "../core/files";
import { parseUi, uiName, VALUE_TYPES } from "../core/ui";

type Kind = "screen" | "layer" | "node" | "button" | "input";
const refs: Record<Kind, [string, string][]> = { screen: [], layer: [], node: [], button: [], input: [] };

/** エディタで開いたとき、選択肢に出すUIを教える */
export function setUiFiles(files: ProjectFile[]) {
  for (const list of Object.values(refs)) list.length = 0;
  for (const f of files.filter((x) => x.kind === "ui")) {
    let doc;
    try { doc = parseUi(f.code); } catch { continue; }
    const name = uiName(f);
    refs.screen.push([name, f.id]);
    for (const l of doc.layers) {
      refs.layer.push([`${name} / ${l.name}`, `${f.id}/${l.id}`]);
      for (const n of l.nodes) {
        const entry: [string, string] = [`${name} / ${n.name}`, `${f.id}/${n.id}`];
        refs.node.push(entry);
        if (n.type === "button" || n.type === "message") refs.button.push(entry);
        if (VALUE_TYPES.includes(n.type)) refs.input.push(entry);
      }
    }
  }
}

class RefField extends Blockly.FieldDropdown {
  constructor(private kind: Kind) {
    super(() => (refs[kind].length ? refs[kind] : [["(UIがありません)", ""]]));
  }
  // 画面なしのコンパイルでは一覧が空なので、保存された値をそのまま受け付ける
  protected override doClassValidation_(value?: string) {
    return value ?? null;
  }
  protected override getText_() {
    return refs[this.kind]?.find((o) => o[1] === this.getValue())?.[0] ?? "(選んでください)";
  }
}

const refField = (kind: Kind) => new RefField(kind) as unknown as Blockly.Field<string | undefined>;
const PROPS: [string, string][] = [["文字", "text"], ["値", "value"], ["最大値", "max"], ["表示(真偽)", "visible"], ["文字の色", "color"], ["塗りの色", "fill"]];
const READS: [string, string][] = [...PROPS, ["文字数", "length"], ["行数", "lines"]];

function block(type: string, init: (b: Blockly.Block) => void, code: (b: Blockly.Block) => string | [string, number], output = false) {
  Blockly.Blocks[type] = {
    init(this: Blockly.Block) {
      this.setColour(340);
      this.setInputsInline(true);
      init(this);
      if (output) this.setOutput(true);
      else if (type !== "egm_ui_click" && type !== "egm_ui_input") { this.setPreviousStatement(true); this.setNextStatement(true); }
    },
  };
  gen.forBlock[type] = code;
}
const ref = (b: Blockly.Block, name = "REF") => JSON.stringify(b.getFieldValue(name));
const value = (b: Blockly.Block, name: string, fallback = "0") => gen.valueToCode(b, name, Order.NONE) || fallback;

for (const [type, label, method] of [["egm_ui_change", "UIを切り替える", "change"], ["egm_ui_show", "UIを重ねて表示", "show"], ["egm_ui_close", "UIを閉じる", "close"]])
  block(type, (b) => b.appendDummyInput().appendField(label).appendField(refField("screen"), "REF"), (b) => `game.ui.${method}(${ref(b)});\n`);
block("egm_ui_back", (b) => b.appendDummyInput().appendField("前のUIに戻る"), () => "game.ui.back();\n");
block("egm_ui_layer", (b) => b.appendDummyInput().appendField("レイヤー").appendField(refField("layer"), "REF").appendField("を")
  .appendField(new Blockly.FieldDropdown([["表示する", "showLayer"], ["隠す", "hideLayer"]]), "DO"), (b) => `game.ui.${b.getFieldValue("DO")}(${ref(b)});\n`);
block("egm_ui_order", (b) => {
  b.appendDummyInput().appendField("UI").appendField(refField("screen"), "REF").appendField("の表示順を");
  b.appendValueInput("N").setCheck("Number");
  b.appendDummyInput().appendField("にする");
}, (b) => `game.ui.setOrder(${ref(b)}, ${value(b, "N")});\n`);
block("egm_ui_layer_order", (b) => {
  b.appendDummyInput().appendField("レイヤー").appendField(refField("layer"), "REF").appendField("を奥から");
  b.appendValueInput("N").setCheck("Number");
  b.appendDummyInput().appendField("番目にする(0が一番奥)");
}, (b) => `game.ui.setLayerOrder(${ref(b)}, ${value(b, "N")});\n`);
block("egm_ui_set", (b) => {
  b.appendDummyInput().appendField("部品").appendField(refField("node"), "REF").appendField("の").appendField(new Blockly.FieldDropdown(PROPS), "PROP").appendField("を");
  b.appendValueInput("VALUE");
  b.appendDummyInput().appendField("にする");
}, (b) => `game.ui.set(${ref(b)}, ${ref(b, "PROP")}, ${value(b, "VALUE", "''")});\n`);
block("egm_ui_get", (b) => b.appendDummyInput().appendField("部品").appendField(refField("node"), "REF").appendField("の").appendField(new Blockly.FieldDropdown(READS), "PROP"),
  (b) => [`game.ui.get(${ref(b)}, ${ref(b, "PROP")})`, Order.FUNCTION_CALL], true);
// イベント。中身はcompile.tsがまとめる
block("egm_ui_click", (b) => {
  b.appendDummyInput().appendField("ボタン").appendField(refField("button"), "REF").appendField("が押されたとき");
  b.appendStatementInput("DO");
}, () => "");
block("egm_ui_input", (b) => {
  b.appendDummyInput().appendField("部品").appendField(refField("input"), "REF").appendField("の値が変わったとき");
  b.appendStatementInput("DO");
}, () => "");
