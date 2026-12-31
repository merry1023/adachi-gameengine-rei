// 親子関係(master=ご主人さま / maid=メイド)。子の位置・回転・拡大率は、masterを基準にした値
import * as THREE from "three";
import type { SceneObject, Vec3 } from "./scene";

/** maidを持てる種類。音は常にカメラを向くので、子まで回ってしまうため持てない */
export const canBeMaster = (o: SceneObject) => o.type !== "sound";

/** idを先祖にたどったもの(近い順)。壊れたデータで輪になっていても止まる */
export function ancestors(objects: SceneObject[], id: string) {
  const byId = new Map(objects.map((o) => [o.id, o]));
  const seen = new Set([id]), list: SceneObject[] = [];
  for (let next = byId.get(id)?.master; next && !seen.has(next) && byId.has(next); next = byId.get(next)!.master) {
    seen.add(next);
    list.push(byId.get(next)!);
  }
  return list;
}

/** いないmasterや、輪になる指定を外す */
export function cleanMasters(objects: SceneObject[]) {
  const result = objects.map((o) => ({ ...o }));
  for (const o of result) {
    if (!o.master) continue;
    const chain = ancestors(result, o.id);
    const master = chain.find((x) => x.id === o.master);
    if (!master || !canBeMaster(master) || chain.at(-1)!.master === o.id) delete o.master;
  }
  return result;
}

/** 自分と子孫のID */
export const withMaids = (objects: SceneObject[], ids: string[]) =>
  objects.filter((o) => ids.includes(o.id) || ancestors(objects, o.id).some((a) => ids.includes(a.id))).map((o) => o.id);

const DIGITS = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
/** 0から順に 長女・次女・三女… */
export function daughter(index: number) {
  if (index < 2) return ["長女", "次女"][index];
  const n = index + 1;
  return `${n < 10 ? DIGITS[n] : `${n < 20 ? "" : DIGITS[Math.floor(n / 10)] ?? Math.floor(n / 10)}十${DIGITS[n % 10]}`}女`;
}

const local = (o: SceneObject) => new THREE.Matrix4().compose(new THREE.Vector3(...o.position),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.rotation.map(THREE.MathUtils.degToRad) as Vec3))), new THREE.Vector3(...o.scale));
const world = (objects: SceneObject[], o: SceneObject) =>
  ancestors(objects, o.id).reduce((m, a) => m.premultiply(local(a)), local(o));

/**
 * 見た目を保ったままmasterを付け替える(undefinedなら解雇)。
 * distortedは、斜めの歪みがあって完全には保てなかった場合にtrue
 */
export function setMaster(objects: SceneObject[], id: string, master?: string) {
  const o = objects.find((x) => x.id === id)!;
  const target = objects.find((x) => x.id === master);
  const matrix = world(objects, o);
  if (target) matrix.premultiply(world(objects, target).invert());
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  matrix.decompose(p, q, s);
  const distorted = new THREE.Matrix4().compose(p, q, s).elements.some((v, i) => Math.abs(v - matrix.elements[i]) > 1e-4);
  const e = new THREE.Euler().setFromQuaternion(q);
  const round = (v: number) => +v.toFixed(4);
  const moved: SceneObject = {
    ...o, master: target?.id, position: p.toArray().map(round) as Vec3, scale: s.toArray().map(round) as Vec3,
    rotation: [e.x, e.y, e.z].map((r) => round(THREE.MathUtils.radToDeg(r))) as Vec3,
  };
  // 配列の後ろへ移す(兄弟の中で末っ子になる)
  return { objects: [...objects.filter((x) => x.id !== id), moved], distorted };
}
