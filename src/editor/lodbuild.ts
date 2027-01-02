// 3Dモデルの軽い版を、再生する前にエディタ側で作る。作った結果はブラウザに保存して使い回す
import * as THREE from "three";
import { MeshoptSimplifier } from "meshoptimizer/simplifier";
import type { ProjectFile } from "../core/files";
import type { LodLevel, MeshLod } from "../core/lod";
import { loadModel } from "../runtime/models";

const VERSION = 1; // 作り方を変えたら上げる
const MIN_TRIANGLES = 100; // これより少ないメッシュは軽くしない
const ERRORS = [0.02, 0.08]; // 形が崩れすぎないように、許すずれ(大きさに対する割合)

function database<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest) {
  return new Promise<T>((resolve, reject) => {
    // 作り直せるデータなので、プロジェクトの保存先とは分ける
    const open = indexedDB.open("easygame-maker-lod", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("lod");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("lod", mode);
      const req = op(tx.objectStore("lod"));
      tx.oncomplete = () => { open.result.close(); resolve(req.result as T); };
      tx.onabort = () => { open.result.close(); reject(tx.error); };
    };
  });
}

type Attribute = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
const values = (a: Attribute, i: number) => Array.from({ length: a.itemSize }, (_, k) => a.getComponent(i, k));

/** すべての属性が同じ頂点は1つにまとめる(つながっていないと減らせない)。originalは元の頂点の番号 */
function welded(g: THREE.BufferGeometry) {
  const attributes = [...Object.values(g.attributes), ...Object.values(g.morphAttributes).flat()] as Attribute[];
  const found = new Map<string, number>();
  const original: number[] = [];
  const remap = Uint32Array.from({ length: g.attributes.position.count }, (_, i) => {
    const key = attributes.map((a) => values(a, i).join()).join(";");
    let n = found.get(key);
    if (n === undefined) { found.set(key, n = original.length); original.push(i); }
    return n;
  });
  const index = g.index;
  return { original, index: Uint32Array.from({ length: index ? index.count : remap.length }, (_, k) => remap[index ? index.getX(k) : k]) };
}

function simplify(g: THREE.BufferGeometry, ratios: number[]): MeshLod {
  const position = g.attributes.position as Attribute | undefined;
  if (!position) return null;
  // 使わない重複した頂点が残っていると境目とみなされるので、まとめた頂点だけを渡す
  const { original, index } = welded(g);
  if (index.length < MIN_TRIANGLES * 3) return null;
  const count = original.length;
  const points = new Float32Array(count * 3);
  // 法線とUVが崩れないように、ずれの計算に含める
  const normal = g.attributes.normal as Attribute | undefined, uv = g.attributes.uv as Attribute | undefined;
  const extra = new Float32Array(count * 5);
  original.forEach((v, i) => {
    points.set(values(position, v), i * 3);
    if (normal) extra.set(values(normal, v), i * 5);
    if (uv) extra.set(values(uv, v), i * 5 + 3);
  });
  // 材質が分かれているメッシュは、材質ごとに減らして境目を固定する
  const groups = g.groups.length ? g.groups : [{ start: 0, count: index.length, materialIndex: 0 }];
  const levels = ratios.map((ratio, level): LodLevel => {
    const parts: Uint32Array[] = [];
    const made: LodLevel["groups"] = [];
    let start = 0;
    for (const group of groups) {
      const part = index.slice(group.start, Math.min(index.length, group.start + group.count));
      const target = Math.floor((part.length / 3) * (ratio / 100)) * 3;
      const [result] = MeshoptSimplifier.simplifyWithAttributes(part, points, 3, extra, 5, [0.5, 0.5, 0.5, 0.5, 0.5], null,
        target, ERRORS[level],
        // UVがないモデルは、面ごとの法線の境目もまたいで減らす
        [...(groups.length > 1 ? ["LockBorder" as const] : []), ...(uv ? [] : ["Permissive" as const])]);
      parts.push(result);
      made.push([start, result.length, group.materialIndex ?? 0]);
      start += result.length;
    }
    const merged = new Uint32Array(start);
    parts.forEach((p, i) => merged.set(p.map((v) => original[v]), made[i][0]));
    return { index: merged, groups: g.groups.length ? made : [] };
  });
  return { vertices: position.count, levels };
}

const digest = async (text: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((n) => n.toString(16).padStart(2, "0")).join("");

/** モデル内のメッシュを、読み込んだ順に並べた結果を返す */
export async function buildLod(file: ProjectFile, siblings: ProjectFile[], ratios: number[]): Promise<MeshLod[]> {
  const key = `${VERSION}:${file.name.split(".").pop()!.toLowerCase()}:${ratios.join()}:${await digest(file.data!)}`;
  const saved = await database<MeshLod[] | undefined>("readonly", (s) => s.get(key)).catch(() => undefined);
  if (saved) return saved;
  await MeshoptSimplifier.ready;
  const { object } = await loadModel(file, siblings, new Set());
  const result: MeshLod[] = [];
  object.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    result.push(simplify(o.geometry, ratios));
    o.geometry.dispose();
    for (const m of [o.material].flat() as THREE.Material[]) {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
      m.dispose();
    }
  });
  await database("readwrite", (s) => s.put(result, key)).catch(() => {});
  return result;
}
