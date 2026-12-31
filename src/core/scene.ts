export const SHAPES = {
  box: "立方体", sphere: "球", cylinder: "円柱", cone: "円錐", pyramid: "三角錐", plane: "平面",
} as const;
export type Shape = keyof typeof SHAPES;
export type Vec3 = [number, number, number];
export type ObjectType = Shape | "mesh" | "image" | "sound" | "model" | "camera"; // mesh=結合したオブジェクト

/** noは番号、fovは縦の視野角(度)、orthoは平行投影、sizeは平行投影で映る縦の長さ */
export interface CameraData { no: number; fov: number; ortho: boolean; size: number }

/** ポリゴン編集・結合で作る形状。fは頂点番号の並び(外から見て反時計回り)、cは面ごとの色 */
export interface MeshData { v: Vec3[]; f: number[][]; c?: string[] }

export interface SceneObject {
  id: string;
  name: string;
  type: ObjectType;
  position: Vec3;
  rotation: Vec3; // 度
  scale: Vec3;
  color: string;
  scripts?: string[];
  geometry?: MeshData;
  asset?: string; // 画像・音声の素材ID
  muted?: boolean;
  falloff?: boolean; // 音の距離減衰
  group?: string;
  master?: string; // 親オブジェクトのID
  camera?: CameraData;
}

export function createObject(type: Shape): SceneObject {
  return {
    id: crypto.randomUUID(), name: SHAPES[type], type,
    position: [0, type === "plane" ? 0 : 0.5, 0], rotation: [0, 0, 0], scale: [1, 1, 1], color: "#4a90d9",
  };
}

export const nextCameraNo = (objects: SceneObject[]) => Math.max(0, ...objects.map((o) => o.camera?.no ?? 0)) + 1;
export function createCamera(no: number): SceneObject {
  return { ...createObject("box"), name: `カメラ${no}`, type: "camera", position: [0, 5, 8], rotation: [-32, 0, 0], color: "#ffd24a",
    camera: { no, fov: 60, ortho: false, size: 10 } };
}

const isVec3 = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

const isMeshData = (g: any) => Array.isArray(g?.v) && g.v.every(isVec3) && Array.isArray(g.f) &&
  g.f.every((f: unknown) => Array.isArray(f) && f.length >= 3 && f.every((i) => Number.isInteger(i) && i >= 0 && i < g.v.length));

export function isSceneObject(o: any): o is SceneObject {
  return typeof o?.id === "string" && typeof o.name === "string" && (Object.hasOwn(SHAPES, o.type) || (o.type === "mesh" && !!o.geometry) || o.type === "image" || o.type === "model" || o.type === "sound" || (o.type === "camera" && [o.camera?.no, o.camera?.fov, o.camera?.size].every(Number.isFinite))) &&
    (o.geometry === undefined || isMeshData(o.geometry)) &&
    (o.master === undefined || typeof o.master === "string") &&
    typeof o.color === "string" && isVec3(o.position) && isVec3(o.rotation) && isVec3(o.scale);
}
