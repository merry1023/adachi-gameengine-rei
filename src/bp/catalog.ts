// 追加メニューの中身。categoryは何段でも入れ子にできる
import * as Blockly from "blockly/core";
import type { ProjectFile } from "../core/files";
import { parseStruct, structName } from "../core/struct";

export interface Assets { structs: ProjectFile[]; sounds: string[]; media: string[] }

type State = Blockly.serialization.blocks.State;
export type Entry =
  | { label: string; children: () => Entry[] }
  | { label: string; block: State }
  | { label: string; action: () => void };

const folder = (label: string, ...list: Entry[]) => ({ label, children: () => list });
const num = (n: number) => ({ shadow: { type: "math_number", fields: { NUM: n } } });
const str = (s: string) => ({ shadow: { type: "text", fields: { TEXT: s } } });
const me = { shadow: { type: "egm_self" } };
const item = (label: string, type: string, rest: Omit<State, "type"> = {}): Entry => ({ label, block: { type, ...rest } });
const xyz = (label: string, type: string, n = 0) => item(label, type, { inputs: { T: me, X: num(n), Y: num(n), Z: num(n) } });

export function catalog(ws: Blockly.WorkspaceSvg, assets: Assets): Entry[] {
  const structs = (): Entry[] => [
    ...assets.structs.map((file) => {
      const name = structName(file);
      let fields: { name: string }[] = [];
      try { fields = parseStruct(file.code); } catch { /* 読めない構造体は項目なし */ }
      return folder(name,
        item(`新しい ${name}`, "egm_struct_new", { fields: { NAME: name } }),
        ...fields.flatMap((f) => [
          item(`${f.name} を取り出す`, "egm_struct_get", { fields: { FIELD: f.name } }),
          item(`${f.name} を書き換える`, "egm_struct_set", { fields: { FIELD: f.name } }),
        ]));
    }),
    item("ベクトルを作る", "egm_vec", { inputs: { X: num(0), Y: num(0), Z: num(0) } }),
    item("ベクトルのX・Y・Z", "egm_vec_get"),
  ];
  const audio = (): Entry[] => {
    const names = assets.sounds.length ? assets.sounds : ["music.mp3"];
    const each = (label: string, type: string) => folder(label,
      ...names.map((n) => item(n, type, { inputs: { NAME: str(n) } })));
    return [
      each("BGMを再生", "egm_bgm"), each("効果音を再生", "egm_se"),
      item("BGMを一時停止・再開・最初から・停止", "egm_bgm_control"),
      item("BGMを秒数だけ進める・戻す", "egm_bgm_skip", { inputs: { SEC: num(10) } }),
      item("BGMを指定の秒へ移動", "egm_bgm_seek", { inputs: { SEC: num(30) } }),
      item("BGMの再生位置", "egm_bgm_time"),
      item("効果音をすべて停止", "egm_se_stop"),
      item("音量を変える", "egm_volume", { inputs: { VALUE: num(50) } }),
      each("曲の情報", "egm_audio_info"),
    ];
  };
  const media = (): Entry[] => {
    const names = assets.media.length ? assets.media : ["movie.mp4"];
    const on = (label: string, type: string, rest: Omit<State, "type"> = {}) => item(label, type, { ...rest, inputs: { T: me, ...rest.inputs } });
    return [
      folder("面に表示する", ...names.map((n) => on(n, "egm_media_show", { inputs: { NAME: str(n) } }))),
      on("画像・動画を消す", "egm_media_hide"),
      on("動画を一時停止・再開・最初から・停止", "egm_media_control"),
      on("動画を秒数だけ進める・戻す", "egm_media_skip", { inputs: { SEC: num(10) } }),
      on("動画を指定の秒へ移動", "egm_media_seek", { inputs: { SEC: num(30) } }),
      on("動画の再生位置・長さ", "egm_media_get"),
      on("動画の音量", "egm_media_volume", { inputs: { VALUE: num(50) } }),
      on("動画のループ・消音", "egm_media_flag"),
    ];
  };
  const variables = (): Entry[] => [
    { label: "＋ 変数を作る", action: () => Blockly.Variables.createVariableButtonHandler(ws) },
    ...ws.getVariableMap().getAllVariables().map((v) => {
      const fields = { VAR: { id: v.getId() } };
      return folder(v.getName(),
        item(`${v.getName()} を〜にする`, "variables_set", { fields, inputs: { VALUE: num(0) } }),
        item(`${v.getName()} を〜増やす`, "math_change", { fields, inputs: { DELTA: num(1) } }),
        item(`${v.getName()} の値`, "variables_get", { fields }));
    }),
  ];
  const functions = (): Entry[] => {
    const [plain, returning] = Blockly.Procedures.allProcedures(ws);
    const call = (type: string) => ([name, params]: [string, string[], boolean]) =>
      item(`${name} を呼ぶ`, type, { extraState: { name, params } });
    return [
      item("関数を作る", "procedures_defnoreturn"),
      item("値を返す関数を作る", "procedures_defreturn"),
      ...plain.map(call("procedures_callnoreturn")),
      ...returning.map(call("procedures_callreturn")),
    ];
  };

  return [
    folder("イベント",
      item("開始したとき", "egm_start"),
      item("毎フレーム", "egm_update"),
      item("前のフレームからの秒数", "egm_dt")),
    folder("入力",
      folder("キーボード", item("キーが押されている", "egm_key"))),
    folder("オブジェクト",
      folder("対象",
        item("このオブジェクト", "egm_self"),
        item("名前で探す", "egm_find", { inputs: { NAME: str("立方体") } })),
      folder("動かす",
        folder("移動", xyz("移動する", "egm_move"), xyz("位置を決める", "egm_set_position")),
        folder("回転",
          item("軸を指定して回転する", "egm_rotate", { fields: { AXIS: "y" }, inputs: { T: me, DEG: num(90) } }),
          xyz("回転を決める", "egm_set_rotation")),
        folder("大きさ", xyz("拡大率を決める", "egm_set_scale", 1))),
      folder("調べる",
        item("位置・回転・拡大率", "egm_get", { inputs: { T: me } }),
        item("名前", "egm_get_name", { inputs: { T: me } }),
        item("色", "egm_get_color", { inputs: { T: me } })),
      folder("見た目",
        item("表示する・隠す", "egm_visible", { inputs: { T: me } }),
        item("色を変える", "egm_set_color", { inputs: { T: me, VALUE: { shadow: { type: "egm_color", fields: { COLOR: "#e53935" } } } } }),
        item("色", "egm_color"),
        item("名前を変える", "egm_set_name", { inputs: { T: me, VALUE: str("名前") } })),
      folder("テキスト",
        item("内容・サイズ・色を変える", "egm_text_set", { inputs: { T: me, VALUE: str("こんにちは") } }),
        item("背景の表示・太字", "egm_text_flag", { inputs: { T: me } }),
        item("文字揃え", "egm_text_align", { inputs: { T: me }, fields: { VALUE: "center" } }),
        item("フォント", "egm_text_font", { inputs: { T: me } }),
        item("テキストの内容などを調べる", "egm_text_get", { inputs: { T: me } }),
        item("色", "egm_color")),
      folder("カメラ",
        item("投影を切り替える", "egm_camera_projection", { inputs: { T: me } }),
        item("視野角・映る大きさを変える", "egm_camera_set", { inputs: { T: me, VALUE: num(60) } }),
        item("カメラの設定を調べる", "egm_camera_get", { inputs: { T: me } })),
      folder("音のオブジェクト",
        item("ミュート・距離減衰を変える", "egm_sound_set", { inputs: { T: me } }),
        item("ミュート・距離減衰を調べる", "egm_sound_get", { inputs: { T: me } }))),
    { label: "画像・動画", children: media },
    { label: "音", children: audio },
    { label: "構造体・ベクトル", children: structs },
    folder("制御",
      item("秒待つ", "egm_wait", { inputs: { SEC: num(1) } }),
      folder("条件",
        item("もし", "controls_if"),
        item("もし・でなければ", "controls_if", { extraState: { hasElse: true } })),
      folder("繰り返し",
        item("回数を指定して繰り返す", "controls_repeat_ext", { inputs: { TIMES: num(10) } }),
        item("条件の間繰り返す", "controls_whileUntil"),
        item("数を数えながら繰り返す", "controls_for", { inputs: { FROM: num(1), TO: num(10), BY: num(1) } }),
        item("繰り返しを抜ける・次へ進む", "controls_flow_statements"))),
    folder("計算",
      folder("数値",
        item("数", "math_number"),
        item("足し算などの四則演算", "math_arithmetic", { inputs: { A: num(1), B: num(1) } }),
        item("割った余り", "math_modulo", { inputs: { DIVIDEND: num(10), DIVISOR: num(3) } }),
        item("平方根・絶対値など", "math_single", { inputs: { NUM: num(9) } }),
        item("四捨五入・切り上げ・切り捨て", "math_round", { inputs: { NUM: num(3.1) } }),
        item("三角関数", "math_trig", { inputs: { NUM: num(45) } }),
        item("円周率などの定数", "math_constant"),
        item("範囲内に収める", "math_constrain", { inputs: { VALUE: num(50), LOW: num(1), HIGH: num(100) } })),
      folder("乱数",
        item("整数の乱数", "math_random_int", { inputs: { FROM: num(1), TO: num(100) } }),
        item("0〜1の乱数", "math_random_float")),
      folder("論理",
        item("比較", "logic_compare"),
        item("かつ・または", "logic_operation"),
        item("〜ではない", "logic_negate"),
        item("真・偽", "logic_boolean"),
        item("条件で値を選ぶ", "logic_ternary"))),
    folder("文字とリスト",
      folder("文字",
        item("文字", "text"),
        item("文字をつなげる", "text_join"),
        item("文字の長さ", "text_length"),
        item("改行(文字をつなげると一緒に使う)", "egm_newline")),
      folder("リスト",
        item("リストを作る", "lists_create_with"),
        item("リストの長さ", "lists_length"),
        item("リストから取り出す", "lists_getIndex"),
        item("リストを書き換える", "lists_setIndex"))),
    folder("変数",
      { label: "このスクリプトの変数", children: variables },
      folder("ゲーム全体の変数",
        item("ゲーム変数を決める", "egm_set_shared", { inputs: { NAME: str("score"), VALUE: num(0) } }),
        item("ゲーム変数を増やす", "egm_change_shared", { inputs: { NAME: str("score"), VALUE: num(1) } }),
        item("ゲーム変数の値", "egm_get_shared", { inputs: { NAME: str("score") } }))),
    { label: "関数", children: functions },
    folder("ログ", item("ログに出す", "egm_log", { inputs: { TEXT: str("こんにちは") } })),
  ];
}
