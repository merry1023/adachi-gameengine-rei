// スクリプトから、インスペクタの内容・画像と動画・音量を変える機能
import { kindOf, parseValue } from "../core/objectkinds";
import type * as THREE from "three";
import { mediaType, type ProjectFile } from "../core/files";
import { ALIGNS, FACES, FONTS, SHAPE_FACES, isShape, type Face, type SceneObject, type TextData, TEXT_DEFAULTS } from "../core/scene";
import { createGameAudio, type AudioInfo } from "./audio";
import { applyAppearance, type createSounds } from "./shapes";
import { playVideo, videoState, videosOf } from "./surface";

const VOLUMES = ["bgm", "se", "ambient", "video", "all"] as const;
type Target = (typeof VOLUMES)[number];

/** 0〜100の指定を0〜1にする */
const ratio = (percent: unknown) => {
  const n = Number(percent);
  if (!Number.isFinite(n)) throw new Error("音量は0〜100の数値で指定してください");
  return Math.min(100, Math.max(0, n)) / 100;
};
const number = (value: unknown, min: number, max: number) => {
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error(`数値を指定してください: ${value}`);
  return Math.min(max, Math.max(min, n));
};
const bool = (value: unknown) => value === true || value === "true";
const color = (value: unknown) => {
  const s = String(value).trim();
  if (!/^#[0-9a-f]{6}$/i.test(s)) throw new Error(`色は #ff0000 の形で指定してください: ${s}`);
  return s;
};

export function createGameApi(files: ProjectFile[], info: Record<string, AudioInfo> | undefined,
  meshes: () => THREE.Mesh[], sounds: ReturnType<typeof createSounds>) {
  const audio = createGameAudio(files, info);
  let videoVolume = 1;
  const levels: Record<Target, number> = { bgm: 100, se: 100, ambient: 100, video: 100, all: 100 };
  /** オブジェクトの現在の状態 */
  const state = (obj: THREE.Object3D | null | undefined): SceneObject => {
    const o = obj?.userData.object as SceneObject | undefined;
    if (!o) throw new Error("対象のオブジェクトがありません");
    return o;
  };
  const volumeOf = (mesh: THREE.Object3D) => {
    const v = videoState(mesh);
    v.volume = videoVolume * (mesh.userData.ownVolume ?? 1);
    videosOf(mesh).forEach((el) => (el.volume = v.volume));
  };
  const refresh = (obj: THREE.Object3D) => {
    applyAppearance(obj as THREE.Mesh, state(obj), files);
    volumeOf(obj);
  };

  // 自動再生が止められた動画は、次の操作で音を戻して再生する
  const resume = () => meshes().forEach((m) => videosOf(m).forEach((el) => {
    el.muted = !!state(m).videoMuted;
    if (!videoState(m).paused && el.paused && !el.ended) playVideo(el);
  }));
  addEventListener("pointerdown", resume);
  addEventListener("keydown", resume);

  const faceName = (o: SceneObject, face: unknown): Face => {
    const wanted = String(face ?? "all");
    const key = (Object.keys(FACES) as Face[]).find((k) => k === wanted || FACES[k] === wanted);
    if (!key) throw new Error(`面の名前が違います: ${wanted}`);
    if (!isShape(o.type) || o.geometry) throw new Error("画像・動画は、形を編集していない基本図形にだけ表示できます");
    if (key !== "all" && SHAPE_FACES[o.type][key] === undefined) throw new Error(`この図形に「${FACES[key]}」の面はありません`);
    return key;
  };
  const images = new Map<string, ProjectFile>(); // 画像そのもの(data URL)を渡されたとき用
  const findMedia = (name: unknown) => {
    const wanted = String(name ?? "");
    if (!wanted) throw new Error("表示する画像がありません(曲にアルバム画像がない可能性があります)");
    if (wanted.startsWith("data:image/")) {
      let made = images.get(wanted);
      if (!made) {
        made = { id: `image:${images.size + 1}`, kind: "asset", name: "", data: wanted } as ProjectFile;
        images.set(wanted, made);
        files.push(made);
      }
      return made;
    }
    const list = files.filter((f) => ["image", "video"].includes(mediaType(f) ?? "") && f.data);
    const file = list.find((f) => f.name === wanted) ?? list.find((f) => f.name.replace(/\.\w+$/, "") === wanted);
    if (!file) throw new Error(`画像・動画ファイル「${wanted}」がありません`);
    return file;
  };
  const eachVideo = (obj: THREE.Object3D, run: (el: HTMLVideoElement) => void) => { state(obj); videosOf(obj).forEach(run); };
  const seek = (el: HTMLVideoElement, seconds: number) => {
    if (!Number.isFinite(seconds)) return;
    const end = el.duration;
    el.currentTime = Math.max(0, Number.isFinite(end) ? Math.min(end, seconds) : seconds);
  };
  const paused = (obj: THREE.Object3D, value: boolean) => {
    state(obj);
    videoState(obj).paused = value;
    videosOf(obj).forEach((el) => (value ? el.pause() : playVideo(el)));
  };

  const media = {
    /** 面に画像か動画を表示する。同じものを表示中なら何もしない(毎フレーム呼んでも途切れない) */
    show(obj: THREE.Object3D, name: unknown, face?: unknown) {
      const o = state(obj), key = faceName(o, face), id = findMedia(name).id;
      if (o.faces?.[key] === id && (key !== "all" || Object.keys(o.faces).length === 1)) return;
      o.faces = key === "all" ? { all: id } : { ...o.faces, [key]: id };
      videoState(obj).paused = false;
      refresh(obj);
    },
    hide(obj: THREE.Object3D, face?: unknown) {
      const o = state(obj), key = faceName(o, face);
      if (key === "all") o.faces = undefined;
      else {
        // 「すべての面」で表示中なら、面ごとに分けてから消す
        const shape = o.type as keyof typeof SHAPE_FACES;
        const all = o.faces?.all;
        const next: Partial<Record<Face, string>> = {};
        for (const f of Object.keys(SHAPE_FACES[shape]) as Face[]) next[f] = o.faces?.[f] ?? all;
        delete next[key];
        o.faces = next;
      }
      refresh(obj);
    },
    /** 面の画像・動画の向きを変える(時計回り。90度きざみ) */
    turn(obj: THREE.Object3D, degrees: unknown, face?: unknown) {
      const o = state(obj), key = faceName(o, face), value = Number(degrees);
      if (!Number.isFinite(value)) throw new Error(`向きは角度で指定してください: ${degrees}`);
      const snapped = (((Math.round(value / 90) % 4) + 4) % 4) * 90;
      if (o.faceTurns?.[key] === snapped && key !== "all") return;
      o.faceTurns = key === "all" ? { all: snapped } : { ...o.faceTurns, [key]: snapped };
      refresh(obj);
    },
    pause: (obj: THREE.Object3D) => paused(obj, true),
    resume: (obj: THREE.Object3D) => paused(obj, false),
    restart(obj: THREE.Object3D) { eachVideo(obj, (el) => seek(el, 0)); paused(obj, false); },
    stop(obj: THREE.Object3D) { paused(obj, true); eachVideo(obj, (el) => seek(el, 0)); },
    seek: (obj: THREE.Object3D, seconds: number) => eachVideo(obj, (el) => seek(el, Number(seconds))),
    skip: (obj: THREE.Object3D, seconds: number) => eachVideo(obj, (el) => seek(el, el.currentTime + Number(seconds))),
    time: (obj: THREE.Object3D) => videosOf(obj)[0]?.currentTime ?? 0,
    duration: (obj: THREE.Object3D) => videosOf(obj)[0]?.duration || 0,
    volume(obj: THREE.Object3D, percent: number) { state(obj); obj.userData.ownVolume = ratio(percent); volumeOf(obj); },
    mute(obj: THREE.Object3D, on: unknown) { state(obj).videoMuted = bool(on); refresh(obj); },
    loop(obj: THREE.Object3D, on: unknown) { state(obj).videoLoop = bool(on); refresh(obj); },
  };

  const choose = <T extends string>(options: Record<T, string>, value: unknown, label: string) => {
    const key = (Object.keys(options) as T[]).find((k) => k === value || options[k] === value);
    if (!key) throw new Error(`${label}の指定が違います: ${value}`);
    return key;
  };
  /** 色とテキストの項目を、obj.color などで読み書きできるようにする */
  const bind = (mesh: THREE.Mesh) => {
    const o = state(mesh);
    const prop = <T>(key: string, get: () => T, set: (v: T) => void) =>
      Object.defineProperty(mesh, key, { get, set, configurable: true });
    prop("color", () => o.text?.color ?? o.color, (v: unknown) => {
      const next = color(v);
      if (next === (o.text?.color ?? o.color) && !o.geometry?.c) return;
      if (o.text) o.text = { ...o.text, color: next };
      else {
        o.color = next;
        mesh.userData.recolored = true; // 複製にも引き継ぐ
      }
      // 結合で付いた面ごとの色は消して、全体をその色にする
      if (o.geometry?.c) o.geometry = { v: o.geometry.v, f: o.geometry.f };
      refresh(mesh);
    });
    volumeOf(mesh); // 再生中に生成したものにも、動画の音量を反映する
    const kind = kindOf(o.type);
    for (const field of kind?.fields ?? []) {
      prop(field.key, () => o.data![field.key], (v: unknown) => {
        const next = parseValue(field, v);
        if (next === undefined) throw new Error(`${field.label}の指定が違います: ${v}`);
        if (next === o.data![field.key]) return;
        o.data = { ...o.data, [field.key]: next };
        refresh(mesh);
      });
    }
    if (o.type !== "text") return;
    const text = <K extends keyof TextData>(name: string, key: K, parse: (v: unknown) => TextData[K]) =>
      prop(name, () => o.text![key] ?? (TEXT_DEFAULTS as Partial<TextData>)[key], (v: unknown) => {
        const next = parse(v);
        // 毎フレーム代入されても、変わらなければ作り直さない
        if (next === o.text![key]) return;
        o.text = { ...o.text!, [key]: next };
        refresh(mesh);
      });
    text("text", "content", String);
    text("fontSize", "size", (v) => number(v, 1, 500));
    text("background", "background", color);
    text("showBackground", "showBackground", bool);
    text("bold", "bold", bool);
    text("italic", "italic", bool);
    text("outline", "outline", (v) => number(v, 0, 50));
    text("outlineColor", "outlineColor", color);
    text("lineHeight", "lineHeight", (v) => number(v, 0.5, 5));
    text("align", "align", (v) => choose(ALIGNS, v, "文字揃え"));
    text("font", "font", (v) => choose(FONTS, v, "フォント"));
  };

  return {
    bind,
    audio: {
      ...audio,
      /** 種類ごとの音量(0〜100)。allは全部まとめて */
      /** 今の音量(0〜100) */
      getVolume: (target: Target) => levels[target] ?? 100,
      volume(target: Target, percent: number) {
        if (!VOLUMES.includes(target)) throw new Error(`音量の対象が違います: ${target}`);
        const value = ratio(percent);
        for (const t of VOLUMES) if (target === t || target === "all") levels[t] = value * 100;
        const is = (t: Target) => target === t || target === "all";
        if (is("bgm")) audio.setVolume("bgm", value);
        if (is("se")) audio.setVolume("se", value);
        if (is("ambient")) sounds.setVolume(value);
        if (is("video")) { videoVolume = value; meshes().forEach(volumeOf); }
      },
    },
    media,
  };
}
