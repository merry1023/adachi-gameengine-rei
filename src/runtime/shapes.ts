import { kindOf } from "../core/objectkinds";
import { applyLight } from "./lights";
import * as THREE from "three";
import { clone as cloneModel } from "three/addons/utils/SkeletonUtils.js";
import type { ProjectFile } from "../core/files";
import { loadModel } from "./models";
import type { MeshLod } from "../core/lod";
import { primitive } from "../core/mesh";
import type { MeshData, SceneObject, Shape } from "../core/scene";
import { faceAssets, releaseMedia, syncMedia, turnFaces, textSurface } from "./surface";

const GEOMETRY: Record<Shape, () => THREE.BufferGeometry> = {
  box: () => new THREE.BoxGeometry(1, 1, 1),
  sphere: () => new THREE.SphereGeometry(0.5, 32, 16),
  cylinder: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 32),
  cone: () => new THREE.ConeGeometry(0.5, 1, 32),
  pyramid: () => new THREE.ConeGeometry(0.6, 1, 3),
  plane: () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
};

/** 面の法線(長さは面積に比例) */
export function faceNormal(points: THREE.Vector3[]) {
  const n = new THREE.Vector3();
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    n.x += (a.y - b.y) * (a.z + b.z);
    n.y += (a.z - b.z) * (a.x + b.x);
    n.z += (a.x - b.x) * (a.y + b.y);
  });
  return n;
}

/** ポリゴンを三角形にする。userData.faceOfTriは三角形がどの面かを表す */
export function buildGeometry(g: MeshData) {
  const points = g.v.map((p) => new THREE.Vector3(...p));
  const normals = g.f.map((f) => faceNormal(f.map((i) => points[i])));
  const units = normals.map((n) => n.clone().normalize());
  const around: number[][] = g.v.map(() => []);
  g.f.forEach((f, i) => f.forEach((v) => around[v].push(i)));
  const position: number[] = [], normal: number[] = [], color: number[] = [], faceOfTri: number[] = [];
  g.f.forEach((f, fi) => {
    const u = new THREE.Vector3(1, 0, 0);
    if (Math.abs(units[fi].x) > 0.9) u.set(0, 1, 0);
    u.cross(units[fi]).normalize();
    const w = units[fi].clone().cross(u);
    const flat = f.map((i) => new THREE.Vector2(points[i].dot(u), points[i].dot(w)));
    const tint = g.c && new THREE.Color(g.c[fi]);
    for (const tri of THREE.ShapeUtils.triangulateShape(flat, [])) {
      faceOfTri.push(fi);
      for (const k of tri) {
        const v = f[k];
        position.push(...points[v].toArray());
        // 角度の浅い面どうしは滑らかにつなぐ
        const n = new THREE.Vector3();
        for (const other of around[v]) if (units[other].dot(units[fi]) > 0.8) n.add(normals[other]);
        normal.push(...n.normalize().toArray());
        if (tint) color.push(tint.r, tint.g, tint.b);
      }
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  if (g.c) geometry.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  geometry.userData.faceOfTri = faceOfTri;
  return geometry;
}

/** エディタで音の位置を示すアイコン */
function speakerTexture(muted: boolean) {
  const canvas = Object.assign(document.createElement("canvas"), { width: 128, height: 128 });
  const c = canvas.getContext("2d")!;
  c.font = "96px sans-serif";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(muted ? "🔇" : "🔊", 64, 68);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const disposeMaterial = (material: THREE.Material | THREE.Material[]) => {
  for (const m of [material].flat()) {
    if (m.userData.shared) continue;
    const map = (m as THREE.MeshBasicMaterial).map;
    if (map && !map.userData.shared) map.dispose();
    m.dispose();
  }
};

export function disposeMesh(mesh: THREE.Mesh) {
  for (const child of [...mesh.children]) {
    if (child.userData.isObject) continue; // maidは別のオブジェクトなので残す
    child.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (!o.geometry.userData.shared) o.geometry.dispose();
      if (o instanceof THREE.SkinnedMesh) o.skeleton.dispose(); // 骨は複製ごとに別
      disposeMaterial(o.material);
    });
    mesh.remove(child);
  }
  releaseMedia(mesh);
  mesh.geometry.dispose();
  disposeMaterial(mesh.material);
}

/** 中身はapplyObjectで作る */
export const createMesh = () => {
  const mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  mesh.userData.isObject = true;
  return mesh;
};

export function applyObject(mesh: THREE.Mesh, o: SceneObject, files: ProjectFile[], editor = false) {
  mesh.name = o.id;
  mesh.position.set(...o.position);
  const [x, y, z] = o.rotation.map(THREE.MathUtils.degToRad);
  mesh.rotation.set(x, y, z);
  mesh.scale.set(...o.scale);
  applyAppearance(mesh, o, files, editor);
  applyLight(mesh, o);
}

// 同じ画像を何個置いても、読み込みとGPUへの転送は1回にする
const imageSources = new Map<string, { source: THREE.Source<HTMLImageElement>; ready: Promise<unknown> }>();
function sharedImage(data: string) {
  let entry = imageSources.get(data);
  if (!entry) {
    const image = new Image();
    image.src = data;
    entry = { source: new THREE.Source(image), ready: image.decode() };
    imageSources.set(data, entry);
  }
  const map = new THREE.Texture();
  map.source = entry.source;
  map.colorSpace = THREE.SRGBColorSpace;
  entry.ready.then(() => { map.needsUpdate = true; }, () => {});
  return map;
}

// LOD: エディタで作った軽い版(番号の並びだけ)を、頂点はそのまま使って切り替える
let lodData: Record<string, MeshLod[]> = {};
const lodsOf = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry[]>(); // どの段階からも、全段階を引ける
export const setModelLods = (data: Record<string, MeshLod[]> | undefined) => { lodData = data ?? {}; };

function addLods(object: THREE.Object3D, meshes: MeshLod[]) {
  let n = 0;
  object.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const data = meshes[n++];
    const base: THREE.BufferGeometry = o.geometry;
    // 読み込みのたびに同じ順番になるが、頂点数が違えば使わない
    if (!data || lodsOf.has(base) || base.attributes.position?.count !== data.vertices) return;
    if (!base.boundingSphere) base.computeBoundingSphere();
    const levels = [base, ...data.levels.map(({ index, groups }) => {
      const g = new THREE.BufferGeometry();
      for (const [name, attribute] of Object.entries(base.attributes)) g.setAttribute(name, attribute);
      g.morphAttributes = base.morphAttributes;
      g.morphTargetsRelative = base.morphTargetsRelative;
      g.setIndex(new THREE.BufferAttribute(index, 1));
      groups.forEach((group) => g.addGroup(...group));
      g.boundingSphere = base.boundingSphere;
      g.userData.shared = true;
      return g;
    })];
    for (const g of levels) lodsOf.set(g, levels);
  });
}

/** カメラからの距離に合わせて細かさを切り替える。平行投影と「LODを適用する」がOFFの物は元のまま */
export function updateLod(mesh: THREE.Object3D, camera: THREE.Camera, enabled: boolean, distances: number[]) {
  let level = 0;
  if (enabled && camera instanceof THREE.PerspectiveCamera) {
    const distance = camera.position.distanceTo(mesh.getWorldPosition(position));
    const now: number = mesh.userData.lod ?? 0;
    // 境目で行ったり来たりしないように、戻るときは少し近づくまで待つ
    level = distances.filter((d, i) => distance > (i < now ? d * 0.9 : d)).length;
  }
  mesh.userData.lod = level;
  mesh.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o === mesh) return;
    const levels = lodsOf.get(o.geometry);
    if (levels) o.geometry = levels[Math.min(level, levels.length - 1)];
  });
}
const position = new THREE.Vector3();

// ゲーム中は、同じモデルを何個置いても読み込みは1回にして、形と材質を共有する
type Loaded = Awaited<ReturnType<typeof loadModel>>;
const models = new Map<string, { data: string; ready: Promise<Loaded> }>();
function sharedModel(file: ProjectFile, siblings: ProjectFile[]) {
  let entry = models.get(file.id);
  if (!entry || entry.data !== file.data) {
    const ready = loadModel(file, siblings, new Set()).then((loaded) => {
      if (lodData[file.id]) addLods(loaded.object, lodData[file.id]);
      loaded.object.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.userData.shared = true;
        for (const m of [o.material].flat() as THREE.Material[]) m.userData.shared = true;
      });
      return loaded;
    });
    models.set(file.id, entry = { data: file.data!, ready });
  }
  return entry.ready.then(({ object }) => ({ object: cloneModel(object) }));
}

/** どのオブジェクトも使っていないモデルを解放する(レベルを切り替えた後に呼ぶ) */
export function releaseModels(objects: SceneObject[]) {
  const used = new Set(objects.flatMap((o) => (o.type === "model" ? [o.asset] : [])));
  for (const [id, entry] of models) {
    if (used.has(id)) continue;
    models.delete(id);
    entry.ready.then(({ object }) => object.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      for (const g of lodsOf.get(o.geometry) ?? [o.geometry]) g.dispose();
      for (const m of [o.material].flat() as THREE.Material[]) {
        for (const value of Object.values(m)) if (value instanceof THREE.Texture) value.dispose();
        m.dispose();
      }
    }), () => {});
  }
}

/** 位置・回転・拡大率は変えずに、見た目だけを反映する(スクリプトからの変更にも使う) */
export function applyAppearance(mesh: THREE.Mesh, o: SceneObject, files: ProjectFile[], editor = false) {
  const kind = kindOf(o.type);
  if (kind) { // 増やした種類は、定義のbuildで見た目を作る
    const key = JSON.stringify([o.type, o.data, o.color]);
    if (mesh.userData.key === key) return;
    mesh.userData.key = key;
    const made = kind.build(o.data!, o.color);
    mesh.geometry.dispose();
    disposeMaterial(mesh.material);
    mesh.geometry = made.geometry;
    mesh.material = made.material;
    return;
  }
  const image = o.type === "image" ? files.find((f) => f.id === o.asset)?.data : undefined;
  const model = o.type === "model" ? files.find((f) => f.id === o.asset) : undefined;
  const faces = faceAssets(o, files);
  const text = o.type === "text" ? JSON.stringify(o.text) : undefined;
  const key = [o.type, image, model?.data, o.type === "sound" && o.muted, !!o.geometry?.c, text, !!faces?.grouped];
  const old = mesh.userData.key as unknown[] | undefined;
  const changed = !old || key.some((k, i) => k !== old[i]);
  const label = changed && o.type === "text" ? textSurface(o.text!) : undefined;
  // テキストは中身が変わったときだけ板を作り直す
  if (changed || mesh.userData.geometry !== o.geometry) {
    if (o.type !== "model") mesh.geometry.dispose();
    mesh.geometry = o.geometry ? buildGeometry(o.geometry)
      : o.type === "image" ? new THREE.PlaneGeometry(1, 1)
      : o.type === "text" ? new THREE.PlaneGeometry(label!.width, label!.height)
      : o.type === "model" ? mesh.geometry
      : o.type === "sound" ? new THREE.PlaneGeometry(0.6, 0.6)
      // 尖った側が本体、広い側が写す方向(-Z)
      : o.type === "camera" ? new THREE.ConeGeometry(0.4, 0.6, 4).rotateY(Math.PI / 4).rotateX(Math.PI / 2)
      : GEOMETRY[o.type as Shape]();
    mesh.userData.geometry = o.geometry;
  }
  if (changed) {
    if (o.type === "model") {
      disposeMesh(mesh);
      mesh.geometry = new THREE.BufferGeometry();
    }
    disposeMaterial(mesh.material);
    if (o.type === "model") {
      // 本体は空のまま、読み込んだモデルを子にする
      mesh.material = new THREE.MeshBasicMaterial({ visible: false });
      const holder = new THREE.Group();
      mesh.add(holder);
      const siblings = files.filter((f) => f.parent === model?.parent);
      // エディタは素材の差し替えが多いので、画像と同じくその都度読み込む
      const load = () => (editor ? loadModel(model!, siblings, new Set()) : sharedModel(model!, siblings));
      mesh.userData.ready = (model?.data ? load() : Promise.reject(new Error("ファイルがありません")))
        .then(({ object }) => {
          if (/\.fbx$/i.test(model!.name)) object.scale.multiplyScalar(0.01); // FBXはcm単位が多い
          holder.add(object);
        })
        .catch((e) => {
          holder.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xff5555, wireframe: true })));
          console.warn(o.name, e);
        });
    } else if (o.type === "image") {
      // 素材が削除されていたら紫の板にする
      // エディタは素材の差し替えが多いので、ためこまないようにその都度読み込む
      const map = !image ? null : editor ? new THREE.TextureLoader().load(image) : sharedImage(image);
      if (map && editor) map.colorSpace = THREE.SRGBColorSpace;
      mesh.material = new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.01, side: THREE.DoubleSide });
    } else if (o.type === "text") {
      mesh.material = new THREE.MeshBasicMaterial({ map: label!.texture, transparent: true, alphaTest: 0.01, side: THREE.DoubleSide });
    } else if (o.type === "sound") {
      // ゲーム中は見えない。エディタではアイコンを常にカメラへ向ける
      mesh.material = new THREE.MeshBasicMaterial({ map: editor ? speakerTexture(!!o.muted) : null, transparent: true, depthTest: false, depthWrite: false, visible: editor });
      mesh.renderOrder = 1; // 他の物体に隠れないようにする
      mesh.onBeforeRender = (_r, _s, camera) => {
        // masterが回っていても、カメラの方を向くようにする
        mesh.parent?.getWorldQuaternion(mesh.quaternion).invert().multiply(camera.quaternion);
        mesh.updateMatrixWorld();
      };
    } else if (o.type === "camera") {
      // ゲーム中は見えない
      mesh.material = new THREE.MeshBasicMaterial({ wireframe: true, visible: editor });
    } else {
      const make = () => new THREE.MeshStandardMaterial({
        vertexColors: !!o.geometry?.c,
        side: o.geometry || o.type === "plane" ? THREE.DoubleSide : THREE.FrontSide,
      });
      // 面ごとに貼る場合は、面の数だけ材質を用意する
      mesh.material = faces?.grouped ? faces.ids.map(make) : make();
    }
    mesh.userData.key = key;
  }
  turnFaces(mesh.geometry, o);
  const texture = syncMedia(mesh, o, files, faces?.ids ?? [], editor);
  [mesh.material].flat().forEach((m, i) => {
    const material = m as THREE.MeshStandardMaterial;
    const map = faces && texture(faces.ids[i]);
    if (material.isMeshStandardMaterial && material.map !== (map || null)) {
      material.map = map || null;
      material.needsUpdate = true;
    }
    // 画像・動画・文字は、元の色のまま見せる
    if (o.geometry?.c || o.type === "sound" || o.type === "text" || map) material.color.set(0xffffff);
    else material.color.set(image === undefined && o.type === "image" ? "#ff00ff" : o.color);
  });
}

/** 素材を置いた音を、ミュートでないものだけループ再生する。距離減衰する音は立体音響になる */
export function createSounds() {
  interface Voice { data: string; spatial: boolean; panner?: PannerNode; stop(): void }
  const playing = new Map<string, Voice>();
  const context = new AudioContext();
  const master = context.createGain();
  master.connect(context.destination);
  // 同じ音は1回だけ展開して使い回す
  const buffers = new Map<string, Promise<AudioBuffer>>();
  const decode = (data: string) => {
    let buffer = buffers.get(data);
    if (!buffer) buffers.set(data, buffer = fetch(data).then((r) => r.arrayBuffer()).then((b) => context.decodeAudioData(b)));
    return buffer;
  };
  const source = new THREE.Vector3(), forward = new THREE.Vector3(), up = new THREE.Vector3();
  let paused = false;
  const resume = () => { if (!paused && context.state === "suspended") context.resume().catch(() => {}); };
  // ブラウザが自動再生を止めた場合は、次の操作で鳴らす
  addEventListener("pointerdown", resume);
  addEventListener("keydown", resume);

  const start = (data: string, spatial: boolean): Voice => {
    const node = context.createBufferSource();
    node.loop = true;
    // 2以内で最大、30で聞こえなくなる
    const panner = spatial ? new PannerNode(context, { panningModel: "HRTF", distanceModel: "linear", refDistance: 2, maxDistance: 30 }) : undefined;
    if (panner) node.connect(panner).connect(master);
    else node.connect(master);
    let stopped = false;
    decode(data).then((buffer) => {
      if (stopped) return;
      node.buffer = buffer;
      node.start();
    }).catch((e) => console.warn("音を再生できませんでした", e));
    return { data, spatial, panner, stop() { stopped = true; if (node.buffer) node.stop(); node.disconnect(); panner?.disconnect(); } };
  };

  return {
    sync(objects: SceneObject[], files: ProjectFile[]) {
      const wanted = new Map(objects.flatMap((o) => {
        const data = o.type === "sound" && !o.muted && files.find((f) => f.id === o.asset)?.data;
        return data ? [[o.id, { data, spatial: !!o.falloff }] as const] : [];
      }));
      for (const [id, v] of playing) {
        const w = wanted.get(id);
        if (w?.data !== v.data || w.spatial !== v.spatial) { v.stop(); playing.delete(id); }
      }
      for (const [id, w] of wanted) if (!playing.has(id)) playing.set(id, start(w.data, w.spatial));
      resume();
    },
    /** 聞く位置と向き(カメラ)に合わせて、左右や前後の聞こえ方を変える */
    update(camera: THREE.Camera, meshOf: (id: string) => THREE.Object3D | undefined) {
      const l = context.listener;
      const p = camera.getWorldPosition(source);
      camera.getWorldDirection(forward);
      up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      if (l.positionX) {
        l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z;
        l.forwardX.value = forward.x; l.forwardY.value = forward.y; l.forwardZ.value = forward.z;
        l.upX.value = up.x; l.upY.value = up.y; l.upZ.value = up.z;
      } else { // Firefox向け
        l.setPosition(p.x, p.y, p.z);
        l.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
      }
      for (const [id, v] of playing) {
        const mesh = v.panner && meshOf(id);
        if (!mesh) continue;
        const q = mesh.getWorldPosition(source);
        v.panner!.positionX.value = q.x; v.panner!.positionY.value = q.y; v.panner!.positionZ.value = q.z;
      }
    },
    /** 環境音全体の音量(0〜1) */
    setVolume(value: number) { master.gain.value = value; },
    setPaused(value: boolean) {
      paused = value;
      if (paused) context.suspend().catch(() => {});
      else resume();
    },
    dispose() {
      playing.forEach((v) => v.stop());
      playing.clear();
      removeEventListener("pointerdown", resume);
      removeEventListener("keydown", resume);
      context.close().catch(() => {});
    },
  };
}

/** 複数の図形を1つのメッシュオブジェクトにまとめる(頂点は新しい中心からの相対位置) */
export function mergeObjects(objects: SceneObject[]) {
  const v: THREE.Vector3[] = [], f: number[][] = [], c: string[] = [];
  for (const o of objects) {
    const data = o.geometry ?? primitive(o.type as Shape);
    const [x, y, z] = o.rotation.map(THREE.MathUtils.degToRad);
    const matrix = new THREE.Matrix4().compose(new THREE.Vector3(...o.position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)), new THREE.Vector3(...o.scale));
    const offset = v.length;
    const flipped = matrix.determinant() < 0; // 反転していると面の向きが逆になる
    v.push(...data.v.map((p) => new THREE.Vector3(...p).applyMatrix4(matrix)));
    data.f.forEach((face, i) => {
      const next = face.map((k) => k + offset);
      f.push(flipped ? next.reverse() : next);
      c.push(data.c?.[i] ?? o.color);
    });
  }
  const center = new THREE.Box3().setFromPoints(v).getCenter(new THREE.Vector3());
  const geometry: MeshData = { v: v.map((p) => p.sub(center).toArray()), f, ...(c.some((x) => x !== c[0]) && { c }) };
  return { position: center.toArray(), geometry, color: c[0] };
}
