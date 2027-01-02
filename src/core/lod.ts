/** LOD(遠くのモデルを軽くする)の設定と、作ったデータの形 */
export interface LodSettings {
  ratios: [number, number]; // 残すポリゴンの割合(%)。中距離・遠距離
  distances: [number, number]; // 切り替える距離(㍍)
}
// 段階数・割合・距離は仮の値(設計メモでは未確定)
export const DEFAULT_LOD: LodSettings = { ratios: [50, 20], distances: [15, 40] };

export interface LodLevel { index: Uint32Array; groups: [number, number, number][] }
/** モデル内のメッシュ1つ分。軽くしないメッシュはnull */
export type MeshLod = { vertices: number; levels: LodLevel[] } | null;

const within = (v: unknown, min: number, max: number, old: number) =>
  (Number.isFinite(v) ? Math.min(max, Math.max(min, v as number)) : old);

/** 保存された値がおかしくても使えるようにする */
export function lodSettings(s?: Partial<LodSettings>): LodSettings {
  const d = DEFAULT_LOD;
  const near = within(s?.ratios?.[0], 1, 100, d.ratios[0]);
  const from = within(s?.distances?.[0], 0, 100000, d.distances[0]);
  return {
    ratios: [near, Math.min(near, within(s?.ratios?.[1], 1, 100, d.ratios[1]))],
    distances: [from, Math.max(from, within(s?.distances?.[1], 0, 100000, d.distances[1]))],
  };
}

/** ゲーム中に game.lod で変える値。ポリゴンの割合は再生前に作るので、ここでは変えられない */
export function createLodControl(settings: LodSettings) {
  let enabled = true;
  let [near, far] = settings.distances;
  const distance = (v: unknown) => {
    const n = Number(v);
    if (!Number.isFinite(n)) throw new Error(`距離は数値で指定してください: ${v}`);
    return Math.max(0, n);
  };
  return {
    get enabled() { return enabled; },
    set enabled(v: boolean) { enabled = v === true || String(v) === "true"; },
    // 中距離が遠距離を超えないように、もう片方を合わせる
    get near() { return near; },
    set near(v: number) { near = distance(v); far = Math.max(far, near); },
    get far() { return far; },
    set far(v: number) { far = distance(v); near = Math.min(near, far); },
  };
}
export type LodControl = ReturnType<typeof createLodControl>;
