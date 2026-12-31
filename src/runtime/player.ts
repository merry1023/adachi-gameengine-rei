// サンドボックスiframe内で動くゲーム本体(書き出しでも使う予定)
import * as THREE from "three";
import type { ProjectFile } from "../core/files";
import type { SceneObject } from "../core/scene";
import { applyObject, createMesh, createSounds } from "./shapes";
import { createGameAudio, type AudioInfo } from "./audio";
import { createStruct } from "../core/struct";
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

interface Script { start?: Function; update?: Function }
interface Instance extends Script { name: string; obj: THREE.Mesh | null }

const send = (type: string, text = "") => parent.postMessage({ egm: type, text }, "*");

async function run(data: GameData) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  document.body.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x2b313c);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(3, 6, 4);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x333844, 1.5), sun);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
  camera.position.set(0, 5, 8);
  camera.lookAt(0, 0, 0);
  const resize = () => {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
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
    scene.add(mesh);
    return mesh;
  });
  const sounds = createSounds();
  sounds.sync(data.objects, data.files);
  const byId = new Map(data.objects.map((o, i) => [o.id, meshes[i]]));
  const vars: Record<string, unknown> = {};
  const ui = createGameUi({ files: data.files, screen: data.screen, attached: data.ui }, vars,
    { restart: () => send("restart"), error: (text) => send("error", text) });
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
    vars,
    ui: ui.api,
  };

  const instances: Instance[] = [];
  const load = (ids: string[], obj: THREE.Mesh | null) => {
    for (const id of ids) {
      const file = data.files.find((f) => f.id === id && f.kind === "js");
      if (!file) continue;
      try {
        const factory = new Function(`${file.code ?? ""}
;return { start: typeof start === "function" ? start : undefined, update: typeof update === "function" ? update : undefined };`);
        instances.push({ ...(factory() as Script), name: file.name, obj });
      } catch (e) {
        send("error", `${file.name}: ${e}`);
      }
    }
  };
  load(data.globalScripts, null);
  load(data.levelScripts, null);
  data.objects.forEach((o, i) => load(o.scripts ?? [], meshes[i]));

  // エラーが出たスクリプトは止める(毎フレーム同じエラーが出ないように)
  const call = (s: Instance, fn: "start" | "update", dt?: number) => {
    const fail = (e: unknown) => {
      send("error", `${s.name} (${s.obj?.name ?? "全体/レベル"}) ${fn}: ${e}`);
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
    if (ui.paused()) { // 一時停止中は時間もスクリプトも進めない
      ui.frame();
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
