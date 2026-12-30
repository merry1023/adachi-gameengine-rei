import * as THREE from "three";
import type { SceneObject, Shape } from "../core/scene";

const GEOMETRY: Record<Shape, () => THREE.BufferGeometry> = {
  box: () => new THREE.BoxGeometry(1, 1, 1),
  sphere: () => new THREE.SphereGeometry(0.5, 32, 16),
  cylinder: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 32),
  cone: () => new THREE.ConeGeometry(0.5, 1, 32),
  pyramid: () => new THREE.ConeGeometry(0.6, 1, 3),
  plane: () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
};

export const createMesh = (type: Shape) =>
  new THREE.Mesh(GEOMETRY[type](), new THREE.MeshStandardMaterial({ side: type === "plane" ? THREE.DoubleSide : THREE.FrontSide }));

export function applyObject(mesh: THREE.Mesh, o: SceneObject) {
  mesh.name = o.id;
  mesh.position.set(...o.position);
  const [x, y, z] = o.rotation.map(THREE.MathUtils.degToRad);
  mesh.rotation.set(x, y, z);
  mesh.scale.set(...o.scale);
  (mesh.material as THREE.MeshStandardMaterial).color.set(o.color);
}
