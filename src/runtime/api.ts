// スクリプトから、インスペクタの内容・画像と動画・音量を変える機能
import type * as THREE from "three";
import { mediaType, type ProjectFile } from "../core/files";
import { ALIGNS, FACES, FONTS, SHAPE_FACES, isShape, type Face, type SceneObject, type TextData } from "../core/scene";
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
  meshes: THREE.Mesh[], sounds: ReturnType<typeof createSounds>) {
  const audio = createGameAudio(files, info);
  let videoVolume = 1;
  /** オブジェクトの現在の状態 */
  const state = (obj: THREE.Object3D | null | undefined): SceneObject => {
    const o = obj?.userData.object as SceneObject | undefined;
    if (!o) throw new Error("対象のオブジェクトがありません");
    return o;
  };
  const only = (obj: THREE.Object3D, type: SceneObject["type"], label: string) => {
    const o = state(obj);
    if (o.type !== type) throw new Error(`「${obj.name}」は${label}ではありません`);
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
  const resyncSounds = () => sounds.sync(meshes.map(state), files);

  // 自動再生が止められた動画は、次の操作で音を戻して再生する
  const resume = () => meshes.forEach((m) => videosOf(m).forEach((el) => {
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
  const findMedia = (name: unknown) => {
    const wanted = String(name);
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

  return {
    audio: {
      ...audio,
      /** 種類ごとの音量(0〜100)。allは全部まとめて */
      volume(target: Target, percent: number) {
        if (!VOLUMES.includes(target)) throw new Error(`音量の対象が違います: ${target}`);
        const value = ratio(percent);
        const is = (t: Target) => target === t || target === "all";
        if (is("bgm")) audio.setVolume("bgm", value);
        if (is("se")) audio.setVolume("se", value);
        if (is("ambient")) sounds.setVolume(value);
        if (is("video")) { videoVolume = value; meshes.forEach(volumeOf); }
      },
    },
    media,
    setColor(obj: THREE.Object3D, value: unknown) {
      const o = state(obj), next = color(value);
      if (o.type === "text") o.text = { ...o.text!, color: next };
      else o.color = next;
      // 結合で付いた面ごとの色は消して、全体をその色にする
      if (o.geometry?.c) o.geometry = { v: o.geometry.v, f: o.geometry.f };
      refresh(obj);
    },
    getColor(obj: THREE.Object3D) { const o = state(obj); return o.text?.color ?? o.color; },
    setText(obj: THREE.Object3D, change: Partial<TextData>) {
      const o = only(obj, "text", "テキスト");
      const next = { ...o.text! };
      if (change.content !== undefined) next.content = String(change.content);
      if (change.size !== undefined) next.size = number(change.size, 1, 500);
      if (change.color !== undefined) next.color = color(change.color);
      if (change.background !== undefined) next.background = color(change.background);
      if (change.showBackground !== undefined) next.showBackground = bool(change.showBackground);
      if (change.bold !== undefined) next.bold = bool(change.bold);
      if (change.align !== undefined && Object.hasOwn(ALIGNS, change.align)) next.align = change.align;
      if (change.font !== undefined && Object.hasOwn(FONTS, change.font)) next.font = change.font;
      // 毎フレーム呼ばれても、変わらなければ作り直さない
      if (JSON.stringify(next) === JSON.stringify(o.text)) return;
      o.text = next;
      refresh(obj);
    },
    getText: (obj: THREE.Object3D): TextData => ({ ...only(obj, "text", "テキスト").text! }),
    setSound(obj: THREE.Object3D, change: { muted?: unknown; falloff?: unknown }) {
      const o = only(obj, "sound", "音");
      if (change.muted !== undefined) o.muted = bool(change.muted);
      if (change.falloff !== undefined) o.falloff = bool(change.falloff);
      resyncSounds();
    },
    getSound(obj: THREE.Object3D) { const o = only(obj, "sound", "音"); return { muted: !!o.muted, falloff: !!o.falloff }; },
    setCamera(obj: THREE.Object3D, change: { ortho?: unknown; fov?: unknown; size?: unknown }) {
      const o = only(obj, "camera", "カメラ");
      const next = { ...o.camera! };
      if (change.ortho !== undefined) next.ortho = bool(change.ortho);
      if (change.fov !== undefined) next.fov = number(change.fov, 1, 179);
      if (change.size !== undefined) next.size = number(change.size, 0.1, 1000);
      o.camera = next;
    },
    getCamera: (obj: THREE.Object3D) => ({ ...only(obj, "camera", "カメラ").camera! }),
  };
}
