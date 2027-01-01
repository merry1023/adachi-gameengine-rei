// 操作履歴の一覧。選んだ地点まで、まとめて戻る・進む
import type { SceneObject } from "../core/scene";
import { button, h } from "./dom";
import { activeDocument } from "./windows";

type State = [SceneObject[], unknown, unknown, unknown, unknown, SceneObject[]?];

const FIELDS: Partial<Record<keyof SceneObject, string>> = {
  name: "名前", position: "位置", rotation: "回転", scale: "大きさ", color: "色", text: "テキスト", faces: "面の画像・動画",
  geometry: "形", scripts: "スクリプト", memo: "メモ", master: "親子", group: "グループ", locked: "固定", camera: "カメラ設定",
  muted: "ミュート", falloff: "距離減衰", favorite: "お気に入り",
};
const names = (list: SceneObject[]) => (list.length > 2 ? `${list.length}個` : list.map((o) => o.name).join("、"));

/** 前の状態から何をしたか */
function describe(before: string, after: string) {
  const a = JSON.parse(before) as State, b = JSON.parse(after) as State;
  const old = new Map(a[0].map((o) => [o.id, o]));
  const added = b[0].filter((o) => !old.has(o.id));
  const removed = a[0].filter((o) => !b[0].some((x) => x.id === o.id));
  if ((b[5]?.length ?? 0) > (a[5]?.length ?? 0)) return `一時退避: ${names(removed)}`;
  if ((b[5]?.length ?? 0) < (a[5]?.length ?? 0)) return `退避から戻す: ${names(added)}`;
  if (added.length) return `追加: ${names(added)}${removed.length ? ` / 削除: ${names(removed)}` : ""}`;
  if (removed.length) return `削除: ${names(removed)}`;
  const fields = new Set<string>();
  const changed = b[0].filter((o) => {
    const prev = old.get(o.id)!;
    const keys = [...new Set([...Object.keys(o), ...Object.keys(prev)])] as (keyof SceneObject)[];
    const diff = keys.filter((k) => JSON.stringify(o[k]) !== JSON.stringify(prev[k]));
    diff.forEach((k) => fields.add(FIELDS[k] ?? k));
    return diff.length > 0;
  });
  if (changed.length) return `${[...fields].join("・")}の変更: ${names(changed)}`;
  return "スクリプト・UIの割り当ての変更";
}

/** jumpには、戻る回数を負、進む回数を正で渡す */
export function showHistory(past: string[], current: string, future: string[], jump: (steps: number) => void) {
  const states = [...past, current, ...[...future].reverse()];
  const here = past.length;
  const d = h("dialog", { className: "asset-dialog" });
  const close = () => { d.close(); d.remove(); };
  const rows = states.map((state, i) => {
    const b = button(`${i === here ? "▶ " : ""}${i ? describe(states[i - 1], state) : "いちばん古い状態"}`, () => { close(); jump(i - here); });
    b.disabled = i === here;
    if (i > here) b.className = "undone";
    return b;
  }).reverse(); // 新しいものを上に
  d.append(h("h2", {}, "操作履歴"), h("p", { className: "note" }, "選ぶと、その操作をした直後の状態になります。レベルを切り替えると消えます。"),
    h("div", { className: "search-list" }, ...rows), h("div", { className: "row" }, button("閉じる", close)));
  d.onclose = () => d.remove();
  activeDocument().body.append(d);
  d.showModal();
}
