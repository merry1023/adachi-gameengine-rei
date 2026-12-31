// UIの描画(エディタと再生で共通)と、ゲーム中のUI操作
import type { ProjectFile } from "../core/files";
import { parseUi, uiName, type Layer, type Size, type UiDoc, type UiNode } from "../core/ui";

const el = (style: Partial<CSSStyleDeclaration>, tag = "div") => {
  const e = document.createElement(tag);
  Object.assign(e.style, style);
  return e;
};

export function renderNode(n: UiNode, c: Size, files: ProjectFile[], vars: Record<string, unknown> = {}) {
  const button = n.type === "button";
  const box = el({
    position: "absolute", boxSizing: "border-box", left: `${n.ax * c.width + n.x - n.w / 2}px`, top: `${n.ay * c.height + n.y - n.h / 2}px`,
    width: `${n.w}px`, height: `${n.h}px`, transform: `rotate(${n.rot}deg)`, opacity: String(n.opacity), margin: "0", padding: "0",
  }, button ? "button" : "div");
  const face = el({
    position: "absolute", inset: "0", boxSizing: "border-box", overflow: "hidden", background: n.type === "gauge" ? "#0008" : n.fill || "transparent",
    border: n.strokeWidth && n.type !== "text" ? `${n.strokeWidth}px solid ${n.stroke}` : "none",
    borderRadius: n.type === "circle" ? "50%" : `${n.radius}px`,
  });
  box.append(face);
  Object.assign(box.style, button ? { border: "none", background: "none", cursor: "pointer" } : {});
  if (n.type === "gauge") {
    const bar = el({ height: "100%", background: n.fill });
    bar.dataset.bar = "";
    face.append(bar);
  }
  if (n.type === "image") {
    const data = files.find((f) => f.id === n.asset)?.data;
    if (data) {
      const img = el({ width: "100%", height: "100%", objectFit: "contain", display: "block" }, "img") as HTMLImageElement;
      img.src = data;
      img.draggable = false;
      face.append(img);
    } else face.style.background = "repeating-linear-gradient(45deg,#f0f4 0 10px,#0004 10px 20px)";
  }
  if (n.type === "text" || button) {
    const label = el({
      position: "absolute", inset: "0", display: "flex", alignItems: "center", whiteSpace: "pre-wrap", overflow: "hidden",
      justifyContent: n.align === "left" ? "flex-start" : n.align === "right" ? "flex-end" : "center", textAlign: n.align,
      color: n.color, fontSize: `${n.size}px`, fontWeight: n.bold ? "700" : "400", fontFamily: "system-ui, sans-serif", lineHeight: "1.25",
    });
    if (n.type === "text" && n.strokeWidth) Object.assign(label.style, { webkitTextStroke: `${n.strokeWidth * 2}px ${n.stroke}`, paintOrder: "stroke fill" });
    label.dataset.label = "";
    box.append(label);
  }
  update(box, n, vars);
  return box;
}

/** 変数の値を文字とゲージに反映する */
function update(box: HTMLElement, n: UiNode, vars: Record<string, unknown>) {
  const label = box.querySelector<HTMLElement>(":scope > [data-label]");
  if (label) {
    const text = n.text.replace(/\{([^{}]+)\}/g, (all, key) => (Object.hasOwn(vars, key) ? String(vars[key]) : all));
    if (label.textContent !== text) label.textContent = text;
  }
  const bar = box.querySelector<HTMLElement>(":scope > div > [data-bar]");
  if (bar) {
    const value = n.variable && Object.hasOwn(vars, n.variable) ? Number(vars[n.variable]) : n.value;
    bar.style.width = `${Math.max(0, Math.min(1, value / (n.max || 1) || 0)) * 100}%`;
  }
}

export function renderLayer(layer: Layer, screen: Size, files: ProjectFile[], made?: (n: UiNode, box: HTMLElement) => void, vars = {}) {
  const root = el({ position: "absolute", left: "0", top: "0", width: `${screen.width}px`, height: `${screen.height}px`, pointerEvents: "none" });
  const add = (parent: HTMLElement, id: string | undefined, c: Size) => {
    for (const n of layer.nodes.filter((x) => x.parent === id)) {
      const box = renderNode(n, c, files, vars);
      box.style.pointerEvents = n.type === "button" ? "auto" : "none";
      made?.(n, box);
      parent.append(box);
      add(box, n.id, { width: n.w, height: n.h });
    }
  };
  add(root, undefined, screen);
  return root;
}

const PROPS: Record<string, keyof UiNode | "visible"> = { text: "text", value: "value", max: "max", visible: "visible", color: "color", fill: "fill" };

interface Screen { id: string; name: string; doc: UiDoc; hidden: Set<string> }

export function createGameUi(data: { files: ProjectFile[]; screen: Size; attached: string[] }, vars: Record<string, unknown>,
  actions: { restart(): void; error(text: string): void }) {
  const docs: Screen[] = data.files.filter((f) => f.kind === "ui").flatMap((f) => {
    try {
      const doc = parseUi(f.code);
      return [{ id: f.id, name: uiName(f), doc, hidden: new Set(doc.layers.filter((l) => l.hidden).map((l) => l.id)) }];
    } catch (e) {
      actions.error(`${f.name}: ${e}`);
      return [];
    }
  });
  let shown = new Set(docs.filter((d) => data.attached.includes(d.id) && !d.doc.startHidden).map((d) => d.id));
  const history: Set<string>[] = [];
  const clicks = new Map<string, (() => unknown)[]>();
  const hiddenNodes = new Set<string>();
  const nodes = new Map<string, { n: UiNode; box: HTMLElement }>();
  let dirty = true;

  const root = el({ position: "fixed", left: "0", top: "0", width: `${data.screen.width}px`, height: `${data.screen.height}px`, transformOrigin: "0 0", pointerEvents: "none", overflow: "hidden" });
  document.body.append(root);

  const screen = (ref: unknown) => {
    const d = docs.find((x) => x.id === ref) ?? docs.find((x) => x.name === ref);
    if (!d) throw new Error(`UI「${ref}」がありません`);
    return d;
  };
  /** "画面/レイヤー" や "画面/部品"。名前でもIDでもよい */
  const split = (ref: unknown) => {
    const text = String(ref), at = text.indexOf("/");
    return [screen(text.slice(0, at)), text.slice(at + 1)] as const;
  };
  const layer = (ref: unknown) => {
    const [d, key] = split(ref);
    const l = d.doc.layers.find((x) => x.id === key) ?? d.doc.layers.find((x) => x.name === key);
    if (!l) throw new Error(`レイヤー「${ref}」がありません`);
    return [d, l] as const;
  };
  const node = (ref: unknown) => {
    const [d, key] = split(ref);
    const all = d.doc.layers.flatMap((l) => l.nodes);
    const n = all.find((x) => x.id === key) ?? all.find((x) => x.name === key);
    if (!n) throw new Error(`部品「${ref}」がありません`);
    return n;
  };
  const remember = () => { history.push(new Set(shown)); if (history.length > 50) history.shift(); };

  const api = {
    /** 表示中のUIを消して、これだけを出す */
    change(ref: unknown) { const d = screen(ref); remember(); shown = new Set([d.id]); dirty = true; },
    show(ref: unknown) { shown.add(screen(ref).id); dirty = true; },
    close(ref: unknown) { shown.delete(screen(ref).id); dirty = true; },
    back() { const previous = history.pop(); if (previous) { shown = previous; dirty = true; } },
    showLayer(ref: unknown) { const [d, l] = layer(ref); d.hidden.delete(l.id); dirty = true; },
    hideLayer(ref: unknown) { const [d, l] = layer(ref); d.hidden.add(l.id); dirty = true; },
    /** 数が大きいUIほど手前 */
    setOrder(ref: unknown, order: number) { screen(ref).doc.order = Number(order) || 0; dirty = true; },
    /** 0が一番奥 */
    setLayerOrder(ref: unknown, index: number) {
      const [d, l] = layer(ref);
      d.doc.layers.splice(d.doc.layers.indexOf(l), 1);
      d.doc.layers.splice(Math.max(0, Math.round(Number(index) || 0)), 0, l);
      dirty = true;
    },
    set(ref: unknown, prop: string, value: unknown) {
      const n = node(ref), key = PROPS[prop];
      if (!key) throw new Error(`変更できない項目です: ${prop}`);
      if (key === "visible") hiddenNodes[value ? "delete" : "add"](n.id);
      else (n as any)[key] = key === "value" || key === "max" ? Number(value) || 0 : String(value);
      dirty = true;
    },
    get(ref: unknown, prop: string) {
      const n = node(ref);
      return prop === "visible" ? !hiddenNodes.has(n.id) : (n as any)[PROPS[prop]];
    },
    onClick(ref: unknown, fn: () => unknown) {
      const id = node(ref).id;
      clicks.set(id, [...(clicks.get(id) ?? []), fn]);
    },
  };

  const click = (d: Screen, n: UiNode) => {
    try {
      for (const fn of clicks.get(n.id) ?? []) (fn() as Promise<unknown> | undefined)?.catch?.((e) => actions.error(`${n.name}: ${e}`));
      if (n.action === "change") api.change(n.target);
      else if (n.action === "show") api.show(n.target);
      else if (n.action === "close") api.close(n.target || d.id);
      else if (n.action === "back") api.back();
      else if (n.action === "restart") actions.restart();
    } catch (e) {
      actions.error(`${n.name}: ${e}`);
    }
  };

  const visible = () => docs.filter((d) => shown.has(d.id)).sort((a, b) => a.doc.order - b.doc.order);
  function draw() {
    dirty = false;
    nodes.clear();
    root.replaceChildren(...visible().flatMap((d) => d.doc.layers.filter((l) => !d.hidden.has(l.id)).map((l) =>
      renderLayer(l, data.screen, data.files, (n, box) => {
        nodes.set(n.id, { n, box });
        if (hiddenNodes.has(n.id)) box.style.display = "none";
        if (n.type === "button") {
          box.onmousedown = (e) => e.preventDefault(); // キー入力を奪わない
          box.onclick = () => click(d, n);
        }
      }, vars))));
  }

  return {
    api,
    paused: () => visible().some((d) => d.doc.layers.some((l) => l.pause && !d.hidden.has(l.id))),
    /** 毎フレーム呼ぶ */
    frame() {
      if (dirty) draw();
      else for (const { n, box } of nodes.values()) update(box, n, vars);
      root.style.transform = `scale(${innerWidth / data.screen.width}, ${innerHeight / data.screen.height})`;
    },
  };
}
