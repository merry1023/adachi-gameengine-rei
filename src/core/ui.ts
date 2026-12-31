// UIファイル(.ui)の形式と、配置・重なりの計算
import type { ProjectFile } from "./files";

export const NODE_TYPES = { text: "文字", image: "画像", button: "ボタン", gauge: "ゲージ", rect: "正方形", circle: "円", input: "入力欄" } as const;
export type NodeType = keyof typeof NODE_TYPES;
export const ACTIONS = { "": "なし(スクリプトで使う)", change: "UIを切り替える", show: "UIを重ねて表示", close: "UIを閉じる", back: "前のUIに戻る", restart: "最初からやり直す" } as const;

export interface UiNode {
  id: string; name: string; type: NodeType; parent?: string;
  ax: number; ay: number; // 基準点(0, 0.5, 1)
  x: number; y: number;   // 基準点から部品の中心まで
  w: number; h: number; rot: number;
  fill: string; color: string; stroke: string; strokeWidth: number; radius: number; opacity: number;
  text: string; size: number; bold: boolean; align: "left" | "center" | "right";
  asset?: string;
  placeholder: string; multiline: boolean; maxLength: number; // 入力欄(maxLength 0は無制限)
  variable: string; value: number; max: number;
  action: keyof typeof ACTIONS; target: string;
}
export interface Layer { id: string; name: string; pause: boolean; hidden: boolean; nodes: UiNode[] } // nodesは後ろほど手前
export interface UiDoc { order: number; startHidden: boolean; fit: boolean; layers: Layer[] } // layersは後ろほど手前。fitは画面の比率に合わせて広げる

/** {変数名}を値に置き換えた文字 */
export const fill = (text: string, vars: Record<string, unknown>) =>
  text.replace(/\{([^{}]+)\}/g, (all, key) => (Object.hasOwn(vars, key) ? String(vars[key]) : all));
/** 入力欄に表示している文字。変数名があれば変数の値 */
export const inputText = (n: UiNode, vars: Record<string, unknown>) => (n.variable && Object.hasOwn(vars, n.variable) ? String(vars[n.variable]) : n.text);

export interface Size { width: number; height: number }
export const uiName = (f: ProjectFile) => f.name.replace(/\.ui$/i, "");
export const newLayer = (name: string): Layer => ({ id: crypto.randomUUID(), name, pause: false, hidden: false, nodes: [] });
export const emptyUi = (): UiDoc => ({ order: 0, startHidden: false, fit: false, layers: [newLayer("レイヤー1")] });

export function newNode(type: NodeType, name: string): UiNode {
  const [w, h] = { text: [320, 64], image: [200, 200], button: [240, 72], gauge: [320, 32], rect: [200, 200], circle: [200, 200], input: [320, 56] }[type];
  const input = type === "input";
  return {
    id: crypto.randomUUID(), name, type, ax: 0.5, ay: 0.5, x: 0, y: 0, w, h, rot: 0,
    placeholder: input ? "文字を入力" : "", multiline: false, maxLength: 0,
    fill: input ? "#ffffff" : type === "button" ? "#2563eb" : type === "gauge" ? "#22c55e" : type === "rect" || type === "circle" ? "#1e293b" : "",
    color: input ? "#111827" : "#ffffff", stroke: input ? "#2563eb" : "#000000", strokeWidth: input ? 2 : 0, radius: type === "button" ? 12 : input ? 8 : 0, opacity: 1,
    text: type === "text" ? "テキスト" : type === "button" ? "ボタン" : "", size: type === "text" ? 40 : 28, bold: !input, align: input ? "left" : "center",
    variable: "", value: 50, max: 100, action: "", target: "",
  };
}

export function parseUi(code = ""): UiDoc {
  if (!code) return emptyUi();
  const d = JSON.parse(code);
  if (!Array.isArray(d?.layers)) throw new Error("UIファイルの形式が違います");
  const layers = d.layers.map((l: any) => ({
    ...newLayer(String(l.name ?? "レイヤー")), ...l,
    nodes: (Array.isArray(l.nodes) ? l.nodes : []).filter((n: any) => Object.hasOwn(NODE_TYPES, n?.type))
      .map((n: any) => ({ ...newNode(n.type, String(n.name ?? "部品")), ...n })),
  }));
  return { order: Number(d.order) || 0, startHidden: d.startHidden === true, fit: d.fit === true, layers: layers.length ? layers : [newLayer("レイヤー1")] };
}

export function containerOf(layer: Layer, n: UiNode, screen: Size): Size {
  const p = layer.nodes.find((x) => x.id === n.parent);
  return p ? { width: p.w, height: p.h } : screen;
}
export const centerOf = (n: UiNode, c: Size) => ({ x: n.ax * c.width + n.x, y: n.ay * c.height + n.y });

/**
 * 設計より広い(高い)画面に合わせた部品の位置と大きさ。
 * 端いっぱいの部品は伸ばし、基準点が中央のままでも端の1/3にある部品は端に寄せる
 */
export function fitRect(n: UiNode, design: Size, actual: Size) {
  const axis = (anchor: number, offset: number, size: number, from: number, to: number) => {
    const center = anchor * from + offset, extra = to - from;
    if (size >= from * 0.9) return { start: center - size / 2, size: size + extra };
    const a = anchor !== 0.5 ? anchor : center < from / 3 ? 0 : center > (from * 2) / 3 ? 1 : 0.5;
    return { start: center - size / 2 + a * extra, size };
  };
  const h = axis(n.ax, n.x, n.w, design.width, actual.width), v = axis(n.ay, n.y, n.h, design.height, actual.height);
  return { left: h.start, top: v.start, width: h.size, height: v.size };
}

export function cornersOf(n: UiNode, c: Size) {
  const center = centerOf(n, c), a = (n.rot * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
    const x = (sx * n.w) / 2, y = (sy * n.h) / 2;
    return { x: center.x + x * cos - y * sin, y: center.y + x * sin + y * cos };
  });
}

/** 回転した四角形どうしの重なり(接するだけなら重なりではない) */
export function overlaps(a: UiNode, b: UiNode, c: Size) {
  const pa = cornersOf(a, c), pb = cornersOf(b, c);
  return [pa, pb].every((poly) => [0, 1].every((i) => {
    const axis = { x: -(poly[i + 1].y - poly[i].y), y: poly[i + 1].x - poly[i].x };
    const length = Math.hypot(axis.x, axis.y) || 1;
    const range = (points: { x: number; y: number }[]) => {
      const d = points.map((p) => (p.x * axis.x + p.y * axis.y) / length);
      return [Math.min(...d), Math.max(...d)];
    };
    const [a0, a1] = range(pa), [b0, b1] = range(pb);
    return Math.min(a1, b1) - Math.max(a0, b0) > 0.5;
  }));
}

/** 同じレイヤーの兄弟と重なっている組 */
export function collisions(layer: Layer, screen: Size) {
  const found = new Set<string>();
  layer.nodes.forEach((a, i) => layer.nodes.slice(i + 1).forEach((b) => {
    if (a.parent === b.parent && overlaps(a, b, containerOf(layer, a, screen))) found.add(`${a.id} ${b.id}`);
  }));
  return found;
}
/** 変更で新しい重なりが増えなければtrue(解像度の変更などで元から重なっている部品は動かせる) */
export function allowed(before: Layer, after: Layer, screen: Size) {
  const old = collisions(before, screen);
  return [...collisions(after, screen)].every((pair) => old.has(pair));
}

export function descendants(layer: Layer, ids: Set<string>) {
  for (let size = -1; size !== ids.size; ) {
    size = ids.size;
    for (const n of layer.nodes) if (n.parent && ids.has(n.parent)) ids.add(n.id);
  }
  return ids;
}
