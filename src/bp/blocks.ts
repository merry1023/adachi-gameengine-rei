// easygame-maker用のブロックと、そのJavaScriptへの変換
import * as Blockly from "blockly/core";
import "blockly/blocks";
import * as ja from "blockly/msg/ja";
import { javascriptGenerator as gen, Order } from "blockly/javascript";

Blockly.setLocale(ja as unknown as Record<string, string>);

const KEYS = [
  ..."WASDQEZXCRFV".split("").map((k) => [k, `Key${k}`]),
  ["↑", "ArrowUp"], ["↓", "ArrowDown"], ["←", "ArrowLeft"], ["→", "ArrowRight"],
  ["スペース", "Space"], ["Shift", "ShiftLeft"], ["Enter", "Enter"],
];
const AXES = [["X", "x"], ["Y", "y"], ["Z", "z"]];

const dropdown = (name: string, options: string[][]) => ({ type: "field_dropdown", name, options });
const value = (name: string, check?: string) => ({ type: "input_value", name, ...(check && { check }) });
const target = value("T", "Object");
const statement = { previousStatement: null, nextStatement: null, inputsInline: true };

const event = (type: string, label: string) => ({
  type, message0: `${label} %1 %2`, args0: [{ type: "input_dummy" }, { type: "input_statement", name: "DO" }], colour: 45,
});
const xyz = (type: string, head: string, tail: string) => ({
  type, message0: `${head} X %2 Y %3 Z %4 ${tail}`, args0: [target, value("X", "Number"), value("Y", "Number"), value("Z", "Number")],
  colour: 210, ...statement,
});

Blockly.common.defineBlocksWithJsonArray([
  event("egm_start", "開始したとき"),
  event("egm_update", "毎フレーム"),
  { type: "egm_dt", message0: "前のフレームからの秒数", output: "Number", colour: 45 },
  { type: "egm_key", message0: "%1 キーが押されている", args0: [dropdown("KEY", KEYS)], output: "Boolean", colour: 180 },
  { type: "egm_self", message0: "このオブジェクト", output: "Object", colour: 210 },
  { type: "egm_find", message0: "名前が %1 のオブジェクト", args0: [value("NAME", "String")], output: "Object", colour: 210 },
  xyz("egm_move", "%1 を", "だけ移動"),
  xyz("egm_set_position", "%1 の位置を", "にする"),
  xyz("egm_set_rotation", "%1 の回転(度)を", "にする"),
  xyz("egm_set_scale", "%1 の拡大率を", "にする"),
  { type: "egm_rotate", message0: "%1 を %2 軸で %3 度回転", args0: [target, dropdown("AXIS", AXES), value("DEG", "Number")], colour: 210, ...statement },
  { type: "egm_get", message0: "%1 の %2 %3", args0: [target, dropdown("PROP", [["位置", "position"], ["回転(度)", "rotation"], ["拡大率", "scale"]]), dropdown("AXIS", AXES)], output: "Number", inputsInline: true, colour: 210 },
  { type: "egm_visible", message0: "%1 を %2", args0: [target, dropdown("ON", [["表示する", "true"], ["隠す", "false"]])], colour: 210, ...statement },
  { type: "egm_set_shared", message0: "ゲーム変数 %1 を %2 にする", args0: [value("NAME", "String"), value("VALUE")], colour: 310, ...statement },
  { type: "egm_change_shared", message0: "ゲーム変数 %1 を %2 増やす", args0: [value("NAME", "String"), value("VALUE", "Number")], colour: 310, ...statement },
  { type: "egm_get_shared", message0: "ゲーム変数 %1", args0: [value("NAME", "String")], output: null, colour: 310 },
  { type: "egm_log", message0: "ログに出す %1", args0: [value("TEXT")], colour: 160, ...statement },
]);

const arg = (b: Blockly.Block, name: string, fallback = "0") => gen.valueToCode(b, name, Order.NONE) || fallback;
const object = (b: Blockly.Block) => `need(${arg(b, "T", "obj")})`;
const name = (b: Blockly.Block) => arg(b, "NAME", "''");
const vector = (b: Blockly.Block) => ["X", "Y", "Z"].map((a) => arg(b, a));

// イベントの中身はcompile.tsがまとめる
gen.forBlock["egm_start"] = gen.forBlock["egm_update"] = () => "";
gen.forBlock["egm_dt"] = () => ["dt", Order.ATOMIC];
gen.forBlock["egm_key"] = (b) => [`game.input.isDown('${b.getFieldValue("KEY")}')`, Order.FUNCTION_CALL];
gen.forBlock["egm_self"] = () => ["obj", Order.ATOMIC];
gen.forBlock["egm_find"] = (b) => [`game.find(${name(b)})`, Order.FUNCTION_CALL];
gen.forBlock["egm_move"] = (b) => {
  const [x, y, z] = vector(b);
  return `{\n  const p = ${object(b)}.position;\n  p.set(p.x + (${x}), p.y + (${y}), p.z + (${z}));\n}\n`;
};
gen.forBlock["egm_set_position"] = (b) => `${object(b)}.position.set(${vector(b).join(", ")});\n`;
gen.forBlock["egm_set_rotation"] = (b) => `${object(b)}.rotation.set(${vector(b).map((v) => `(${v}) * Math.PI / 180`).join(", ")});\n`;
gen.forBlock["egm_set_scale"] = (b) => `${object(b)}.scale.set(${vector(b).join(", ")});\n`;
gen.forBlock["egm_rotate"] = (b) => `${object(b)}.rotation.${b.getFieldValue("AXIS")} += (${arg(b, "DEG")}) * Math.PI / 180;\n`;
gen.forBlock["egm_get"] = (b) => {
  const prop = b.getFieldValue("PROP");
  const code = `${object(b)}.${prop}.${b.getFieldValue("AXIS")}`;
  return prop === "rotation" ? [`${code} * 180 / Math.PI`, Order.DIVISION] : [code, Order.MEMBER];
};
gen.forBlock["egm_visible"] = (b) => `${object(b)}.visible = ${b.getFieldValue("ON")};\n`;
gen.forBlock["egm_set_shared"] = (b) => `game.vars[${name(b)}] = ${arg(b, "VALUE")};\n`;
gen.forBlock["egm_change_shared"] = (b) => `game.vars[${name(b)}] = (Number(game.vars[${name(b)}]) || 0) + (${arg(b, "VALUE")});\n`;
gen.forBlock["egm_get_shared"] = (b) => [`game.vars[${name(b)}]`, Order.MEMBER];
gen.forBlock["egm_log"] = (b) => `game.log(${arg(b, "TEXT", "''")});\n`;
