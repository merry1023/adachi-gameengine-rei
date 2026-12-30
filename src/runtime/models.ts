import * as THREE from "three";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MTLLoader } from "three/addons/loaders/MTLLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import type { ProjectFile } from "../core/files";

const bytes = async (data: string) => (await fetch(data)).arrayBuffer();
const string = async (data: string) => new TextDecoder().decode(await bytes(data));
const basename = (path: string) => decodeURIComponent(path.split(/[\\/]/).pop()!.split("?")[0]).toLowerCase();

/** 参照先(テクスチャなど)は同じフォルダの素材から探す */
export async function loadModel(file: ProjectFile, siblings: ProjectFile[], missing: Set<string>) {
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    if (url.startsWith("data:") || url.startsWith("blob:")) return url;
    const found = siblings.find((f) => f.data && f.name.toLowerCase() === basename(url));
    if (!found) missing.add(basename(url));
    return found?.data ?? "data:,"; // 外部への通信はしない
  });
  const ext = file.name.split(".").pop()!.toLowerCase();
  if (ext === "fbx") {
    const object = new FBXLoader(manager).parse(await bytes(file.data!), "");
    return { object, animations: object.animations };
  }
  if (ext === "stl") {
    const geometry = new STLLoader(manager).parse(await bytes(file.data!));
    const material = new THREE.MeshStandardMaterial({ color: 0xb8c2d0, vertexColors: geometry.hasAttribute("color") });
    return { object: new THREE.Mesh(geometry, material), animations: [] };
  }
  if (ext === "obj") {
    const source = await string(file.data!);
    const loader = new OBJLoader(manager);
    const name = source.match(/^mtllib\s+(.+)$/m)?.[1].trim();
    const mtl = name && siblings.find((f) => f.data && f.name.toLowerCase() === basename(name));
    if (mtl) {
      const materials = new MTLLoader(manager).parse(await string(mtl.data!), "");
      materials.preload();
      loader.setMaterials(materials);
    } else if (name) missing.add(basename(name));
    return { object: loader.parse(source), animations: [] };
  }
  // glb・gltf・vrm
  const gltf = await new GLTFLoader(manager).parseAsync(await bytes(file.data!), "");
  return { object: gltf.scene, animations: gltf.animations };
}

