// サンドボックスiframe内で動くゲーム本体(書き出しでも使う予定)
import * as THREE from "three";
import type { ProjectFile } from "../core/files";
import type { SceneObject } from "../core/scene";
import { createGameApi } from "./api";
import { applyObject, createMesh, createSounds } from "./shapes";
import type { AudioInfo } from "./audio";
import { createStruct } from "../core/struct";

export interface GameData {
  objects: SceneObject[];
  files: ProjectFile[];
  levelScripts: string[];
  globalScripts: string[];
  audioInfo?: Record<string, AudioInfo>;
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
  // 投影方法はスクリプトで切り替えられるので、両方用意しておく
  const perspective = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
  const orthographic = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
  for (const c of [perspective, orthographic]) { c.position.set(0, 5, 8); c.lookAt(0, 0, 0); }
  const project = (lens?: SceneObject["camera"]) => {
    const aspect = innerWidth / innerHeight;
    if (lens?.ortho) {
      const half = lens.size / 2;
      Object.assign(orthographic, { left: -half * aspect, right: half * aspect, top: half, bottom: -half });
      orthographic.updateProjectionMatrix();
      return orthographic;
    }
    Object.assign(perspective, { fov: lens?.fov ?? 60, aspect });
    perspective.updateProjectionMatrix();
    return perspective;
  };
  const resize = () => renderer.setSize(innerWidth, innerHeight);
  addEventListener("resize", resize);
  resize();

  const held = new Set<string>();
  addEventListener("keydown", (e) => { held.add(e.code); e.preventDefault(); });
  addEventListener("keyup", (e) => held.delete(e.code));
  addEventListener("blur", () => held.clear());
  addEventListener("contextmenu", (e) => e.preventDefault());

  const meshes = data.objects.map((o) => {
    const mesh = createMesh();
    applyObject(mesh, o, data.files);
    mesh.name = o.name;
    mesh.userData.object = structuredClone(o); // スクリプトで変えられる現在の状態
    scene.add(mesh);
    return mesh;
  });
  const sounds = createSounds();
  sounds.sync(data.objects, data.files);
  const byId = new Map(data.objects.map((o, i) => [o.id, meshes[i]]));
  let elapsed = 0;
  let timers: { at: number; resolve(): void }[] = [];
  const game = {
    /** ゲーム内の時間で待つ。0秒なら次のフレームまで */
    wait: (seconds: number) => new Promise<void>((resolve) => timers.push({ at: elapsed + Math.max(0, Number(seconds) || 0), resolve })),
    struct: (name: string) => createStruct(data.files, String(name)),
    input: { isDown: (code: string) => held.has(code) },
    find: (name: string) => scene.getObjectByName(name),
    log: (...args: unknown[]) => send("log", args.map(String).join(" ")),
    vars: {} as Record<string, unknown>,
    ...createGameApi(data.files, data.audioInfo, meshes, sounds),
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
  let last: number | undefined;
  renderer.setAnimationLoop((time) => {
    const dt = last === undefined ? 0 : Math.min((time - last) / 1000, 0.1);
    last = time;
    elapsed += dt;
    const due = timers.filter((t) => t.at <= elapsed);
    timers = timers.filter((t) => t.at > elapsed);
    due.forEach((t) => t.resolve());
    instances.forEach((s) => call(s, "update", dt));
    // カメラのオブジェクトをスクリプトで動かすと、視点も動く
    const eye = view && byId.get(view.id);
    const camera = project(eye?.userData.object.camera);
    if (eye) {
      camera.position.copy(eye.position);
      camera.quaternion.copy(eye.quaternion);
    }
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
