export const SHAPES = {
  box: "立方体", sphere: "球", cylinder: "円柱", cone: "円錐", pyramid: "三角錐", plane: "平面",
} as const;
export type Shape = keyof typeof SHAPES;
export type Vec3 = [number, number, number];

export interface SceneObject {
  id: string;
  name: string;
  type: Shape;
  position: Vec3;
  rotation: Vec3; // 度
  scale: Vec3;
  color: string;
  scripts?: string[];
}

export function createObject(type: Shape): SceneObject {
  return {
    id: crypto.randomUUID(), name: SHAPES[type], type,
    position: [0, type === "plane" ? 0 : 0.5, 0], rotation: [0, 0, 0], scale: [1, 1, 1], color: "#4a90d9",
  };
}

const isVec3 = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

export function isSceneObject(o: any): o is SceneObject {
  return typeof o?.id === "string" && typeof o.name === "string" && Object.hasOwn(SHAPES, o.type) &&
    typeof o.color === "string" && isVec3(o.position) && isVec3(o.rotation) && isVec3(o.scale);
}
