// インスタンシング(まとめて描画)と画質の自動調整の設定。数値はどれも仮の値(設計メモでは未確定)
export interface InstancingSettings { enabled: boolean; min: number } // 同じ見た目がmin個以上ならまとめる
export interface QualitySettings {
  auto: boolean;
  low: number; // 平均FPSがこれを下回り続けたら画質を下げる
  high: number; // これを上回り続けたら戻す
  level: number; // 自動がOFFのときの段階。自動のときは、これより下げない下限
}

/** 画質の段階。scaleは描画の解像度、lodはLODを切り替える距離の倍率 */
export const QUALITY_LEVELS = [
  { name: "最高", scale: 1, lod: 1 }, { name: "高", scale: 0.85, lod: 0.75 },
  { name: "中", scale: 0.7, lod: 0.5 }, { name: "低", scale: 0.55, lod: 0.35 },
];
const LOWEST = QUALITY_LEVELS.length - 1;

const number = (v: unknown, min: number, max: number, old: number) =>
  (v !== "" && v != null && Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : old);

export const instancingSettings = (s?: Partial<InstancingSettings>): InstancingSettings =>
  ({ enabled: s?.enabled !== false, min: Math.round(number(s?.min, 2, 100000, 10)) });

export function qualitySettings(s?: Partial<QualitySettings>): QualitySettings {
  const low = number(s?.low, 1, 240, 40);
  const auto = s?.auto !== false;
  // 自動のときの下限の初期値は一番下、手動のときの初期値は最高
  return { auto, low, high: Math.max(low, number(s?.high, 1, 240, 55)), level: Math.round(number(s?.level, 0, LOWEST, auto ? LOWEST : 0)) };
}

const on = (v: unknown) => v === true || String(v) === "true";
const need = (v: unknown, label: string) => {
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`${label}は数値で指定してください: ${v}`);
  return n;
};

/** ゲーム中に game.instancing で変える値 */
export function createInstancingControl(settings: InstancingSettings) {
  let { enabled, min } = settings;
  return {
    get enabled() { return enabled; },
    set enabled(v: boolean) { enabled = on(v); },
    get min() { return min; },
    set min(v: number) { min = instancingSettings({ min: need(v, "個数") }).min; },
  };
}
export type InstancingControl = ReturnType<typeof createInstancingControl>;

/** ゲーム中に game.quality で読み書きする値。FPSを見て段階を上げ下げする */
export function createQualityControl(settings: QualitySettings) {
  let { auto } = settings;
  const floor = settings.auto ? settings.level : LOWEST; // 自動で下げる下限
  let level = settings.auto ? 0 : settings.level;
  let start: number | undefined, last = 0, frames = 0, bad = 0, good = 0, raised = -Infinity, patience = 5;
  const restart = () => { start = undefined; bad = good = 0; };
  return {
    get auto() { return auto; },
    set auto(v: boolean) { if (auto !== on(v)) { auto = on(v); restart(); } },
    /** 0(最高)〜3(低)。指定すると自動調整はOFFになる */
    get level() { return level; },
    set level(v: number) { level = Math.round(Math.min(LOWEST, Math.max(0, need(v, "画質の段階")))); auto = false; restart(); },
    get current() { return QUALITY_LEVELS[level]; },
    /** 毎フレーム呼ぶ。2秒ごとの平均FPSで判定する */
    frame(time: number) {
      if (!auto) return;
      // 別のタブに移っていた間などは数えない
      if (start === undefined || time - last > 500) { start = last = time; frames = 0; return; }
      last = time;
      frames++;
      if (time - start < 2000) return;
      const fps = (frames * 1000) / (time - start);
      start = time;
      frames = 0;
      bad = fps < settings.low ? bad + 1 : 0;
      good = fps >= settings.high ? good + 1 : 0;
      if (bad >= 2 && level < floor) {
        level++;
        bad = 0;
        // 戻した直後にまた下げる場合は、次に戻すまで長く様子を見る(行ったり来たりしない)
        if (time - raised < 20000) patience = Math.min(60, patience * 2);
      } else if (good >= patience && level > 0) {
        level--;
        good = 0;
        raised = time;
      }
    },
  };
}
export type QualityControl = ReturnType<typeof createQualityControl>;
