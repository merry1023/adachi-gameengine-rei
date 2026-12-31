// UIの編集タブ。部品の一覧はオブジェクト一覧の場所、設定はインスペクタの場所に出す
import { mediaType, type ProjectFile } from "../core/files";
import { ACTIONS, allowed, centerOf, containerOf, cornersOf, descendants, newLayer, newNode, NODE_TYPES, parseUi, uiName,
  type Layer, type NodeType, type Size, type UiDoc, type UiNode } from "../core/ui";
import { renderLayer } from "../runtime/ui";
import { button, h } from "./dom";
import { listenAll } from "./windows";

let clipboard: UiNode[] = [];
type Point = { x: number; y: number };

export function createUiView(file: ProjectFile, o: { files(): ProjectFile[]; screen(): Size; save(): void }) {
  const stage = h("div", { className: "stage ui-stage", tabIndex: 0 });
  const bar = h("div", { className: "toolbar" });
  const element = h("div", { className: "preview" }, bar, stage);
  const list = h("div", { className: "ui-list" });
  const props = h("div", { className: "ui-props" });
  let doc: UiDoc;
  try {
    doc = parseUi(file.code);
  } catch {
    stage.append(h("p", { className: "note" }, "このUIファイルは読み込めませんでした(内容は変更しません)。"));
    return { element, panels: { list, props }, focus() {}, destroy: () => element.remove() };
  }

  let layerId = doc.layers[doc.layers.length - 1].id;
  let selected: string[] = [];
  const past: string[] = [], future: string[] = [];
  let message = "";
  const layer = () => doc.layers.find((l) => l.id === layerId) ?? doc.layers[0];
  const chosen = () => layer().nodes.filter((n) => selected.includes(n.id));
  /** 親も選ばれている子は、親と一緒に動くので除く */
  const movable = () => chosen().filter((n) => {
    for (let p = n.parent; p; p = layer().nodes.find((x) => x.id === p)?.parent) if (selected.includes(p)) return false;
    return true;
  });

  const persist = () => {
    file.code = JSON.stringify(doc);
    o.save();
  };
  const record = (state = JSON.stringify(doc)) => {
    past.push(state);
    if (past.length > 100) past.shift();
    future.length = 0;
  };
  const commit = (change: () => void) => { record(); change(); persist(); render(); };
  const travel = (from: string[], to: string[]) => {
    const state = from.pop();
    if (!state) return;
    to.push(JSON.stringify(doc));
    doc = JSON.parse(state);
    persist();
    render();
  };

  /** レイヤーの部品を書き換える。重なる場合は変えずにfalse */
  const attempt = (changes: Map<string, Partial<UiNode>>) => {
    const before = layer();
    const after: Layer = { ...before, nodes: before.nodes.map((n) => ({ ...n, ...changes.get(n.id) })) };
    if (!allowed(before, after, o.screen())) return false;
    for (const n of before.nodes) Object.assign(n, changes.get(n.id));
    return true;
  };
  const edit = (changes: Map<string, Partial<UiNode>>) => {
    const state = JSON.stringify(doc);
    if (attempt(changes)) { record(state); persist(); message = ""; }
    else message = "他の部品と重なるため変更できません(重ねるには別のレイヤーを使います)";
    render();
  };

  // 画面の表示
  let scale = 0.5;
  const canvas = h("div", { className: "ui-canvas" });
  const marks = h("div", { className: "ui-marks" });
  const marquee = h("div", { className: "marquee", hidden: true });
  stage.append(canvas, marks, marquee);
  const offset = () => {
    const s = o.screen();
    return { x: (stage.clientWidth - s.width * scale) / 2, y: (stage.clientHeight - s.height * scale) / 2 };
  };
  /** 画面上の座標(ステージ基準)での部品の四隅 */
  const stageCorners = (l: Layer, n: UiNode): Point[] => {
    let points = cornersOf(n, containerOf(l, n, o.screen()));
    for (let p = l.nodes.find((x) => x.id === n.parent); p; p = l.nodes.find((x) => x.id === p!.parent)) {
      const c = centerOf(p, containerOf(l, p, o.screen())), a = (p.rot * Math.PI) / 180;
      points = points.map((q) => {
        const x = q.x - p!.w / 2, y = q.y - p!.h / 2;
        return { x: c.x + x * Math.cos(a) - y * Math.sin(a), y: c.y + x * Math.sin(a) + y * Math.cos(a) };
      });
    }
    const at = offset();
    return points.map((q) => ({ x: at.x + q.x * scale, y: at.y + q.y * scale }));
  };

  function draw() {
    const s = o.screen();
    if (!stage.clientWidth) return;
    scale = Math.max(0.05, Math.min((stage.clientWidth - 32) / s.width, (stage.clientHeight - 32) / s.height));
    const at = offset();
    Object.assign(canvas.style, { left: `${at.x}px`, top: `${at.y}px`, width: `${s.width}px`, height: `${s.height}px`, transform: `scale(${scale})` });
    canvas.replaceChildren(...doc.layers.filter((l) => !l.hidden || l.id === layerId).map((l) => renderLayer(l, s, o.files())));
    marks.replaceChildren(...chosen().map((n) => {
      const [a, b, c, d] = stageCorners(layer(), n);
      const outline = h("div", { className: "ui-outline" });
      Object.assign(outline.style, {
        left: `${a.x}px`, top: `${a.y}px`, width: `${Math.hypot(b.x - a.x, b.y - a.y)}px`, height: `${Math.hypot(d.x - a.x, d.y - a.y)}px`,
        transform: `rotate(${Math.atan2(b.y - a.y, b.x - a.x)}rad)`,
      });
      if (selected.length > 1) return outline;
      const handle = h("div", { className: "ui-handle", title: "ドラッグで大きさを変更" });
      handle.style.left = `${c.x}px`;
      handle.style.top = `${c.y}px`;
      handle.onpointerdown = (e) => start(e, "resize");
      const group = h("div", {}, outline, handle);
      return group;
    }));
  }

  // 移動・拡大縮小・回転(G・S・Rとドラッグ)
  interface Op { kind: "g" | "s" | "r" | "resize"; from: Point; before: string; nodes: UiNode[]; axis?: "x" | "y"; typed: string; drag: boolean; moved: boolean }
  let op: Op | undefined;
  let blocked = false; // 直前の変形が重なりで止まった
  let mouse: Point = { x: 0, y: 0 };
  const local = (e: { clientX: number; clientY: number }) => {
    const r = stage.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  function begin(kind: Op["kind"], drag: boolean) {
    const nodes = movable();
    if (!nodes.length) return;
    blocked = false;
    op = { kind, from: mouse, before: JSON.stringify(doc), nodes: structuredClone(nodes), typed: "", drag, moved: false };
    status();
  }
  function start(e: PointerEvent, kind: Op["kind"]) {
    e.preventDefault();
    e.stopPropagation();
    stage.focus();
    stage.setPointerCapture(e.pointerId);
    mouse = local(e);
    begin(kind, true);
  }
  function apply(snap: boolean) {
    if (!op) return;
    const { kind, from, nodes, axis } = op;
    const n = Number.parseFloat(op.typed);
    const number = Number.isFinite(n) ? n : undefined;
    const dx = axis === "y" ? 0 : (mouse.x - from.x) / scale, dy = axis === "x" ? 0 : (mouse.y - from.y) / scale;
    const first = nodes[0], container = containerOf(layer(), first, o.screen());
    const center = stageCorners(JSON.parse(op.before).layers.find((l: Layer) => l.id === layerId), first);
    const pivot = { x: (center[0].x + center[2].x) / 2, y: (center[0].y + center[2].y) / 2 };
    const change = (node: UiNode): Partial<UiNode> => {
      if (kind === "g") {
        let x = Math.round(node.x + (number !== undefined && axis === "x" ? number : number !== undefined && axis === "y" ? 0 : dx));
        let y = Math.round(node.y + (number !== undefined && axis === "y" ? number : number !== undefined && axis === "x" ? 0 : dy));
        if (snap && number === undefined && nodes.length === 1) {
          // 親(画面)の端と中央に吸着
          const c = centerOf({ ...node, x, y }, container), near = 8 / scale;
          for (const goal of [node.w / 2, container.width / 2, container.width - node.w / 2]) if (axis !== "y" && Math.abs(c.x - goal) < near) x += goal - c.x;
          for (const goal of [node.h / 2, container.height / 2, container.height - node.h / 2]) if (axis !== "x" && Math.abs(c.y - goal) < near) y += goal - c.y;
        }
        return { x, y };
      }
      if (kind === "r") {
        const angle = (p: Point) => (Math.atan2(p.y - pivot.y, p.x - pivot.x) * 180) / Math.PI;
        let turn = number ?? angle(mouse) - angle(from);
        if (number === undefined && snap) turn = Math.round((node.rot + turn) / 5) * 5 - node.rot;
        return { rot: Math.round(node.rot + turn) };
      }
      const size = (value: number) => Math.max(4, Math.round(value));
      if (kind === "resize") {
        // 左上を動かさずに右下を引く
        const a = (-node.rot * Math.PI) / 180, mx = (mouse.x - from.x) / scale, my = (mouse.y - from.y) / scale;
        const w = size(node.w + mx * Math.cos(a) - my * Math.sin(a)), ht = size(node.h + mx * Math.sin(a) + my * Math.cos(a));
        const gw = w - node.w, gh = ht - node.h, b = -a;
        return { w, h: ht, x: node.x + (gw * Math.cos(b) - gh * Math.sin(b)) / 2, y: node.y + (gw * Math.sin(b) + gh * Math.cos(b)) / 2 };
      }
      const distance = (p: Point) => Math.hypot(p.x - pivot.x, p.y - pivot.y);
      const factor = number ?? distance(mouse) / Math.max(distance(from), 1);
      return { w: size(node.w * (axis === "y" ? 1 : factor)), h: size(node.h * (axis === "x" ? 1 : factor)) };
    };
    const full = new Map(nodes.map((x) => [x.id, change(x)]));
    // ぶつかる場合は、片方の軸だけでも動かす
    const fits = attempt(full);
    blocked = !fits;
    if (!fits && kind === "g") for (const key of ["x", "y"] as const) attempt(new Map(nodes.map((x) => [x.id, { [key]: full.get(x.id)![key] }])));
    op.moved = true;
    draw();
    status();
  }
  function finish(ok: boolean) {
    if (!op) return;
    const { before, moved } = op;
    op = undefined;
    if (!ok) doc = JSON.parse(before);
    else if (moved && JSON.stringify(doc) !== before) { record(before); persist(); }
    render();
  }

  stage.onpointerdown = (e) => {
    if (op && !op.drag) { e.preventDefault(); return finish(e.button === 0); }
    if (e.button !== 0) return;
    stage.focus();
    mouse = local(e);
    // 選択中のレイヤーの、手前の部品から調べる
    const hit = [...layer().nodes].reverse().sort((a, b) => depth(b) - depth(a)).find((n) => contains(stageCorners(layer(), n), mouse));
    if (hit) {
      if (e.shiftKey) selected = selected.includes(hit.id) ? selected.filter((id) => id !== hit.id) : [...selected, hit.id];
      else if (!selected.includes(hit.id)) selected = [hit.id];
      render();
      if (!e.shiftKey) start(e, "g");
    } else {
      if (!e.shiftKey) selected = [];
      render();
      stage.setPointerCapture(e.pointerId);
      const from = mouse;
      const move = (ev: PointerEvent) => {
        const p = local(ev);
        marquee.hidden = false;
        Object.assign(marquee.style, { left: `${Math.min(p.x, from.x)}px`, top: `${Math.min(p.y, from.y)}px`, width: `${Math.abs(p.x - from.x)}px`, height: `${Math.abs(p.y - from.y)}px` });
      };
      const up = (ev: Event) => {
        stage.removeEventListener("pointermove", move);
        stage.removeEventListener("lostpointercapture", up);
        if (marquee.hidden) return;
        marquee.hidden = true;
        const p = local(ev as PointerEvent);
        const inside = layer().nodes.filter((n) => stageCorners(layer(), n).every((q) =>
          q.x >= Math.min(p.x, from.x) && q.x <= Math.max(p.x, from.x) && q.y >= Math.min(p.y, from.y) && q.y <= Math.max(p.y, from.y)));
        selected = [...new Set([...selected, ...inside.map((n) => n.id)])];
        render();
      };
      stage.addEventListener("pointermove", move);
      stage.addEventListener("lostpointercapture", up);
    }
  };
  const depth = (n: UiNode): number => (n.parent ? 1 + depth(layer().nodes.find((x) => x.id === n.parent)!) : 0);
  const contains = (poly: Point[], p: Point) => {
    const sides = poly.map((a, i) => { const b = poly[(i + 1) % 4]; return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x); });
    return sides.every((s) => s >= 0) || sides.every((s) => s <= 0);
  };
  stage.onpointermove = (e) => {
    mouse = local(e);
    if (op && (!op.drag || Math.hypot(mouse.x - op.from.x, mouse.y - op.from.y) > 3 || op.moved)) apply(!e.ctrlKey);
  };
  stage.onpointerup = () => { if (op?.drag) finish(true); };
  stage.oncontextmenu = () => finish(false);

  // 操作
  const freeSpot = (n: UiNode) => {
    const s = o.screen(), target = layer();
    for (let y = 0; y <= s.height; y += 40) for (let x = 0; x <= s.width; x += 40) for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const moved = { ...n, x: n.x + sx * x, y: n.y + sy * y };
      const c = n.parent ? containerOf(target, n, s) : s, p = centerOf(moved, c);
      if (p.x < 0 || p.y < 0 || p.x > c.width || p.y > c.height) continue;
      if (allowed(target, { ...target, nodes: [...target.nodes, moved] }, s)) return moved;
    }
  };
  const uniqueNodeName = (base: string) => {
    const names = new Set(doc.layers.flatMap((l) => l.nodes.map((n) => n.name)));
    let name = base;
    for (let i = 2; names.has(name); i++) name = `${base} ${i}`;
    return name;
  };
  const insert = (sources: UiNode[]) => {
    const state = JSON.stringify(doc);
    const ids = new Map(sources.map((n) => [n.id, crypto.randomUUID()]));
    const added: string[] = [];
    for (const source of sources) {
      const parent = source.parent && (ids.get(source.parent) ?? (layer().nodes.some((n) => n.id === source.parent) ? source.parent : undefined));
      let n: UiNode = { ...structuredClone(source), id: ids.get(source.id)!, parent, name: uniqueNodeName(source.name) };
      // 一緒にコピーした親の中の子は、同じ位置のまま
      if (!(source.parent && ids.has(source.parent))) {
        const spot = freeSpot(n);
        if (!spot) { message = "空いている場所がありません。レイヤーを追加してください"; continue; }
        n = spot;
        added.push(n.id);
      }
      layer().nodes.push(n);
    }
    if (added.length) { record(state); selected = added; message = ""; persist(); }
    render();
  };
  const copy = () => {
    const ids = descendants(layer(), new Set(selected));
    clipboard = structuredClone(layer().nodes.filter((n) => ids.has(n.id)));
  };
  const remove = () => selected.length && commit(() => {
    const ids = descendants(layer(), new Set(selected));
    layer().nodes = layer().nodes.filter((n) => !ids.has(n.id));
    selected = [];
  });
  const align = (axis: "x" | "y", at: 0 | 0.5 | 1) => {
    const nodes = movable();
    if (!nodes.length) return;
    const size = axis === "x" ? "width" : "height";
    const boxes = nodes.map((n) => {
      const c = containerOf(layer(), n, o.screen()), values = cornersOf(n, c).map((p) => p[axis]);
      return { n, c, min: Math.min(...values), max: Math.max(...values) };
    });
    // 1個なら親(画面)に、複数なら選択範囲にそろえる
    const min = nodes.length === 1 ? 0 : Math.min(...boxes.map((b) => b.min));
    const max = nodes.length === 1 ? boxes[0].c[size] : Math.max(...boxes.map((b) => b.max));
    edit(new Map(boxes.map((b) => [b.n.id, { [axis]: Math.round(b.n[axis] + min + (max - min) * at - (b.min + (b.max - b.min) * at)) }])));
  };

  const off = listenAll("keydown", (e) => {
    const t = e.target as HTMLElement;
    if (element.hidden || e.view !== element.ownerDocument.defaultView && !list.contains(t) && !props.contains(t)) return;
    if (t.matches("input, textarea, select") || t.ownerDocument.querySelector("dialog[open]")) return;
    const mod = e.ctrlKey || e.metaKey;
    if (op) {
      if (e.code === "Enter") finish(true);
      else if (e.code === "Escape") finish(false);
      else if (e.code === "KeyX" || e.code === "KeyY") { const axis = e.code === "KeyX" ? "x" : "y"; op.axis = op.axis === axis ? undefined : axis; doc = JSON.parse(op.before); apply(false); }
      else if (/^[\d.-]$/.test(e.key) || e.key === "Backspace") {
        op.typed = e.key === "Backspace" ? op.typed.slice(0, -1) : op.typed + e.key;
        doc = JSON.parse(op.before);
        apply(false);
      }
    } else if (mod && e.code === "KeyZ") travel(e.shiftKey ? future : past, e.shiftKey ? past : future);
    else if (mod && e.code === "KeyY") travel(future, past);
    else if (mod && e.code === "KeyC") copy();
    else if (mod && e.code === "KeyV") insert(clipboard);
    else if (mod && e.code === "KeyD") { const keep = clipboard; copy(); insert(clipboard); clipboard = keep; }
    else if (mod) return;
    else if (e.code === "KeyG") begin("g", false);
    else if (e.code === "KeyS") begin("s", false);
    else if (e.code === "KeyR") begin("r", false);
    else if (e.code === "Delete" || e.code === "Backspace") remove();
    else if (e.code.startsWith("Arrow") && selected.length) {
      const step = e.shiftKey ? 10 : 1;
      const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code]!;
      edit(new Map(movable().map((n) => [n.id, { x: n.x + dx * step, y: n.y + dy * step }])));
    } else return;
    e.preventDefault();
  });

  // 一覧とインスペクタ
  const field = (label: string, input: HTMLElement) => h("label", {}, label, input);
  const textInput = (value: string, set: (v: string) => void) => h("input", { value, onchange: (e: Event) => set((e.target as HTMLInputElement).value) });
  const numberInput = (value: number, set: (v: number) => void, step = 1) => h("input", { type: "number", step: String(step), value: String(+value.toFixed(2)),
    onchange: (e: Event) => { const v = (e.target as HTMLInputElement).valueAsNumber; if (Number.isFinite(v)) set(v); else render(); } });
  const check = (label: string, checked: boolean, set: (v: boolean) => void) =>
    h("label", { className: "check" }, h("input", { type: "checkbox", checked, onchange: (e: Event) => set((e.target as HTMLInputElement).checked) }), label);
  const choice = (value: string, options: [string, string][], set: (v: string) => void) => {
    const select = h("select", {}, ...options.map(([v, label]) => h("option", { value: v }, label)));
    select.value = value;
    select.onchange = () => set(select.value);
    return select;
  };

  function renderList() {
    const tree = (l: Layer, parent?: string): HTMLElement[] => l.nodes.filter((n) => n.parent === parent).reverse().map((n) => {
      const b = button(n.name, () => {});
      b.onclick = (e) => {
        if (l.id !== layerId) { layerId = l.id; selected = []; }
        selected = e.shiftKey ? [...new Set([...selected, n.id])] : [n.id];
        render();
      };
      b.ariaPressed = String(selected.includes(n.id));
      return h("li", {}, b, h("ul", { className: "children" }, ...tree(l, n.id)));
    });
    list.replaceChildren(
      button("＋ レイヤー", () => commit(() => { const l = newLayer(`レイヤー${doc.layers.length + 1}`); doc.layers.push(l); layerId = l.id; selected = []; }), "primary"),
      // 上にあるほど手前
      ...[...doc.layers].reverse().map((l) => {
        const head = button(`${l.hidden ? "🚫 " : ""}${l.pause ? "⏸ " : ""}${l.name}`, () => { layerId = l.id; selected = []; render(); });
        head.className = "ui-layer";
        head.ariaPressed = String(l.id === layer().id);
        return h("div", {}, head, h("ul", {}, ...tree(l)));
      }));
  }

  function renderProps() {
    const s = o.screen(), nodes = chosen();
    if (!nodes.length) {
      const l = layer(), i = doc.layers.indexOf(l);
      const swap = (j: number) => commit(() => { [doc.layers[i], doc.layers[j]] = [doc.layers[j], doc.layers[i]]; });
      const front = button("手前へ", () => swap(i + 1)), back = button("奥へ", () => swap(i - 1));
      front.disabled = i === doc.layers.length - 1;
      back.disabled = i === 0;
      const drop = button("レイヤーを削除", () => commit(() => { doc.layers.splice(i, 1); layerId = doc.layers[Math.max(0, i - 1)].id; }), "danger");
      drop.disabled = doc.layers.length === 1;
      return props.replaceChildren(h("h3", {}, `UI「${uiName(file)}」`),
        field("表示順(大きいほど手前)", numberInput(doc.order, (v) => commit(() => { doc.order = v; }))),
        check("開始時は隠す", doc.startHidden, (v) => commit(() => { doc.startHidden = v; })),
        check("どんな画面の比率でも自然に配置する", doc.fit, (v) => commit(() => { doc.fit = v; })),
        h("p", { className: "note" }, "再生中の画面に合わせて、端の部品は端に寄せ、画面いっぱいの部品は伸ばします。"),
        h("h3", {}, "レイヤー"),
        field("名前", textInput(l.name, (v) => commit(() => { l.name = v.trim() || l.name; }))),
        check("表示中はゲームを一時停止", l.pause, (v) => commit(() => { l.pause = v; })),
        check("開始時はこのレイヤーを隠す", l.hidden, (v) => commit(() => { l.hidden = v; })),
        h("div", { className: "row" }, front, back), drop);
    }
    const actions = h("div", { className: "row" }, button("複製", () => insert(structuredClone(layer().nodes.filter((n) => descendants(layer(), new Set(selected)).has(n.id))))), button("削除", remove, "danger"));
    if (nodes.length > 1) return props.replaceChildren(h("h3", {}, `${nodes.length}個を選択中`), actions);
    const n = nodes[0], l = layer();
    const set = (change: Partial<UiNode>) => edit(new Map([[n.id, change]]));
    const num = (label: string, key: "x" | "y" | "w" | "h" | "rot" | "strokeWidth" | "radius" | "size" | "value" | "max", min = -100000) =>
      field(label, numberInput(n[key], (v) => set({ [key]: Math.max(min, v) })));
    const colorInput = (label: string, key: "fill" | "color" | "stroke") => h("label", {}, label,
      h("span", { className: "row" }, h("input", { type: "color", value: n[key] || "#000000", onchange: (e: Event) => set({ [key]: (e.target as HTMLInputElement).value }) }),
        ...(key === "fill" ? [check("透明", !n.fill, (v) => set({ fill: v ? "" : "#1e293b" }))] : [])));
    const anchors: [string, string][] = [0, 0.5, 1].flatMap((ay, j) => [0, 0.5, 1].map((ax, i): [string, string] =>
      [`${ax},${ay}`, ["左上", "上中央", "右上", "左中央", "中央", "右中央", "左下", "下中央", "右下"][j * 3 + i]]));
    const inside = descendants(l, new Set([n.id]));
    const uis: [string, string][] = [["", "(選んでください)"], ...o.files().filter((f) => f.kind === "ui").map((f): [string, string] => [f.id, uiName(f)])];
    const id = h("input", { value: n.id, readOnly: true, onclick: (e: Event) => (e.target as HTMLInputElement).select() });
    const texty = n.type === "text" || n.type === "button" || n.type === "input";
    props.replaceChildren(h("h3", {}, NODE_TYPES[n.type]),
      field("名前", textInput(n.name, (v) => commit(() => { const next = v.trim(); if (next && next !== n.name) n.name = uniqueNodeName(next); }))),
      field("ID", id),
      field("親(入れ子)", choice(n.parent ?? "", [["", "なし(画面)"], ...l.nodes.filter((x) => !inside.has(x.id)).map((x): [string, string] => [x.id, x.name])], (parent) => {
        // 親を変えても見た目の位置がなるべく変わらないようにする
        const at = stageCorners(l, n), o0 = offset();
        const world = { x: ((at[0].x + at[2].x) / 2 - o0.x) / scale, y: ((at[0].y + at[2].y) / 2 - o0.y) / scale };
        const p = l.nodes.find((x) => x.id === parent);
        let origin = { x: 0, y: 0 };
        if (p) { const c = stageCorners(l, p); origin = { x: (c[0].x - o0.x) / scale, y: (c[0].y - o0.y) / scale }; }
        const box = p ? { width: p.w, height: p.h } : s;
        set({ parent: parent || undefined, x: Math.round(world.x - origin.x - n.ax * box.width), y: Math.round(world.y - origin.y - n.ay * box.height) });
      })),
      field("基準点", choice(`${n.ax},${n.ay}`, anchors, (v) => {
        const [ax, ay] = v.split(",").map(Number), c = containerOf(l, n, s), p = centerOf(n, c);
        set({ ax, ay, x: p.x - ax * c.width, y: p.y - ay * c.height });
      })),
      h("div", { className: "pair" }, num("X", "x"), num("Y", "y"), num("幅", "w", 4), num("高さ", "h", 4)),
      num("回転(度)", "rot"),
      ...(n.type === "input" ? [field("案内の文字(空のとき)", textInput(n.placeholder, (v) => set({ placeholder: v }))),
        check("複数行", n.multiline, (v) => set({ multiline: v })),
        field("最大文字数(0は無制限)", numberInput(n.maxLength, (v) => set({ maxLength: Math.max(0, Math.round(v)) }))),
        field("変数名(入力内容を入れる)", textInput(n.variable, (v) => set({ variable: v.trim() })))] : []),
      ...(texty ? [field(n.type === "input" ? "最初から入っている文字" : "文字({変数名}で値を表示)", h("textarea", { value: n.text, rows: 2, onchange: (e: Event) => set({ text: (e.target as HTMLTextAreaElement).value }) })),
        num("文字の大きさ", "size", 1), colorInput("文字の色", "color"), check("太字", n.bold, (v) => set({ bold: v })),
        field("揃え", choice(n.align, [["left", "左"], ["center", "中央"], ["right", "右"]], (v) => set({ align: v as UiNode["align"] })))] : []),
      ...(n.type === "image" ? [field("画像", choice(n.asset ?? "", [["", "(選んでください)"], ...o.files().filter((f) => mediaType(f) === "image").map((f): [string, string] => [f.id, f.name])], (v) => set({ asset: v || undefined })))] : []),
      ...(n.type === "gauge" ? [field("変数名", textInput(n.variable, (v) => set({ variable: v.trim() }))), num("現在値", "value"), num("最大値", "max")] : []),
      ...(n.type !== "text" ? [colorInput(n.type === "gauge" ? "ゲージの色" : "塗りの色", "fill"), colorInput("線の色", "stroke"), num("線の太さ", "strokeWidth", 0)]
        : [colorInput("縁取りの色", "stroke"), num("縁取りの太さ", "strokeWidth", 0)]),
      ...(n.type !== "text" && n.type !== "circle" ? [num("角の丸み", "radius", 0)] : []),
      field("不透明度(0〜1)", numberInput(n.opacity, (v) => set({ opacity: Math.max(0, Math.min(1, v)) }), 0.1)),
      ...(n.type === "button" ? [field("押したとき", choice(n.action, Object.entries(ACTIONS) as [string, string][], (v) => set({ action: v as UiNode["action"] }))),
        ...(["change", "show", "close"].includes(n.action) ? [field(n.action === "close" ? "閉じるUI(未選択はこのUI)" : "対象のUI", choice(n.target, uis, (v) => set({ target: v })))] : [])] : []),
      actions);
  }

  const status = () => {
    const note = bar.querySelector("[role=status]");
    if (note) note.textContent = op ? `${{ g: "移動", s: "拡大縮小", r: "回転", resize: "大きさ" }[op.kind]} ${op.axis?.toUpperCase() ?? ""} ${op.typed}(Enter・クリックで確定 / Escで取消)${blocked ? " ※他の部品と重なるため、ここまでです" : ""}` : message;
  };
  function renderBar() {
    const add = h("select", { ariaLabel: "部品を追加" }, h("option", { value: "" }, "＋ 部品を追加"), ...Object.entries(NODE_TYPES).map(([value, label]) => h("option", { value }, label)));
    add.onchange = () => { const type = add.value as NodeType; insert([newNode(type, NODE_TYPES[type])]); stage.focus(); };
    const tools = ([["左", "x", 0], ["左右中央", "x", 0.5], ["右", "x", 1], ["上", "y", 0], ["上下中央", "y", 0.5], ["下", "y", 1]] as const)
      .map(([label, axis, at]) => { const b = button(label, () => align(axis, at)); b.disabled = !selected.length; b.title = `${label}にそろえる`; return b; });
    bar.replaceChildren(add, ...tools, h("span", { role: "status" }));
    status();
  }
  function render() {
    selected = selected.filter((id) => layer().nodes.some((n) => n.id === id));
    layerId = layer().id;
    renderBar();
    renderList();
    renderProps();
    draw();
  }
  const observer = new ResizeObserver(() => draw());
  observer.observe(stage);
  render();

  return {
    element,
    panels: { list, props },
    focus: () => stage.focus(),
    show: () => render(),
    hide: () => finish(false),
    destroy() { off(); observer.disconnect(); element.remove(); },
  };
}
