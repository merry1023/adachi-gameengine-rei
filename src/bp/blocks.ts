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
const xyz = (type: string, head: string, tail: string, unit = "") => ({
  type, message0: `${head} X %2${unit} Y %3${unit} Z %4${unit} ${tail}`, args0: [target, value("X", "Number"), value("Y", "Number"), value("Z", "Number")],
  colour: 210, ...statement,
});

Blockly.common.defineBlocksWithJsonArray([
  event("egm_start", "開始したとき"),
  // AGAIN: 前の回が「秒待つ」で終わっていなくても、次のフレームでまた始めるか
  { ...event("egm_update", "毎フレーム"), message0: "毎フレーム 実行中でも次を始める %1 %2 %3",
    args0: [{ type: "field_checkbox", name: "AGAIN", checked: false }, { type: "input_dummy" }, { type: "input_statement", name: "DO" }],
    tooltip: "チェックすると、前の回が待っている間も、次のフレームで同じ処理をもう一度始めます" },
  { type: "egm_dt", message0: "前のフレームからの秒数", output: "Number", colour: 45 },
  { type: "egm_key", message0: "%1 キーが押されている", args0: [dropdown("KEY", KEYS)], output: "Boolean", colour: 180 },
  { type: "egm_key_edge", message0: "%1 キーを %2", args0: [dropdown("KEY", KEYS), dropdown("EDGE", [["押した瞬間", "isPressed"], ["離した瞬間", "isReleased"]])], output: "Boolean", colour: 180 },
  { type: "egm_mouse_button", message0: "マウスの %1 ボタン %2", args0: [dropdown("BUTTON", [["左", "0"], ["中央", "1"], ["右", "2"]]), dropdown("EDGE", [["が押されている", "isDown"], ["を押した瞬間", "isPressed"], ["を離した瞬間", "isReleased"]])], output: "Boolean", colour: 180 },
  { type: "egm_mouse", message0: "マウスの %1", args0: [dropdown("PROP", [["X(px)", "x"], ["Y(px)", "y"], ["X(-1〜1)", "nx"], ["Y(-1〜1)", "ny"], ["横の移動量", "dx"], ["縦の移動量", "dy"], ["ホイール", "wheel"]])], output: "Number", colour: 180 },
  { type: "egm_screen", message0: "画面の %1", args0: [dropdown("PROP", [["幅", "width"], ["高さ", "height"]])], output: "Number", colour: 180 },
  { type: "egm_fullscreen", message0: "全画面表示にする", colour: 180, ...statement },
  { type: "egm_self", message0: "このオブジェクト", output: "Object", colour: 210 },
  { type: "egm_find", message0: "名前が %1 のオブジェクト", args0: [value("NAME", "String")], output: "Object", colour: 210 },
  xyz("egm_move", "%1 を", "だけ移動", " ㍍⊃"),
  xyz("egm_set_position", "白井ブロック %1 の位置を", "にする", " ㍍⊃"),
  xyz("egm_set_rotation", "%1 の回転(度)を", "にする"),
  xyz("egm_set_scale", "%1 の拡大率を", "にする"),
  { type: "egm_rotate", message0: "%1 を %2 軸で %3 度回転", args0: [target, dropdown("AXIS", AXES), value("DEG", "Number")], colour: 210, ...statement },
  { type: "egm_get", message0: "%1 の %2 %3", args0: [target, dropdown("PROP", [["位置", "position"], ["回転(度)", "rotation"], ["拡大率", "scale"]]), dropdown("AXIS", AXES)], output: "Number", inputsInline: true, colour: 210 },
  { type: "egm_distance", message0: "%1 と %2 の距離 ㍍⊃", args0: [value("A"), value("B")], output: "Number", inputsInline: true, colour: 210 },
  { type: "egm_look_at", message0: "%1 を %2 の方に向ける", args0: [target, value("TO")], colour: 210, ...statement },
  { type: "egm_clone", message0: "%1 を複製する", args0: [target], colour: 120, ...statement },
  { type: "egm_cloned", message0: "%1 を複製したもの", args0: [target], output: "Object", colour: 120 },
  { type: "egm_create", message0: "%1 を X %2 Y %3 Z %4 ㍍⊃ に作る", args0: [dropdown("SHAPE", [["立方体", "box"], ["球", "sphere"], ["円柱", "cylinder"], ["円錐", "cone"], ["三角錐", "pyramid"], ["平面", "plane"]]), value("X", "Number"), value("Y", "Number"), value("Z", "Number")], colour: 120, ...statement },
  { type: "egm_created", message0: "X %2 Y %3 Z %4 ㍍⊃ に作った %1", args0: [dropdown("SHAPE", [["立方体", "box"], ["球", "sphere"], ["円柱", "cylinder"], ["円錐", "cone"], ["三角錐", "pyramid"], ["平面", "plane"]]), value("X", "Number"), value("Y", "Number"), value("Z", "Number")], output: "Object", inputsInline: true, colour: 120 },
  { type: "egm_destroy", message0: "%1 を削除する", args0: [target], colour: 120, ...statement },
  { type: "egm_visible", message0: "%1 を %2", args0: [target, dropdown("ON", [["表示する", "true"], ["隠す", "false"]])], colour: 210, ...statement },
  { type: "egm_set_prop", message0: "%1 の %2 を %3 にする", args0: [target, dropdown("PROP", [["名前", "name"], ["色", "color"], ["視野角", "fov"], ["平行投影", "ortho"], ["映る縦の長さ", "size"], ["ミュート", "muted"], ["距離で音量を変える", "falloff"]]), value("VALUE")], colour: 210, ...statement },
  { type: "egm_get_prop", message0: "%1 の %2", args0: [target, dropdown("PROP", [...[["名前", "name"], ["色", "color"], ["視野角", "fov"], ["平行投影", "ortho"], ["映る縦の長さ", "size"], ["ミュート", "muted"], ["距離で音量を変える", "falloff"]], ["カメラ番号", "cameraNo"]])], output: null, inputsInline: true, colour: 210 },
  { type: "egm_use_camera", message0: "カメラを %1 に切り替える", args0: [value("CAMERA")], colour: 210, ...statement },
  { type: "egm_current_camera", message0: "使用中のカメラ", output: "Object", colour: 210 },
  { type: "egm_set_shared", message0: "ゲーム変数 %1 を %2 にする", args0: [value("NAME", "String"), value("VALUE")], colour: 310, ...statement },
  { type: "egm_change_shared", message0: "ゲーム変数 %1 を %2 増やす", args0: [value("NAME", "String"), value("VALUE", "Number")], colour: 310, ...statement },
  { type: "egm_get_shared", message0: "ゲーム変数 %1", args0: [value("NAME", "String")], output: null, colour: 310 },
  { type: "egm_log", message0: "ログを出す。 %1", args0: [value("TEXT")], colour: 160, ...statement },
  { type: "egm_flow_log", message0: "ログ米を流す。 %1", args0: [value("TEXT")], colour: 160, ...statement },
]);

const arg = (b: Blockly.Block, name: string, fallback = "0") => gen.valueToCode(b, name, Order.NONE) || fallback;
const object = (b: Blockly.Block) => `need(${arg(b, "T", "obj")})`;
const name = (b: Blockly.Block) => arg(b, "NAME", "''");
const vector = (b: Blockly.Block) => ["X", "Y", "Z"].map((a) => arg(b, a));

// イベントの中身はcompile.tsがまとめる
gen.forBlock["egm_start"] = gen.forBlock["egm_update"] = () => "";
gen.forBlock["egm_dt"] = () => ["dt", Order.ATOMIC];
gen.forBlock["egm_key"] = (b) => [`game.input.isDown('${b.getFieldValue("KEY")}')`, Order.FUNCTION_CALL];
gen.forBlock["egm_key_edge"] = (b) => [`game.input.${b.getFieldValue("EDGE")}('${b.getFieldValue("KEY")}')`, Order.FUNCTION_CALL];
gen.forBlock["egm_mouse_button"] = (b) => [`game.input.${b.getFieldValue("EDGE")}('Mouse${b.getFieldValue("BUTTON")}')`, Order.FUNCTION_CALL];
gen.forBlock["egm_mouse"] = (b) => [`game.input.mouse.${b.getFieldValue("PROP")}`, Order.MEMBER];
gen.forBlock["egm_screen"] = (b) => [`game.screen.${b.getFieldValue("PROP")}`, Order.MEMBER];
gen.forBlock["egm_fullscreen"] = () => "game.screen.fullscreen();\n";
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
gen.forBlock["egm_distance"] = (b) => [`game.distance(${arg(b, "A", "obj")}, ${arg(b, "B", "obj")})`, Order.FUNCTION_CALL];
gen.forBlock["egm_look_at"] = (b) => `game.lookAt(${object(b)}, ${arg(b, "TO", "obj")});\n`;
gen.forBlock["egm_clone"] = (b) => `game.clone(${object(b)});\n`;
gen.forBlock["egm_cloned"] = (b) => [`game.clone(${object(b)})`, Order.FUNCTION_CALL];
const creation = (b: Blockly.Block) => `game.create('${b.getFieldValue("SHAPE")}', ${vector(b).join(", ")})`;
gen.forBlock["egm_create"] = (b) => `${creation(b)};\n`;
gen.forBlock["egm_created"] = (b) => [creation(b), Order.FUNCTION_CALL];
gen.forBlock["egm_destroy"] = (b) => `game.destroy(${object(b)});\n`;
gen.forBlock["egm_visible"] = (b) => `${object(b)}.visible = ${b.getFieldValue("ON")};\n`;
gen.forBlock["egm_set_prop"] = (b) => `${object(b)}.${b.getFieldValue("PROP")} = ${arg(b, "VALUE")};\n`;
gen.forBlock["egm_get_prop"] = (b) => [`${object(b)}.${b.getFieldValue("PROP")}`, Order.MEMBER];
gen.forBlock["egm_use_camera"] = (b) => `game.camera.use(${arg(b, "CAMERA", "1")});\n`;
gen.forBlock["egm_current_camera"] = () => ["game.camera.current", Order.MEMBER];
gen.forBlock["egm_set_shared"] = (b) => `game.vars[${name(b)}] = ${arg(b, "VALUE")};\n`;
gen.forBlock["egm_change_shared"] = (b) => `game.vars[${name(b)}] = (Number(game.vars[${name(b)}]) || 0) + (${arg(b, "VALUE")});\n`;
gen.forBlock["egm_get_shared"] = (b) => [`game.vars[${name(b)}]`, Order.MEMBER];
gen.forBlock["egm_log"] = (b) => `game.log(${arg(b, "TEXT", "''")});\n`;
gen.forBlock["egm_flow_log"] = (b) => `game.flowLog(${arg(b, "TEXT", "''")});\n`;

// 待つ・構造体・ベクトル・BGMと効果音
const BGM = [["一時停止", "pauseBgm"], ["再開", "resumeBgm"], ["最初から再生", "restartBgm"], ["停止", "stopBgm"]];
const INFO = [["曲名", "title"], ["アーティスト", "artist"], ["アルバム", "album"], ["作曲者", "composer"], ["年", "year"],
  ["歌詞", "lyrics"], ["アルバム画像", "picture"], ["長さ(秒)", "duration"]];
const label = (name: string) => ({ type: "field_label_serializable", name, text: "" });

Blockly.common.defineBlocksWithJsonArray([
  { type: "egm_wait", message0: "%1 秒待つ", args0: [value("SEC", "Number")], colour: 120, ...statement },
  { type: "egm_struct_new", message0: "新しい %1", args0: [label("NAME")], output: null, colour: 260 },
  { type: "egm_struct_get", message0: "%1 の %2", args0: [value("S"), label("FIELD")], output: null, inputsInline: true, colour: 260 },
  { type: "egm_struct_set", message0: "%1 の %2 を %3 にする", args0: [value("S"), label("FIELD"), value("VALUE")], colour: 260, ...statement },
  { type: "egm_vec", message0: "ベクトル X %1 Y %2 Z %3", args0: [value("X", "Number"), value("Y", "Number"), value("Z", "Number")], output: null, inputsInline: true, colour: 260 },
  { type: "egm_vec_get", message0: "%1 の %2", args0: [value("V"), dropdown("AXIS", AXES)], output: "Number", inputsInline: true, colour: 260 },
  { type: "egm_bgm", message0: "BGMとして %1 を再生", args0: [value("NAME", "String")], colour: 290, ...statement },
  { type: "egm_se", message0: "効果音として %1 を再生", args0: [value("NAME", "String")], colour: 290, ...statement },
  { type: "egm_se_stop", message0: "効果音をすべて停止", colour: 290, ...statement },
  { type: "egm_bgm_control", message0: "BGMを %1", args0: [dropdown("DO", BGM)], colour: 290, ...statement },
  { type: "egm_bgm_skip", message0: "BGMを %1 秒 %2", args0: [value("SEC", "Number"), dropdown("DIR", [["進める", "1"], ["戻す", "-1"]])], colour: 290, ...statement },
  { type: "egm_bgm_seek", message0: "BGMを %1 秒の位置に移動", args0: [value("SEC", "Number")], colour: 290, ...statement },
  { type: "egm_bgm_time", message0: "BGMの再生位置(秒)", output: "Number", colour: 290 },
  { type: "egm_audio_info", message0: "%1 の %2", args0: [value("NAME", "String"), dropdown("KEY", INFO)], output: null, inputsInline: true, colour: 290 },
]);

const field = (b: Blockly.Block, name: string) => JSON.stringify(b.getFieldValue(name));
gen.forBlock["egm_wait"] = (b) => `await game.wait(${arg(b, "SEC")});\nloops = 0;\n`;
gen.forBlock["egm_struct_new"] = (b) => [`game.struct(${field(b, "NAME")})`, Order.FUNCTION_CALL];
gen.forBlock["egm_struct_get"] = (b) => [`(${arg(b, "S", "null")})[${field(b, "FIELD")}]`, Order.MEMBER];
gen.forBlock["egm_struct_set"] = (b) => `;(${arg(b, "S", "null")})[${field(b, "FIELD")}] = ${arg(b, "VALUE")};\n`;
gen.forBlock["egm_vec"] = (b) => [`({ x: ${arg(b, "X")}, y: ${arg(b, "Y")}, z: ${arg(b, "Z")} })`, Order.ATOMIC];
gen.forBlock["egm_vec_get"] = (b) => [`(${arg(b, "V", "null")}).${b.getFieldValue("AXIS")}`, Order.MEMBER];
gen.forBlock["egm_bgm"] = (b) => `game.audio.bgm(${name(b)});\n`;
gen.forBlock["egm_se"] = (b) => `game.audio.se(${name(b)});\n`;
gen.forBlock["egm_se_stop"] = () => "game.audio.stopSe();\n";
gen.forBlock["egm_bgm_control"] = (b) => `game.audio.${b.getFieldValue("DO")}();\n`;
gen.forBlock["egm_bgm_skip"] = (b) => `game.audio.skipBgm((${arg(b, "SEC")}) * ${b.getFieldValue("DIR")});\n`;
gen.forBlock["egm_bgm_seek"] = (b) => `game.audio.seekBgm(${arg(b, "SEC")});\n`;
gen.forBlock["egm_bgm_time"] = () => ["game.audio.bgmTime()", Order.FUNCTION_CALL];
gen.forBlock["egm_audio_info"] = (b) => [`game.audio.info(${name(b)})[${field(b, "KEY")}]`, Order.MEMBER];
