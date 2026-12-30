import * as THREE from "three";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import type { SceneObject, Vec3 } from "../core/scene";
import { applyObject, createMesh } from "../runtime/shapes";
import { dialog, h } from "./dom";
import { createModal } from "./modal";

const KEY_STORE = "egm-camera-keys";
const ACTIONS = { forward: "前へ", back: "後ろへ", left: "左へ", right: "右へ", down: "下へ", up: "上へ" } as const;
type Action = keyof typeof ACTIONS;
const DEFAULT_KEYS: Record<Action, string> = {
  forward: "KeyW", back: "KeyS", left: "KeyA", right: "KeyD", down: "KeyQ", up: "KeyE",
};

function loadKeys(): Record<Action, string> {
  try { return { ...DEFAULT_KEYS, ...JSON.parse(localStorage.getItem(KEY_STORE) ?? "{}") }; }
  catch { return { ...DEFAULT_KEYS }; }
}

/** 3Dビューを作る。戻り値の dispose は画面を離れるときに呼ぶ */
export type Mode = "translate" | "rotate" | "scale";
interface Events {
  onSelect(id?: string): void;
  onTransform(id: string, t: { position: Vec3; rotation: Vec3; scale: Vec3 }): void;
}

export function createViewport(events: Events) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x2b313c);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(3, 6, 4);
  scene.add(new THREE.GridHelper(20, 20, 0x8892a6, 0x485164), new THREE.AxesHelper(2),
    new THREE.HemisphereLight(0xffffff, 0x333844, 1.5), sun);

  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
  const target = new THREE.Vector3(0, 0.5, 0);
  let yaw = Math.PI / 4, pitch = 0.5, distance = 6;

  let keys = loadKeys();
  const held = new Set<string>();
  let active = false;
  let objectMode = false;

  const meshes = new Map<string, THREE.Mesh>();
  const gizmo = new TransformControls(camera, canvas); // 自前のpointer処理より先に登録する
  scene.add(gizmo.getHelper());
  let gizmoUsed = false;
  gizmo.addEventListener("mouseDown", () => (gizmoUsed = true));
  gizmo.addEventListener("mouseUp", () => gizmo.object && emit(gizmo.object));
  const emit = (m: THREE.Object3D) => {
    const deg = (r: number) => +THREE.MathUtils.radToDeg(r).toFixed(3);
    events.onTransform(m.name, {
      position: m.position.toArray(), scale: m.scale.toArray(),
      rotation: [deg(m.rotation.x), deg(m.rotation.y), deg(m.rotation.z)],
    });
  };
  const remove = (id: string, m: THREE.Mesh) => {
    if (gizmo.object === m) gizmo.detach();
    scene.remove(m);
    m.geometry.dispose();
    (m.material as THREE.Material).dispose();
    meshes.delete(id);
  };
  let press: { x: number; y: number } | undefined;
  const pick = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    events.onSelect(ray.intersectObjects([...meshes.values()], false)[0]?.object.name);
  };

  const hint = h("p", { className: "hint" });
  const setActive = (on: boolean) => {
    active = on;
    if (!on) held.clear();
    wrap.classList.toggle("active", on);
    hint.textContent = objectMode
      ? "オブジェクト操作(G:移動 R:回転 S:拡大縮小 / 1でカメラ)"
      : on ? "カメラ操作中(Escで解除 / 2でオブジェクト操作)" : "クリックでキー操作(2でオブジェクト操作)";
  };

  const settings = async () => {
    setActive(false);
    const next = { ...keys };
    const name = (code: string) => code.replace(/^(Key|Digit)/, "");
    const rows = (Object.keys(ACTIONS) as Action[]).map((a) => {
      const input = h("input", { readOnly: true, value: name(next[a]) });
      input.onkeydown = (e) => {
        if (["Tab", "Escape", "Enter", "Space", "ShiftLeft", "ShiftRight"].includes(e.code)) return;
        e.preventDefault();
        next[a] = e.code;
        input.value = name(e.code);
      };
      return h("label", {}, ACTIONS[a], input);
    });
    const reset = h("input", { type: "checkbox" });
    if (!(await dialog("キー設定", "保存", ...rows, h("label", {}, "初期設定に戻す", reset)))) return;
    const result = reset.checked ? DEFAULT_KEYS : next;
    if (Object.values(result).some((c) => c === "Digit1" || c === "Digit2")) {
      alert("1と2はモード切り替えに使うため、設定できません。");
      return;
    }
    if (new Set(Object.values(result)).size < Object.keys(ACTIONS).length) {
      alert("同じキーが重複しているため、保存しませんでした。");
      return;
    }
    keys = { ...result };
    try { localStorage.setItem(KEY_STORE, JSON.stringify(keys)); } catch { /* 保存できなくても今の画面では使える */ }
  };

  const info = h("p", { className: "info", role: "status" });
  const wrap = h("div", { className: "viewport" }, canvas, hint, info);
  const mouse = new THREE.Vector2();
  const modal = createModal(camera, canvas, (text) => (info.textContent = text));
  const finish = (ok: boolean) => {
    const m = modal.end(ok);
    gizmo.enabled = true;
    if (m) emit(m);
  };
  setActive(false);

  const abort = new AbortController();
  const { signal } = abort;
  let space = false;
  let hover = false;
  let drag: { x: number; y: number; id: number } | undefined;

  canvas.addEventListener("pointerenter", () => (hover = true), { signal });
  canvas.addEventListener("pointerleave", () => (hover = false), { signal });
  canvas.addEventListener("mousedown", (e) => e.button === 1 && e.preventDefault(), { signal });
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button === 0) {
      canvas.focus();
      setActive(true);
      press = !space && !gizmoUsed ? { x: e.clientX, y: e.clientY } : undefined;
    }
    if (e.button === 1 || (e.button === 0 && space)) {
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    }
  }, { signal });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    if (e.shiftKey) {
      const step = distance * 0.0016;
      target.addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0), -dx * step);
      target.addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1), dy * step);
    } else {
      yaw -= dx * 0.006;
      pitch = THREE.MathUtils.clamp(pitch + dy * 0.006, -1.5, 1.5);
    }
  }, { signal });
  canvas.addEventListener("pointerup", (e) => {
    if (e.button !== 0) return;
    if (press && !gizmoUsed && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 5) pick(e);
    press = undefined;
    gizmoUsed = false;
  }, { signal });
  canvas.addEventListener("lostpointercapture", () => (drag = undefined), { signal });
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const delta = e.deltaY * (e.deltaMode === 1 ? 32 : 1);
    distance = THREE.MathUtils.clamp(distance * Math.exp(delta * 0.001), 0.5, 200);
  }, { signal, passive: false });
  canvas.addEventListener("blur", () => setActive(false), { signal });

  addEventListener("pointermove", (e) => { mouse.set(e.clientX, e.clientY); modal.move(mouse); }, { signal });
  addEventListener("pointerdown", (e) => {
    if (!modal.active) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.button !== 1) finish(e.button === 0);
  }, { signal, capture: true });
  addEventListener("contextmenu", (e) => wrap.contains(e.target as Node) && e.preventDefault(), { signal });

  addEventListener("keydown", (e) => {
    const t = e.target as HTMLElement;
    if (!wrap.offsetParent || t.matches("input, textarea, select") || t.closest(".cm-editor") || document.querySelector("dialog[open]")) return;
    if (modal.active) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === "Escape") finish(false);
      else if (e.key === "Enter") finish(true);
      else modal.key(e);
      return;
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.code === "Digit1" || e.code === "Digit2") {
        objectMode = e.code === "Digit2";
        held.clear();
        setActive(active);
        return;
      }
      const kind = ({ KeyG: "g", KeyR: "r", KeyS: "s" } as const)[e.code as "KeyG"];
      if (objectMode && kind) {
        e.preventDefault();
        if (gizmo.object) { gizmo.enabled = false; modal.start(gizmo.object, kind, mouse); }
        return;
      }
    }
    if (e.code === "Space" && (hover || active)) { space = true; gizmo.enabled = false; e.preventDefault(); }
    if (!active || objectMode) {
      if (e.code === "Escape") setActive(false);
      return;
    }
    if (e.code === "Escape") return setActive(false);
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (Object.values(keys).includes(e.code)) { held.add(e.code); e.preventDefault(); }
  }, { signal });
  addEventListener("keyup", (e) => {
    if (e.code === "Space") { space = false; gizmo.enabled = true; }
    held.delete(e.code);
  }, { signal });
  addEventListener("blur", () => { space = false; gizmo.enabled = true; held.clear(); }, { signal });

  new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: ht } = wrap;
    if (!w || !ht) return;
    renderer.setSize(w, ht, false);
    camera.aspect = w / ht;
    camera.updateProjectionMatrix();
  }).observe(wrap);

  const clock = new THREE.Timer();
  renderer.setAnimationLoop((time) => {
    clock.update(time);
    const step = Math.min(clock.getDelta(), 0.1) * Math.max(distance, 3) * 0.8;
    const axis = (plus: Action, minus: Action) => Number(held.has(keys[plus])) - Number(held.has(keys[minus]));
    const f = axis("forward", "back"), r = axis("right", "left");
    target.x += (-Math.sin(yaw) * f + Math.cos(yaw) * r) * step;
    target.z += (-Math.cos(yaw) * f - Math.sin(yaw) * r) * step;
    target.y += axis("up", "down") * step;
    camera.position.setFromSphericalCoords(distance, Math.PI / 2 - pitch, yaw).add(target);
    camera.lookAt(target);
    camera.updateMatrix();
    renderer.render(scene, camera);
  });

  return {
    element: wrap,
    setMode: (mode: Mode) => gizmo.setMode(mode),
    openKeySettings: settings,
    sync(objects: SceneObject[], selected?: string) {
      finish(false);
      for (const [id, m] of meshes) if (!objects.some((o) => o.id === id)) remove(id, m);
      for (const o of objects) {
        let m = meshes.get(o.id);
        if (!m) { m = createMesh(o.type); meshes.set(o.id, m); scene.add(m); }
        applyObject(m, o);
      }
      const target = selected ? meshes.get(selected) : undefined;
      if (target) gizmo.attach(target); else gizmo.detach();
    },
    dispose() {
      gizmo.dispose();
      abort.abort();
      renderer.setAnimationLoop(null);
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
      });
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
