import * as THREE from "three";
import { button, dialog, h } from "./dom";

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
export function createViewport() {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x2b313c);
  const cube = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x4a90d9 }));
  cube.position.y = 0.5;
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(3, 6, 4);
  scene.add(new THREE.GridHelper(20, 20, 0x8892a6, 0x485164), new THREE.AxesHelper(2), cube,
    new THREE.HemisphereLight(0xffffff, 0x333844, 1.5), sun);

  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
  const target = new THREE.Vector3(0, 0.5, 0);
  let yaw = Math.PI / 4, pitch = 0.5, distance = 6;

  let keys = loadKeys();
  const held = new Set<string>();
  let active = false;

  const hint = h("p", { className: "hint" });
  const setActive = (on: boolean) => {
    active = on;
    if (!on) held.clear();
    wrap.classList.toggle("active", on);
    hint.textContent = on ? "キー操作中(Escで解除)" : "クリックでキー操作";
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
    if (new Set(Object.values(result)).size < Object.keys(ACTIONS).length) {
      alert("同じキーが重複しているため、保存しませんでした。");
      return;
    }
    keys = { ...result };
    try { localStorage.setItem(KEY_STORE, JSON.stringify(keys)); } catch { /* 保存できなくても今の画面では使える */ }
  };

  const wrap = h("div", { className: "viewport" }, canvas, hint, button("キー設定", settings));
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
    if (e.button === 0) { canvas.focus(); setActive(true); }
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
  canvas.addEventListener("lostpointercapture", () => (drag = undefined), { signal });
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const delta = e.deltaY * (e.deltaMode === 1 ? 32 : 1);
    distance = THREE.MathUtils.clamp(distance * Math.exp(delta * 0.001), 0.5, 200);
  }, { signal, passive: false });
  canvas.addEventListener("blur", () => setActive(false), { signal });

  addEventListener("keydown", (e) => {
    if (e.code === "Space" && (hover || active)) { space = true; e.preventDefault(); }
    if (!active) return;
    if (e.code === "Escape") return setActive(false);
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (Object.values(keys).includes(e.code)) { held.add(e.code); e.preventDefault(); }
  }, { signal });
  addEventListener("keyup", (e) => {
    if (e.code === "Space") space = false;
    held.delete(e.code);
  }, { signal });
  addEventListener("blur", () => { space = false; held.clear(); }, { signal });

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
    dispose() {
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
