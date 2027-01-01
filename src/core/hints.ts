// 歌詞を曲に合わせるときのヒント。bpのブロックとjsの関数にマウスを重ねると出る
const FILE = "ずれるときは、まず音楽プレイヤーで曲ファイル自体の歌詞がずれていないか確認。";
const CLOCK = "「秒待つ」を重ねるとずれが溜まるので、毎フレームでBGMの再生位置と歌詞の時刻を比べるのがおすすめ。";

export const SYNC_HINTS: Record<string, string> = {
  lyricTime: `${FILE}\nBGMの再生位置がこの時刻以上になったら、文字を出すと合わせやすい。`,
  lyricGap: `${FILE}\n${CLOCK}`,
  bgmTime: `${FILE}\n歌詞の時刻と比べると、重くて止まっても次のフレームで追いつく。`,
  wait: "歌詞を合わせる場合の注意: " + CLOCK,
};
