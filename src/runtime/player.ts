// サンドボックスiframe内で動くゲーム本体(書き出しでも使う予定)
import * as THREE from "three";
import type { ProjectFile } from "../core/files";
import type { SceneObject } from "../core/scene";
import { applyObject, createMesh, createSounds } from "./shapes";
import { createGameAudio, type AudioInfo } from "./audio";
import { createStruct } from "../core/struct";
import { createFlowLog } from "./flowlog";

import { createGameUi } from "./ui";

export interface GameData {
  objects: SceneObject[];
  files: ProjectFile[];
  levelScripts: string[];
  globalScripts: string[];
  audioInfo?: Record<string, AudioInfo>;
  screen: { width: number; height: number };
  ui: string[]; // 開始時に表示するUIファイル
}

interface Script { start?: Function; update?: Function; block?: () => string }
interface Instance extends Script { id: string; name: string; obj: THREE.Mesh | null }
export interface ErrorPlace { file: string; line?: number; block?: string }

const send = (type: string, text = "", place?: ErrorPlace) => parent.postMessage({ egm: type, text, place }, "*");

// new Functionは先頭に2行足すので、その分を引く
function lineOf(e: unknown) {
  const found = (e as Error)?.stack?.match(/(?:<anonymous>|> Function):(\d+):\d+/);
  return found ? Math.max(1, Number(found[1]) - 2) : undefined;
}

async function run(data: GameData) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  document.body.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x2b313c);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(3, 6, 4);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x333844, 1.5), sun);
  // レベルにカメラがあれば番号が一番小さいものを使い、なければ固定の視点
  const view = data.objects.filter((o) => o.camera).sort((a, b) => a.camera!.no - b.camera!.no)[0];
  let active = view;
  const perspective = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
  let camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = perspective;
  // 使用中のカメラの設定を映像に反映する
  const useLens = () => {
    const lens = active?.camera;
    camera = lens?.ortho ? flat : perspective;
    const aspect = innerWidth / innerHeight;
    const half = (lens?.size ?? 10) / 2;
    Object.assign(flat, { left: -half * aspect, right: half * aspect, top: half, bottom: -half });
    perspective.fov = lens?.fov ?? 60;
    perspective.aspect = aspect;
    camera.updateProjectionMatrix();
  };
  for (const c of [perspective, flat]) {
    c.position.set(0, 5, 8);
    c.lookAt(0, 0, 0);
  }
  const resize = () => {
    renderer.setSize(innerWidth, innerHeight);
    useLens();
  };
  addEventListener("resize", resize);
  resize();

  const held = new Set<string>();
  const typing = (e: Event) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
  addEventListener("keydown", (e) => {
    if (typing(e)) return; // 入力欄への文字入力はゲームの操作にしない
    held.add(e.code);
    e.preventDefault();
  });
  addEventListener("focusin", (e) => { if (typing(e)) held.clear(); });
  addEventListener("keyup", (e) => held.delete(e.code));
  addEventListener("blur", () => held.clear());
  addEventListener("contextmenu", (e) => e.preventDefault());

  const byMaster = (id: string) => meshes[data.objects.findIndex((o) => o.id === id)];
  const meshes: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] = data.objects.map((o) => {
    const mesh = createMesh();
    applyObject(mesh, o, data.files);
    mesh.name = o.name;
    scene.add(mesh);
    return mesh;
  });
  data.objects.forEach((o, i) => { if (o.master) byMaster(o.master)?.add(meshes[i]); });
  const sounds = createSounds();
  sounds.sync(data.objects, data.files);
  const byId = new Map(data.objects.map((o, i) => [o.id, meshes[i]]));
  const vars: Record<string, unknown> = {};
  const ui = createGameUi({ files: data.files, screen: data.screen, attached: data.ui }, vars,
    { restart: () => send("restart"), error: (text) => send("error", text) });
  // インスペクタの項目をスクリプトから読み書きできるようにする
  data.objects.forEach((o, i) => {
    const mesh = meshes[i];
    const prop = <T>(key: string, get: () => T, set: (v: T) => void) => Object.defineProperty(mesh, key, { get, set });
    Object.defineProperty(mesh, "master", { get: () => (mesh.parent?.userData.isObject ? mesh.parent : null) });
    // 長女から順に並ぶ
    Object.defineProperty(mesh, "maid", { get: () => mesh.children.filter((c) => c.userData.isObject) });
    prop("color", () => o.color, (v: string) => {
      o.color = String(v);
      for (const m of [mesh.material].flat() as THREE.MeshStandardMaterial[]) {
        m.vertexColors = false;
        m.color?.set(o.color);
        m.needsUpdate = true;
      }
    });
    if (o.type === "sound") {
      const resync = () => sounds.sync(data.objects, data.files);
      prop("muted", () => !!o.muted, (v: boolean) => { o.muted = !!v; resync(); });
      prop("falloff", () => !!o.falloff, (v: boolean) => { o.falloff = !!v; resync(); });
    }
    const lens = o.camera;
    if (lens) {
      const number = (v: unknown, min: number, max: number, old: number) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : old);
      prop("cameraNo", () => lens.no, () => {});
      prop("fov", () => lens.fov, (v: number) => { lens.fov = number(v, 1, 179, lens.fov); });
      prop("size", () => lens.size, (v: number) => { lens.size = number(v, 0.1, 1000, lens.size); });
      prop("ortho", () => lens.ortho, (v: boolean) => { lens.ortho = !!v; });
    }
  });
  let elapsed = 0;
  let timers: { at: number; resolve(): void }[] = [];
  const game = {
    /** ゲーム内の時間で待つ。0秒なら次のフレームまで */
    wait: (seconds: number) => new Promise<void>((resolve) => timers.push({ at: elapsed + Math.max(0, Number(seconds) || 0), resolve })),
    audio: createGameAudio(data.files, data.audioInfo),
    struct: (name: string) => createStruct(data.files, String(name)),
    input: { isDown: (code: string) => held.has(code) },
    find: (name: string) => scene.getObjectByName(name),
    log: (...args: unknown[]) => send("log", args.map(String).join(" ")),
    flowLog: createFlowLog(),
    vars,
    ui: ui.api,
    camera: {
      /** 番号か名前でカメラを切り替える */
      use(target: number | string) {
        const found = data.objects.find((o) => o.camera && (typeof target === "number" ? o.camera.no === target : byId.get(o.id)!.name === target));
        if (!found) throw new Error(`カメラ「${target}」がありません`);
        active = found;
      },
      /** 使用中のカメラのオブジェクト */
      get current() { return active && byId.get(active.id); },
    },
  };

  const instances: Instance[] = [];
  const load = (ids: string[], obj: THREE.Mesh | null) => {
    for (const id of ids) {
      const file = data.files.find((f) => f.id === id && f.kind === "js");
      if (!file) continue;
      try {
        const factory = new Function(`${file.code ?? ""}
;return { start: typeof start === "function" ? start : undefined, update: typeof update === "function" ? update : undefined, block: () => typeof egmBlock === "string" ? egmBlock : "" };`);
        instances.push({ ...(factory() as Script), id: file.id, name: file.name, obj });
      } catch (e) {
        send("error", `${file.name}: ${e}`, { file: file.id });
      }
    }
  };
  load(data.globalScripts, null);
  load(data.levelScripts, null);
  data.objects.forEach((o, i) => load(o.scripts ?? [], meshes[i]));

  // エラーが出たスクリプトは止める(毎フレーム同じエラーが出ないように)
  const call = (s: Instance, fn: "start" | "update", dt?: number) => {
    const fail = (e: unknown) => {
      if (fn === "update" && !s.update) return; // 止めた後に届いたエラー
      send("error", `${s.name} (${s.obj?.name ?? "全体/レベル"}) ${fn}: ${e}`,
        s.block?.() ? { file: s.id, block: s.block() } : { file: s.id, line: lineOf(e) });
      s.update = undefined;
    };
    try {
      const result = s[fn]?.(s.obj, game, dt) as Promise<unknown> | undefined;
      result?.catch?.(fail); // asyncの関数
    } catch (e) {
      fail(e);
    }
  };
  await Promise.all(meshes.map((m) => m.userData.ready)); // モデルがそろってから始める
  instances.forEach((s) => call(s, "start"));
  // カメラのオブジェクトをスクリプトで動かすと、視点も動く
  const follow = () => {
    useLens();
    const eye = active && byId.get(active.id);
    if (!eye) return;
    eye.updateWorldMatrix(true, false);
    eye.matrixWorld.decompose(camera.position, camera.quaternion, new THREE.Vector3());
  };
  let last: number | undefined;
  renderer.setAnimationLoop((time) => {
    const dt = last === undefined ? 0 : Math.min((time - last) / 1000, 0.1);
    last = time;
    if (ui.paused()) { // 一時停止中は時間もスクリプトも進めない
      ui.frame();
      follow(); // タイトル画面で止めていてもカメラを使う
      sounds.update(camera, (id) => byId.get(id));
      renderer.render(scene, camera);
      return;
    }
    elapsed += dt;
    const due = timers.filter((t) => t.at <= elapsed);
    timers = timers.filter((t) => t.at > elapsed);
    due.forEach((t) => t.resolve());
    instances.forEach((s) => call(s, "update", dt));
    ui.frame();
    follow();
    sounds.update(camera, (id) => byId.get(id));
    renderer.render(scene, camera);
  });
}

let started = false;
addEventListener("message", (e) => {
  if (e.source !== parent || started || !e.data?.egmData) return;
  started = true;
  run(e.data.egmData).catch((error) => send("error", String(error)));
});
send("ready");
