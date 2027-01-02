// 文字の画像化と、面に貼る画像・動画の管理
import * as THREE from "three";
import { EXTRA_FONTS } from "../core/fonts";
import { mediaType, type ProjectFile } from "../core/files";
import { FACES, SHAPE_FACES, isShape, type Face, type SceneObject, type TextData, TEXT_DEFAULTS } from "../core/scene";

const FONT_FAMILY: Record<TextData["font"], string> = {
  gothic: 'system-ui, "Noto Sans JP", sans-serif',
  mincho: '"Noto Serif JP", "Yu Mincho", "Hiragino Mincho ProN", serif',
  mono: 'ui-monospace, "Noto Sans Mono", monospace',
  ...Object.fromEntries(EXTRA_FONTS.map((f) => [f.id, `"${f.family}", sans-serif`])),
};

/** 文字を描いた画像と、板の大きさ(文字の大きさ100で高さ約1) */
export function textSurface(t: TextData) {
  const canvas = document.createElement("canvas");
  const c = canvas.getContext("2d")!;
  const size = Math.min(500, Math.max(1, t.size));
  const extra = { ...TEXT_DEFAULTS, ...t };
  const outline = Math.min(50, Math.max(0, Number(extra.outline) || 0));
  const font = `${extra.italic ? "italic " : ""}${t.bold ? "bold " : ""}${size}px ${FONT_FAMILY[t.font]}`;
  const lines = t.content.split("\n");
  c.font = font;
  const pad = size * 0.3 + outline, line = size * Math.min(5, Math.max(0.5, Number(extra.lineHeight) || TEXT_DEFAULTS.lineHeight));
  const width = Math.max(size, ...lines.map((l) => c.measureText(l).width)) + pad * 2;
  const height = line * lines.length + pad * 2;
  // くっきりさせるため2倍で描く。長い文章は画像が大きくなりすぎないようにする
  const ratio = Math.min(2, 4096 / Math.max(width, height));
  canvas.width = Math.ceil(width * ratio);
  canvas.height = Math.ceil(height * ratio);
  c.scale(ratio, ratio);
  if (t.showBackground) {
    c.fillStyle = t.background;
    c.fillRect(0, 0, width, height);
  }
  c.font = font;
  c.fillStyle = t.color;
  c.textBaseline = "middle";
  c.textAlign = t.align;
  const x = t.align === "left" ? pad : t.align === "right" ? width - pad : width / 2;
  c.lineJoin = "round";
  c.lineWidth = outline * 2; // 内側半分は文字で隠れる
  c.strokeStyle = extra.outlineColor;
  lines.forEach((l, i) => {
    if (outline) c.strokeText(l, x, pad + line * (i + 0.5));
    c.fillText(l, x, pad + line * (i + 0.5));
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { texture, width: width / 100, height: height / 100 };
}

interface Media { data: string; texture: THREE.Texture; video?: HTMLVideoElement }
/** 動画ごとの状態。mutedは設定上の消音(自動再生のための一時的な消音とは別) */
export interface VideoState { muted: boolean; paused: boolean; volume: number }

const mediaOf = (mesh: THREE.Object3D): Map<string, Media> => (mesh.userData.media ??= new Map());
export const videosOf = (mesh: THREE.Object3D) => [...mediaOf(mesh).values()].flatMap((m) => (m.video ? [m.video] : []));
export const videoState = (mesh: THREE.Object3D): VideoState => (mesh.userData.video ??= { muted: false, paused: false, volume: 1 });

/** 再生する。音ありの自動再生が止められた場合は、いったん消音で流す */
export function playVideo(video: HTMLVideoElement) {
  video.play().catch(() => {
    video.muted = true;
    video.play().catch(() => {});
  });
}

const release = (m: Media) => {
  m.texture.dispose();
  if (!m.video) return;
  m.video.pause();
  m.video.removeAttribute("src");
  m.video.load();
};
export function releaseMedia(mesh: THREE.Object3D) {
  mediaOf(mesh).forEach(release);
  mediaOf(mesh).clear();
}

const create = (data: string, isVideo: boolean, muted: boolean): Media => {
  if (!isVideo) {
    const texture = new THREE.TextureLoader().load(data);
    texture.colorSpace = THREE.SRGBColorSpace;
    return { data, texture };
  }
  const video = Object.assign(document.createElement("video"), { src: data, muted, playsInline: true, loop: true });
  const texture = new THREE.VideoTexture(video);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { data, texture, video };
};

/** 面の番号ごとの素材ID。貼るものがなければ undefined。形を編集した図形には貼れない */
export function faceAssets(o: SceneObject, files: ProjectFile[]) {
  if (!isShape(o.type) || o.geometry || !o.faces) return;
  const usable = (id?: string) => {
    const f = id ? files.find((x) => x.id === id) : undefined;
    const type = f && mediaType(f);
    return f?.data && (type === "image" || type === "video") ? id : undefined;
  };
  const slots = Object.entries(SHAPE_FACES[o.type]) as [Face, number][];
  const all = usable(o.faces.all);
  if (!slots.length) return all ? { grouped: false, ids: [all] } : undefined;
  const ids: (string | undefined)[] = Array.from({ length: Math.max(...slots.map(([, i]) => i)) + 1 }, () => all);
  for (const [face, index] of slots) if (face in FACES) ids[index] = usable(o.faces[face]) ?? all;
  return ids.some(Boolean) ? { grouped: true, ids } : undefined;
}

/** 貼る素材を用意して、使わなくなったものは止める */
export function syncMedia(mesh: THREE.Object3D, o: SceneObject, files: ProjectFile[], ids: (string | undefined)[], editor: boolean) {
  const cache = mediaOf(mesh);
  const state = videoState(mesh);
  const wanted = new Set(ids.filter((id): id is string => !!id));
  for (const [id, m] of cache) {
    if (!wanted.has(id) || files.find((f) => f.id === id)?.data !== m.data) { release(m); cache.delete(id); }
  }
  for (const id of wanted) {
    if (cache.has(id)) continue;
    const file = files.find((f) => f.id === id)!;
    const media = create(file.data!, mediaType(file) === "video", editor || !!o.videoMuted);
    media.texture.userData.shared = true; // 材質を捨てるときに一緒に捨てない
    cache.set(id, media);
    if (media.video) {
      media.video.volume = state.volume;
      if (!state.paused) playVideo(media.video);
    }
  }
  for (const video of videosOf(mesh)) {
    video.loop = o.videoLoop !== false;
    // エディタではいつも消音する。設定が変わったときだけ書き換える(自動再生のための消音を戻さないように)
    const muted = String(editor || !!o.videoMuted);
    if (video.dataset.muted !== muted) video.muted = (video.dataset.muted = muted) === "true";
  }
  return (id?: string) => (id ? cache.get(id)?.texture ?? null : null);
}

/** 面ごとの向きをUVに反映する。元のUVを残して毎回そこから計算する */
export function turnFaces(geometry: THREE.BufferGeometry, o: SceneObject) {
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute | undefined;
  if (!uv || !isShape(o.type) || o.geometry) return;
  if (!o.faceTurns && !geometry.userData.uv) return;
  const original = (geometry.userData.uv ??= uv.array.slice()) as Float32Array;
  uv.array.set(original);
  const turn = (i: number, degrees: number) => {
    let u = original[i * 2], v = original[i * 2 + 1];
    for (let n = ((Math.round(degrees / 90) % 4) + 4) % 4; n > 0; n--) [u, v] = [1 - v, u];
    uv.setXY(i, u, v);
  };
  const slots = Object.entries(SHAPE_FACES[o.type]) as [Face, number][];
  if (!slots.length) for (let i = 0; i < uv.count; i++) turn(i, o.faceTurns?.all ?? 0);
  else for (const group of geometry.groups) {
    const face = slots.find(([, index]) => index === group.materialIndex)?.[0];
    const degrees = (face && o.faceTurns?.[face]) ?? o.faceTurns?.all ?? 0;
    const end = Math.min(group.start + group.count, geometry.index?.count ?? uv.count);
    for (let k = group.start; k < end; k++) turn(geometry.index ? geometry.index.getX(k) : k, degrees);
  }
  uv.needsUpdate = true;
}
