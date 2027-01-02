// 照明テンプレートの光。エディタと再生の両方で使う
import * as THREE from "three";
import type { SceneObject } from "../core/scene";

export function applyLight(mesh: THREE.Object3D, o: SceneObject) {
  const data = o.template?.type === "light" && o.template.data.enabled ? o.template.data : undefined;
  const key = data && JSON.stringify(data);
  if (mesh.userData.lightKey === key) return;
  mesh.userData.lightKey = key;
  const old = mesh.userData.light as THREE.Group | undefined;
  if (old) {
    old.removeFromParent();
    (old.children[0] as THREE.Light).dispose();
  }
  mesh.userData.light = undefined;
  if (!data) return;
  const color = String(data.lightColor), intensity = Number(data.intensity), distance = Number(data.distance);
  const holder = new THREE.Group();
  const light = data.kind === "spot" ? new THREE.SpotLight(color, intensity, distance, THREE.MathUtils.degToRad(Number(data.angle)), 0.3)
    : data.kind === "directional" ? new THREE.DirectionalLight(color, intensity / 5)
    : new THREE.PointLight(color, intensity, distance);
  light.position.set(0, 0, 0);
  holder.add(light);
  if (light instanceof THREE.SpotLight || light instanceof THREE.DirectionalLight) {
    light.target.position.set(0, -1, 0);
    holder.add(light.target);
  }
  mesh.add(holder);
  mesh.userData.light = holder;
}
