// ポリゴン編集の表示と選択。選択は頂点の集合で持つ(辺・面はその頂点がすべて選ばれていれば選択中)
import * as THREE from "three";
import { edgesOf } from "../core/mesh";
import type { MeshData } from "../core/scene";

export type ElementKind = "vertex" | "edge" | "face";
export const ELEMENTS: Record<ElementKind, string> = { vertex: "頂点", edge: "辺", face: "面" };

export function createPolyEdit(camera: THREE.Camera, canvas: HTMLElement) {
  const overlay = new THREE.Group();
  overlay.matrixAutoUpdate = false;
  let mesh: THREE.Mesh | undefined;
  let geometry: MeshData = { v: [], f: [] };
  let kind: ElementKind = "vertex";
  let selected = new Set<number>();

  const clear = () => {
    for (const child of [...overlay.children] as THREE.Mesh[]) {
      overlay.remove(child);
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    }
  };
  const colorOf = (on: boolean) => (on ? [1, 0.45, 0.05] : [0.03, 0.03, 0.03]);
  const buffer = (data: number[]) => new THREE.Float32BufferAttribute(data, 3);

  function draw() {
    clear();
    if (!mesh) return;
    mesh.updateMatrixWorld();
    overlay.matrix.copy(mesh.matrixWorld);
    overlay.matrixWorldNeedsUpdate = true;
    const line: number[] = [], lineColor: number[] = [];
    for (const [a, b] of edgesOf(geometry)) {
      line.push(...geometry.v[a], ...geometry.v[b]);
      const on = colorOf(selected.has(a) && selected.has(b));
      lineColor.push(...on, ...on);
    }
    const lines = new THREE.BufferGeometry().setAttribute("position", buffer(line)).setAttribute("color", buffer(lineColor));
    overlay.add(new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false })));
    if (kind === "vertex") {
      const points = new THREE.BufferGeometry().setAttribute("position", buffer(geometry.v.flat()))
        .setAttribute("color", buffer(geometry.v.flatMap((_, i) => (selected.has(i) ? [1, 0.45, 0.05] : [1, 1, 1]))));
      overlay.add(new THREE.Points(points, new THREE.PointsMaterial({ vertexColors: true, size: 7, sizeAttenuation: false, depthTest: false })));
    }
    const faces = geometry.f.filter((f) => f.every((v) => selected.has(v)));
    if (faces.length) {
      const triangles = faces.flatMap((f) => f.slice(2).flatMap((_, i) => [f[0], f[i + 1], f[i + 2]].flatMap((v) => geometry.v[v])));
      overlay.add(new THREE.Mesh(new THREE.BufferGeometry().setAttribute("position", buffer(triangles)),
        new THREE.MeshBasicMaterial({ color: 0xff8800, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })));
    }
  }

  /** 画面上の座標(clientX/Y) */
  const project = (local: number[]) => {
    const p = new THREE.Vector3(...local).applyMatrix4(mesh!.matrixWorld).project(camera);
    const r = canvas.getBoundingClientRect();
    return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height, z: p.z };
  };

  function hit(x: number, y: number): number[] | undefined {
    if (kind === "face") {
      const r = canvas.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera);
      const tri = ray.intersectObject(mesh!, false)[0]?.faceIndex;
      return tri == null ? undefined : geometry.f[mesh!.geometry.userData.faceOfTri[tri]];
    }
    const items = kind === "vertex" ? geometry.v.map((_, i) => [i]) : edgesOf(geometry);
    let best: number[] | undefined, score = 10;
    for (const item of items) {
      const [a, b] = item.map((i) => project(geometry.v[i]));
      const dx = b ? b.x - a.x : 0, dy = b ? b.y - a.y : 0;
      const t = b ? Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1))) : 0;
      // 同じくらいの距離なら手前を選ぶ
      const d = Math.hypot(x - a.x - dx * t, y - a.y - dy * t) + (a.z + (b?.z ?? a.z)) * 0.5;
      if (d < score) { score = d; best = item; }
    }
    return best;
  }

  return {
    overlay,
    get kind() { return kind; },
    get selected() { return selected; },
    get geometry() { return geometry; },
    /** 形が変わったら描き直す。selectionを省くと番号が有効な範囲で選択を保つ */
    set(target: THREE.Mesh, data: MeshData, selection = selected) {
      mesh = target;
      geometry = data;
      selected = new Set([...selection].filter((i) => i < data.v.length));
      draw();
    },
    setKind(next: ElementKind) { kind = next; draw(); },
    pick(x: number, y: number, additive: boolean) {
      const item = hit(x, y);
      if (!additive) selected = new Set(item);
      else if (item) {
        const all = item.every((v) => selected.has(v));
        item.forEach((v) => (all ? selected.delete(v) : selected.add(v)));
      }
      draw();
    },
    box(inside: (x: number, y: number) => boolean, additive: boolean) {
      const hits = new Set(geometry.v.flatMap((p, i) => { const s = project(p); return inside(s.x, s.y) ? [i] : []; }));
      const items = kind === "vertex" ? [...hits].map((i) => [i])
        : (kind === "edge" ? edgesOf(geometry) : geometry.f).filter((item) => item.every((i) => hits.has(i)));
      selected = new Set([...(additive ? selected : []), ...items.flat()]);
      draw();
    },
    stop() { mesh = undefined; selected = new Set(); clear(); },
  };
}
