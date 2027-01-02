// オブジェクトの設定のコピーと貼り付け。名前・位置・文字の内容はそのまま
import { isShape, type SceneObject } from "../core/scene";

export function applySettings(target: SceneObject, source: SceneObject): SceneObject {
  const o = structuredClone(target), s = structuredClone(source);
  o.scripts = s.scripts;
  if (o.type !== "sound") o.rotation = s.rotation;
  // 画像の拡大率は縦横比なので、画像どうしのときだけ写す
  if (o.type !== "sound" && o.type !== "camera" && (o.type === "image") === (s.type === "image")) o.scale = s.scale;
  const painted = (x: SceneObject) => x.type !== "sound" && x.type !== "camera" && x.type !== "text";
  if (painted(o) && painted(s)) {
    o.color = s.color;
    if (o.geometry?.c) o.geometry = { v: o.geometry.v, f: o.geometry.f };
  }
  if (isShape(o.type) && isShape(s.type)) Object.assign(o, { faces: s.faces, videoMuted: s.videoMuted, videoLoop: s.videoLoop });
  if (o.text && s.text) o.text = { ...s.text, content: o.text.content };
  if (o.camera && s.camera) o.camera = { ...s.camera, no: o.camera.no };
  if (o.type === "sound" && s.type === "sound") Object.assign(o, { muted: s.muted, falloff: s.falloff });
  if (o.type === s.type && s.data) o.data = s.data;
  o.template = s.template;
  return o;
}
