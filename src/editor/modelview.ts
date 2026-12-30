// 3Dファイルの閲覧(編集はできない)
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { ProjectFile } from "../core/files";
import { loadModel } from "../runtime/models";
import { button, h } from "./dom";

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
  loadModel(file, siblings, missing).then(({ object, animations }) => {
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
