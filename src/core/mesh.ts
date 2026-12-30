// 基本図形のポリゴン表現と、押し出し
import type { MeshData, Shape, Vec3 } from "./scene";

const SEGMENTS = 32;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const ring = (n: number, radius: number, y: number): Vec3[] =>
  range(n).map((i) => [radius * Math.sin((i / n) * Math.PI * 2), y, radius * Math.cos((i / n) * Math.PI * 2)]);
/** 下の輪(lower)と上の輪(upper)をつなぐ側面 */
const band = (lower: number, upper: number, n: number) =>
  range(n).map((i) => [lower + i, lower + ((i + 1) % n), upper + ((i + 1) % n), upper + i]);
const cone = (n: number, radius: number): MeshData => ({
  v: [...ring(n, radius, -0.5), [0, 0.5, 0]],
  f: [...range(n).map((i) => [i, (i + 1) % n, n]), range(n).reverse()],
});

export function primitive(type: Shape): MeshData {
  if (type === "box") return {
    v: range(8).map((i) => [(i & 1) - 0.5, ((i >> 1) & 1) - 0.5, ((i >> 2) & 1) - 0.5]),
    f: [[1, 3, 7, 5], [0, 4, 6, 2], [2, 6, 7, 3], [0, 1, 5, 4], [4, 5, 7, 6], [0, 2, 3, 1]],
  };
  if (type === "plane") return { v: [[-0.5, 0, -0.5], [-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5]], f: [[0, 1, 2, 3]] };
  if (type === "cylinder") return {
    v: [...ring(SEGMENTS, 0.5, -0.5), ...ring(SEGMENTS, 0.5, 0.5)],
    f: [...band(0, SEGMENTS, SEGMENTS), range(SEGMENTS).map((i) => SEGMENTS + i), range(SEGMENTS).reverse()],
  };
  if (type === "cone") return cone(SEGMENTS, 0.5);
  if (type === "pyramid") return cone(3, 0.6);
  // 球: 輪を15段重ねて、上下を1点で閉じる
  const rings = 15, n = SEGMENTS;
  const v = range(rings).flatMap((j) => {
    const a = ((j + 1) / (rings + 1)) * Math.PI;
    return ring(n, 0.5 * Math.sin(a), 0.5 * Math.cos(a));
  });
  const top = v.push([0, 0.5, 0]) - 1, bottom = v.push([0, -0.5, 0]) - 1;
  const last = (rings - 1) * n;
  return {
    v,
    f: [...range(rings - 1).flatMap((j) => band((j + 1) * n, j * n, n)),
      ...range(n).map((i) => [i, (i + 1) % n, top]), ...range(n).map((i) => [bottom, last + ((i + 1) % n), last + i])],
  };
}

export const edgeKey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);

export function edgesOf(g: MeshData): [number, number][] {
  const edges = new Map<string, [number, number]>();
  for (const f of g.f) f.forEach((a, i) => { const b = f[(i + 1) % f.length]; edges.set(edgeKey(a, b), [a, b]); });
  return [...edges.values()];
}

/** どの面にも使われない頂点を取り除く。mapは古い番号から新しい番号 */
function compact(g: MeshData) {
  const map = new Map<number, number>();
  const v: Vec3[] = [];
  const f = g.f.map((face) => face.map((i) => {
    if (!map.has(i)) map.set(i, v.push(g.v[i]) - 1);
    return map.get(i)!;
  }));
  return { geometry: { ...g, v, f } as MeshData, map };
}

/**
 * 選択中の面(なければ辺)を押し出す。押し出した直後は元と同じ位置にある。
 * facesは面を押し出したときの対象(向きの計算用)。押し出せるものがなければundefined
 */
export function extrude(g: MeshData, selected: Set<number>) {
  const faces = g.f.flatMap((f, i) => (f.every((v) => selected.has(v)) ? [i] : []));
  const v = g.v.map((p) => [...p] as Vec3);
  const f = g.f.map((face) => [...face]);
  const c = g.c && [...g.c];
  const copies = new Map<number, number>();
  const copy = (i: number) => {
    if (!copies.has(i)) copies.set(i, v.push([...v[i]] as Vec3) - 1);
    return copies.get(i)!;
  };
  const addFace = (face: number[], from: number) => { f.push(face); c?.push(c[from]); };

  if (faces.length) {
    const directed = new Set(faces.flatMap((i) => g.f[i].map((a, k) => `${a}>${g.f[i][(k + 1) % g.f[i].length]}`)));
    for (const i of faces) g.f[i].forEach((a, k) => {
      const b = g.f[i][(k + 1) % g.f[i].length];
      if (!directed.has(`${b}>${a}`)) addFace([a, b, copy(b), copy(a)], i); // 選択範囲の外周だけ側面を張る
    });
    for (const i of faces) f[i] = g.f[i].map(copy);
  } else {
    g.f.forEach((face, i) => face.forEach((a, k) => {
      const b = face[(k + 1) % face.length];
      if (selected.has(a) && selected.has(b) && !copies.has(-1 - i)) addFace([b, a, copy(a), copy(b)], i);
    }));
    if (!copies.size) return;
  }
  const result = compact({ v, f, c });
  return { geometry: result.geometry, selected: new Set([...copies.values()].map((i) => result.map.get(i)!)), faces };
}
