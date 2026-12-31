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

// 音量、色・名前、テキスト、音・カメラのオブジェクト、面の画像・動画
const ON_OFF = [["オン", "true"], ["オフ", "false"]];
const VOLUME = [["BGM", "bgm"], ["効果音", "se"], ["環境音", "ambient"], ["動画", "video"], ["すべて", "all"]];
const COLORS = [["白", "#ffffff"], ["黒", "#000000"], ["灰", "#808080"], ["赤", "#e53935"], ["橙", "#fb8c00"], ["黄", "#fdd835"],
  ["緑", "#43a047"], ["水色", "#29b6f6"], ["青", "#1e6fe0"], ["紫", "#8e44ad"], ["桃", "#f06292"]];
const FACE = [["すべての面", "all"], ["前", "front"], ["後ろ", "back"], ["右", "right"], ["左", "left"], ["上", "top"], ["下", "bottom"], ["側面", "side"]];
// [表示名, キー, 値の種類]
const TEXT_PROPS = [["内容", "content"], ["フォントサイズ", "size"], ["文字色", "color"], ["背景色", "background"]];
const TEXT_FLAGS = [["背景の表示", "showBackground"], ["太字", "bold"]];
const TEXT_ALIGN = [["左揃え", "left"], ["中央揃え", "center"], ["右揃え", "right"]];
const TEXT_FONT = [["ゴシック", "gothic"], ["明朝", "mincho"], ["等幅", "mono"]];
const set = (type: string, message0: string, args0: object[], colour: number) => ({ type, message0, args0, colour, ...statement });
const get = (type: string, message0: string, args0: object[], colour: number, output: string | null = null) =>
  ({ type, message0, args0, colour, output, inputsInline: true });

Blockly.common.defineBlocksWithJsonArray([
  set("egm_volume", "%1 の音量を %2 %にする", [dropdown("KIND", VOLUME), value("VALUE", "Number")], 290),
  get("egm_newline", "改行", [], 160, "String"),
  get("egm_color", "色 %1", [dropdown("COLOR", COLORS)], 20, "String"),
  set("egm_set_color", "%1 の色を %2 にする", [target, value("VALUE", "String")], 20),
  get("egm_get_color", "%1 の色", [target], 20, "String"),
  set("egm_set_name", "%1 の名前を %2 にする", [target, value("VALUE", "String")], 210),
  get("egm_get_name", "%1 の名前", [target], 210, "String"),
  set("egm_text_set", "%1 の %2 を %3 にする", [target, dropdown("KEY", TEXT_PROPS), value("VALUE")], 20),
  set("egm_text_flag", "%1 の %2 を %3 にする", [target, dropdown("KEY", TEXT_FLAGS), dropdown("ON", ON_OFF)], 20),
  set("egm_text_align", "%1 の文字を %2 にする", [target, dropdown("VALUE", TEXT_ALIGN)], 20),
  set("egm_text_font", "%1 のフォントを %2 にする", [target, dropdown("VALUE", TEXT_FONT)], 20),
  get("egm_text_get", "%1 の %2", [target, dropdown("KEY", [...TEXT_PROPS, ...TEXT_FLAGS, ["文字揃え", "align"], ["フォント", "font"]])], 20),
  set("egm_sound_set", "%1 の %2 を %3 にする", [target, dropdown("KEY", [["ミュート", "muted"], ["距離減衰", "falloff"]]), dropdown("ON", ON_OFF)], 290),
  get("egm_sound_get", "%1 の %2", [target, dropdown("KEY", [["ミュート", "muted"], ["距離減衰", "falloff"]])], 290, "Boolean"),
  set("egm_camera_projection", "%1 の投影を %2 にする", [target, dropdown("ORTHO", [["パースペクティブ", "false"], ["平行投影", "true"]])], 45),
  set("egm_camera_set", "%1 の %2 を %3 にする", [target, dropdown("KEY", [["視野角(度)", "fov"], ["映る縦の長さ", "size"]]), value("VALUE", "Number")], 45),
  get("egm_camera_get", "%1 の %2", [target, dropdown("KEY", [["視野角(度)", "fov"], ["映る縦の長さ", "size"], ["平行投影", "ortho"]])], 45),
  set("egm_media_show", "%1 の %2 に %3 を表示", [target, dropdown("FACE", FACE), value("NAME", "String")], 330),
  set("egm_media_hide", "%1 の %2 の画像・動画を消す", [target, dropdown("FACE", FACE)], 330),
  set("egm_media_control", "%1 の動画を %2", [target, dropdown("DO", [["一時停止", "pause"], ["再開", "resume"], ["最初から再生", "restart"], ["停止", "stop"]])], 330),
  set("egm_media_skip", "%1 の動画を %2 秒 %3", [target, value("SEC", "Number"), dropdown("DIR", [["進める", "1"], ["戻す", "-1"]])], 330),
  set("egm_media_seek", "%1 の動画を %2 秒の位置に移動", [target, value("SEC", "Number")], 330),
  set("egm_media_volume", "%1 の動画の音量を %2 %にする", [target, value("VALUE", "Number")], 330),
  set("egm_media_flag", "%1 の動画の %2 を %3 にする", [target, dropdown("KEY", [["ループ", "loop"], ["消音", "mute"]]), dropdown("ON", ON_OFF)], 330),
  get("egm_media_get", "%1 の動画の %2", [target, dropdown("KEY", [["再生位置(秒)", "time"], ["長さ(秒)", "duration"]])], 330, "Number"),
]);

const choice = (b: Blockly.Block, name: string) => b.getFieldValue(name) as string;
const input = (b: Blockly.Block) => arg(b, "VALUE", "''");
const call = (code: string): [string, Order] => [code, Order.FUNCTION_CALL];
const member = (code: string): [string, Order] => [code, Order.MEMBER];
gen.forBlock["egm_volume"] = (b) => `game.audio.volume('${choice(b, "KIND")}', ${arg(b, "VALUE", "100")});\n`;
gen.forBlock["egm_newline"] = () => ["'\\n'", Order.ATOMIC];
gen.forBlock["egm_color"] = (b) => [`'${choice(b, "COLOR")}'`, Order.ATOMIC];
gen.forBlock["egm_set_color"] = (b) => `game.setColor(${object(b)}, ${input(b)});\n`;
gen.forBlock["egm_get_color"] = (b) => call(`game.getColor(${object(b)})`);
gen.forBlock["egm_set_name"] = (b) => `${object(b)}.name = String(${input(b)});\n`;
gen.forBlock["egm_get_name"] = (b) => member(`${object(b)}.name`);
gen.forBlock["egm_text_set"] = (b) => `game.setText(${object(b)}, { ${choice(b, "KEY")}: ${input(b)} });\n`;
gen.forBlock["egm_text_flag"] = (b) => `game.setText(${object(b)}, { ${choice(b, "KEY")}: ${choice(b, "ON")} });\n`;
gen.forBlock["egm_text_align"] = (b) => `game.setText(${object(b)}, { align: '${choice(b, "VALUE")}' });\n`;
gen.forBlock["egm_text_font"] = (b) => `game.setText(${object(b)}, { font: '${choice(b, "VALUE")}' });\n`;
gen.forBlock["egm_text_get"] = (b) => member(`game.getText(${object(b)}).${choice(b, "KEY")}`);
gen.forBlock["egm_sound_set"] = (b) => `game.setSound(${object(b)}, { ${choice(b, "KEY")}: ${choice(b, "ON")} });\n`;
gen.forBlock["egm_sound_get"] = (b) => member(`game.getSound(${object(b)}).${choice(b, "KEY")}`);
gen.forBlock["egm_camera_projection"] = (b) => `game.setCamera(${object(b)}, { ortho: ${choice(b, "ORTHO")} });\n`;
gen.forBlock["egm_camera_set"] = (b) => `game.setCamera(${object(b)}, { ${choice(b, "KEY")}: ${arg(b, "VALUE")} });\n`;
gen.forBlock["egm_camera_get"] = (b) => member(`game.getCamera(${object(b)}).${choice(b, "KEY")}`);
gen.forBlock["egm_media_show"] = (b) => `game.media.show(${object(b)}, ${name(b)}, '${choice(b, "FACE")}');\n`;
gen.forBlock["egm_media_hide"] = (b) => `game.media.hide(${object(b)}, '${choice(b, "FACE")}');\n`;
gen.forBlock["egm_media_control"] = (b) => `game.media.${choice(b, "DO")}(${object(b)});\n`;
gen.forBlock["egm_media_skip"] = (b) => `game.media.skip(${object(b)}, (${arg(b, "SEC")}) * ${choice(b, "DIR")});\n`;
gen.forBlock["egm_media_seek"] = (b) => `game.media.seek(${object(b)}, ${arg(b, "SEC")});\n`;
gen.forBlock["egm_media_volume"] = (b) => `game.media.volume(${object(b)}, ${arg(b, "VALUE", "100")});\n`;
gen.forBlock["egm_media_flag"] = (b) => `game.media.${choice(b, "KEY")}(${object(b)}, ${choice(b, "ON")});\n`;
gen.forBlock["egm_media_get"] = (b) => call(`game.media.${choice(b, "KEY")}(${object(b)})`);
