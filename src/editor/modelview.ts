// 3Dファイルの閲覧(編集はできない)
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MTLLoader } from "three/addons/loaders/MTLLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import type { ProjectFile } from "../core/files";
import { button, h } from "./dom";

const bytes = async (data: string) => (await fetch(data)).arrayBuffer();
const string = async (data: string) => new TextDecoder().decode(await bytes(data));
const basename = (path: string) => decodeURIComponent(path.split(/[\\/]/).pop()!.split("?")[0]).toLowerCase();

/** 参照先(テクスチャなど)は同じフォルダの素材から探す */
async function load(file: ProjectFile, siblings: ProjectFile[], missing: Set<string>) {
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

export function createModelView(file: ProjectFile, siblings: ProjectFile[]) {
  const info = h("span", { role: "status" }, "読み込み中…");
  const bar = h("div", { className: "toolbar" });
  const stage = h("div", { className: "stage model", tabIndex: 0 });
  const element = h("div", { className: "preview" }, bar, stage);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  stage.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x2b313c);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(3, 6, 4);
  scene.add(sun, new THREE.HemisphereLight(0xffffff, 0x333844, 2));
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
  const controls = new OrbitControls(camera, renderer.domElement);
  let model: THREE.Object3D | undefined;
  let mixer: THREE.AnimationMixer | undefined;
  let closed = false;

  const box = new THREE.Box3();
  /** 全体が見える位置にカメラを置く。大きさはファイルによって大きく違う */
  const fit = () => {
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const radius = box.getSize(new THREE.Vector3()).length() / 2 || 1;
    camera.near = radius / 100;
    camera.far = radius * 100;
    camera.position.copy(center).add(new THREE.Vector3(1, 0.7, 1.4).normalize().multiplyScalar(radius * 2.8));
    camera.updateProjectionMatrix();
    controls.target.copy(center);
    controls.update();
  };

  const dispose = (object: THREE.Object3D) => object.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    for (const m of [mesh.material ?? []].flat()) {
      for (const value of Object.values(m)) if (value instanceof THREE.Texture) value.dispose();
      m.dispose();
    }
  });

  const missing = new Set<string>();
  load(file, siblings, missing).then(({ object, animations }) => {
    if (closed) return dispose(object);
    model = object;
    scene.add(object);
    object.updateMatrixWorld(true);
    box.setFromObject(object);
    let vertices = 0, triangles = 0;
    object.traverse((o) => {
      const g = (o as THREE.Mesh).geometry;
      if (!(o as THREE.Mesh).isMesh || !g.attributes.position) return;
      vertices += g.attributes.position.count;
      triangles += (g.index?.count ?? g.attributes.position.count) / 3;
    });
    if (!box.isEmpty()) {
      const size = box.getSize(new THREE.Vector3()).length() || 1;
      const grid = new THREE.GridHelper(size * 2, 20, 0x8892a6, 0x485164);
      grid.position.y = box.min.y;
      scene.add(grid);
    }
    fit();
    const tools: Node[] = [button("全体表示", fit)];
    if (animations.length) {
      mixer = new THREE.AnimationMixer(object);
      const select = h("select", { ariaLabel: "アニメーション" }, h("option", { value: "" }, "アニメーション停止"),
        ...animations.map((a, i) => h("option", { value: String(i) }, a.name || `アニメーション${i + 1}`)));
      select.onchange = () => {
        mixer!.stopAllAction();
        if (select.value) mixer!.clipAction(animations[Number(select.value)]).play();
      };
      tools.push(select);
    }
    info.textContent = `頂点 ${vertices.toLocaleString()} / 三角形 ${Math.round(triangles).toLocaleString()}(閲覧のみ)` +
      (missing.size ? ` / 見つからないファイル: ${[...missing].join(", ")}` : "");
    bar.replaceChildren(...tools, info);
  }).catch(() => { info.textContent = "この3Dファイルは読み込めませんでした(圧縮形式や古いFBXは未対応です)"; });
  bar.append(info);

  const observer = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: ht } = stage;
    if (!w || !ht) return;
    renderer.setSize(w, ht, false);
    camera.aspect = w / ht;
    camera.updateProjectionMatrix();
  });
  observer.observe(stage);
  const clock = new THREE.Timer();
  renderer.setAnimationLoop((time) => {
    clock.update(time);
    if (element.hidden) return;
    mixer?.update(clock.getDelta());
    renderer.render(scene, camera);
  });

  return {
    element,
    focus: () => stage.focus(),
    destroy() {
      closed = true;
      observer.disconnect();
      renderer.setAnimationLoop(null);
      controls.dispose();
      if (model) dispose(model);
      renderer.dispose();
      renderer.forceContextLoss();
      element.remove();
    },
  };
}
