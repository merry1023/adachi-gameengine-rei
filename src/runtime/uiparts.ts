// UIの追加部品(チェックボックス・スライダー・図形・タッチ操作など)の描画と操作
import { choiceOf, isOn, numberOf, optionsOf, type UiNode } from "../core/ui";

type Vars = Record<string, unknown>;
/** ゲーム中の操作で使うもの。エディタの表示では使わない */
export interface PartActions {
  set(value: number | string | boolean): void; // 値を変えて onInput を呼ぶ
  click(): void; // onClick と「押したとき」の動作
  key(code: string, down: boolean): void; // キーを押している扱いにする
  volume(target: string, percent?: number): number; // 音量を読む・変える(0〜100)
}
interface Part {
  /** trueなら、塗りの色は背景ではなく部品の強調色として使う */
  accent?: boolean;
  /** 操作を受け付ける */
  touch?: boolean;
  build(box: HTMLElement, n: UiNode): void;
  sync?(box: HTMLElement, n: UiNode, vars: Vars): void;
  wire?(box: HTMLElement, n: UiNode, actions: PartActions): void;
}

const el = <K extends keyof HTMLElementTagNameMap = "div">(style: Partial<CSSStyleDeclaration>, tag?: K, part?: string) => {
  const e = document.createElement(tag ?? "div") as HTMLElementTagNameMap[K];
  Object.assign(e.style, style);
  if (part) e.dataset.part = part;
  return e;
};
const find = <T extends HTMLElement = HTMLElement>(box: HTMLElement, part: string) => box.querySelector<T>(`[data-part="${part}"]`)!;
const text = (n: UiNode): Partial<CSSStyleDeclaration> =>
  ({ color: n.color, fontSize: `${n.size}px`, fontWeight: n.bold ? "700" : "400", fontFamily: "system-ui, sans-serif" });
const cover: Partial<CSSStyleDeclaration> = { position: "absolute", inset: "0", boxSizing: "border-box" };
const center: Partial<CSSStyleDeclaration> = { display: "flex", alignItems: "center", justifyContent: "center" };
const setText = (e: HTMLElement, value: string) => { if (e.textContent !== value) e.textContent = value; };
const label = (n: UiNode, vars: Vars) => n.text.replace(/\{([^{}]+)\}/g, (all, key) => (Object.hasOwn(vars, key) ? String(vars[key]) : all));
const idle = (e: Element) => document.activeElement !== e;
/** ボタン類は、押してもキー操作を奪わない */
const keepFocus = (e: HTMLElement) => { e.onmousedown = (event) => event.preventDefault(); };
const control = (style: Partial<CSSStyleDeclaration>, type: string, part: string) => {
  const input = el({ margin: "0", cursor: "pointer", ...style }, "input", part);
  input.type = type;
  return input;
};

/** 横に並ぶ「名前 + 操作するもの」の行 */
const row = (n: UiNode, children: HTMLElement[]) => {
  const line = el({ ...cover, ...text(n), display: "flex", alignItems: "center", gap: "0.5em", padding: "0 4px", overflow: "hidden" }, "label");
  line.append(...children);
  return line;
};

const check: Part = {
  accent: true, touch: true,
  build(box, n) {
    box.append(row(n, [control({ width: "1.2em", height: "1.2em", accentColor: n.fill, flex: "none" }, "checkbox", "input"), el({}, "span", "label")]));
  },
  sync(box, n, vars) {
    find<HTMLInputElement>(box, "input").checked = isOn(n, vars);
    setText(find(box, "label"), label(n, vars));
  },
  wire(box, _n, a) {
    const input = find<HTMLInputElement>(box, "input");
    input.onchange = () => { input.blur(); a.set(input.checked); };
  },
};

const toggle: Part = {
  accent: true, touch: true,
  build(box, n) {
    const track = el({ position: "relative", width: "2.2em", height: "1.2em", borderRadius: "1em", border: "none", padding: "0", flex: "none", cursor: "pointer" }, "button", "track");
    track.type = "button";
    track.append(el({ position: "absolute", top: "0.1em", width: "1em", height: "1em", borderRadius: "50%", background: "#fff", transition: "left .15s" }, "div", "knob"));
    const name = el({ flex: "1" }, "span", "label");
    box.append(row(n, [name, track]));
  },
  sync(box, n, vars) {
    const on = isOn(n, vars), track = find(box, "track");
    track.style.background = on ? n.fill : "#6b7280";
    track.setAttribute("aria-pressed", String(on));
    find(box, "knob").style.left = on ? "1.1em" : "0.1em";
    setText(find(box, "label"), label(n, vars));
  },
  wire(box, n, a) {
    const track = find(box, "track");
    keepFocus(track);
    track.onclick = (e) => { e.preventDefault(); a.set(track.getAttribute("aria-pressed") !== "true"); };
  },
};

const slider: Part = {
  accent: true, touch: true,
  build(box, n) {
    const input = control({ flex: "1", minWidth: "0", accentColor: n.fill }, "range", "input");
    input.ariaLabel = n.name;
    box.append(row(n, [el({ flex: "none" }, "span", "label"), input, el({ flex: "none", minWidth: "2.5em", textAlign: "right" }, "span", "number")]));
  },
  sync(box, n, vars) {
    const input = find<HTMLInputElement>(box, "input"), value = numberOf(n, vars);
    Object.assign(input, { min: String(n.min), max: String(n.max), step: String(n.step || 1) });
    if (idle(input)) input.value = String(value);
    setText(find(box, "label"), label(n, vars));
    setText(find(box, "number"), String(+value.toFixed(2)));
  },
  wire(box, _n, a) {
    const input = find<HTMLInputElement>(box, "input");
    input.oninput = () => a.set(Number(input.value));
    input.onchange = () => input.blur();
    input.onpointerup = () => input.blur();
  },
};

const clamp = (n: UiNode, v: number) => Math.min(n.max, Math.max(n.min, +v.toFixed(6)));
const stepper: Part = {
  accent: true, touch: true,
  build(box, n) {
    const button = (sign: string) => {
      const b = el({ ...text(n), width: "1.8em", height: "1.8em", flex: "none", border: "none", borderRadius: "6px", background: n.fill, cursor: "pointer", padding: "0" }, "button", sign === "+" ? "plus" : "minus");
      b.type = "button";
      b.textContent = sign === "+" ? "＋" : "−";
      return b;
    };
    box.append(row(n, [el({ flex: "1" }, "span", "label"), button("-"), el({ minWidth: "2.5em", textAlign: "center" }, "span", "number"), button("+")]));
  },
  sync(box, n, vars) {
    setText(find(box, "label"), label(n, vars));
    setText(find(box, "number"), String(numberOf(n, vars)));
  },
  wire(box, n, a) {
    for (const [part, sign] of [["minus", -1], ["plus", 1]] as const) {
      const button = find(box, part);
      keepFocus(button);
      button.onclick = (e) => { e.preventDefault(); a.set(clamp(n, Number(find(box, "number").textContent) + sign * (n.step || 1))); };
    }
  },
};

const select: Part = {
  touch: true,
  build(box, n) {
    const input = el({ ...cover, ...text(n), width: "100%", height: "100%", background: "transparent", border: "none", padding: "0 8px", cursor: "pointer" }, "select", "input");
    input.ariaLabel = n.name;
    input.append(...optionsOf(n).map((o) => Object.assign(el({ color: "#111827" }, "option"), { value: o, textContent: o })));
    box.append(input);
  },
  sync(box, n, vars) {
    const input = find<HTMLSelectElement>(box, "input");
    if (idle(input)) input.value = choiceOf(n, vars);
  },
  wire(box, _n, a) {
    const input = find<HTMLSelectElement>(box, "input");
    input.onchange = () => { input.blur(); a.set(input.value); };
  },
};

const radio: Part = {
  accent: true, touch: true,
  build(box, n) {
    const list = el({ ...cover, ...text(n), display: "flex", flexDirection: "column", justifyContent: "space-evenly", padding: "0 4px", overflow: "hidden" });
    for (const option of optionsOf(n)) {
      const line = el({ display: "flex", alignItems: "center", gap: "0.5em", cursor: "pointer" }, "label");
      const input = control({ width: "1em", height: "1em", accentColor: n.fill }, "radio", "option");
      input.name = n.id;
      input.value = option;
      line.append(input, option);
      list.append(line);
    }
    box.append(list);
  },
  sync(box, n, vars) {
    const now = choiceOf(n, vars);
    for (const input of box.querySelectorAll<HTMLInputElement>('[data-part="option"]')) input.checked = input.value === now;
  },
  wire(box, _n, a) {
    for (const input of box.querySelectorAll<HTMLInputElement>('[data-part="option"]')) input.onchange = () => { input.blur(); a.set(input.value); };
  },
};

const color: Part = {
  accent: true, touch: true,
  build(box, n) {
    const input = control({ width: "3em", height: "100%", border: "none", background: "none", padding: "0", flex: "none" }, "color", "input");
    input.ariaLabel = n.name;
    box.append(row(n, [el({ flex: "1" }, "span", "label"), input]));
  },
  sync(box, n, vars) {
    const input = find<HTMLInputElement>(box, "input"), value = choiceOf(n, vars);
    if (idle(input)) input.value = /^#[0-9a-f]{6}$/i.test(value) ? value : "#ffffff";
    setText(find(box, "label"), label(n, vars));
  },
  wire(box, _n, a) {
    const input = find<HTMLInputElement>(box, "input");
    input.oninput = () => a.set(input.value);
    input.onchange = () => input.blur();
  },
};

const stars: Part = {
  accent: true, touch: true,
  build(box, n) {
    const line = el({ ...cover, ...center, gap: "0.1em", fontSize: `${n.size}px` });
    for (let i = 1; i <= Math.min(20, Math.max(1, Math.round(n.max))); i++) {
      const b = el({ border: "none", background: "none", padding: "0", font: "inherit", lineHeight: "1", cursor: "pointer" }, "button", "star");
      b.type = "button";
      b.ariaLabel = `${i}`;
      b.textContent = "★";
      line.append(b);
    }
    box.append(line);
  },
  sync(box, n, vars) {
    const value = numberOf(n, vars);
    box.querySelectorAll<HTMLElement>('[data-part="star"]').forEach((s, i) => (s.style.color = i < value ? n.fill : "#6b7280"));
  },
  wire(box, _n, a) {
    box.querySelectorAll<HTMLElement>('[data-part="star"]').forEach((s, i) => { keepFocus(s); s.onclick = () => a.set(i + 1); });
  },
};

const ring: Part = {
  accent: true,
  build(box, n) {
    box.append(el({ ...cover, borderRadius: "50%" }, "div", "ring"), el({ ...cover, ...center, ...text(n) }, "div", "label"));
  },
  sync(box, n, vars) {
    const ratio = Math.max(0, Math.min(1, numberOf(n, vars) / (n.max || 1) || 0));
    const circle = find(box, "ring");
    circle.style.background = `conic-gradient(${n.fill} ${ratio * 360}deg, #0008 0)`;
    circle.style.mask = circle.style.webkitMask = "radial-gradient(closest-side, #0000 74%, #000 76%)";
    setText(find(box, "label"), label(n, vars));
  },
};

const time: Part = {
  build(box, n) { box.append(el({ ...cover, ...center, ...text(n), fontVariantNumeric: "tabular-nums" }, "div", "label")); },
  sync(box, n, vars) {
    const total = Math.max(0, Math.floor(numberOf(n, vars)));
    const two = (v: number) => String(v).padStart(2, "0");
    const h = Math.floor(total / 3600), m = Math.floor(total / 60) % 60;
    setText(find(box, "label"), `${label(n, vars)}${h ? `${h}:${two(m)}` : m}:${two(total % 60)}`);
  },
};

// 文字送り。作り直しても途中から続くように、部品ごとに始めた時刻を覚える
const typing = new WeakMap<UiNode, { text: string; start: number }>();
const message: Part = {
  touch: true,
  build(box, n) {
    box.append(el({ ...cover, ...text(n), padding: "14px 18px", whiteSpace: "pre-wrap", overflow: "hidden", lineHeight: "1.5", cursor: "pointer" }, "div", "label"));
  },
  sync(box, n, vars) {
    const full = label(n, vars);
    let state = typing.get(n);
    if (!state || state.text !== full) typing.set(n, state = { text: full, start: performance.now() });
    const letters = [...full];
    // valueは1秒に出す文字数。0ならまとめて出す。エディタ(操作なし)では全部出す
    const count = n.value > 0 && box.dataset.live ? Math.floor(((performance.now() - state.start) / 1000) * n.value) : letters.length;
    setText(find(box, "label"), letters.slice(0, count).join(""));
    box.dataset.done = String(count >= letters.length);
  },
  wire(box, n, a) {
    keepFocus(box);
    // 出ている途中なら全部出し、出し終わっていればクリックを知らせる
    box.onclick = () => {
      const state = typing.get(n);
      if (state && box.dataset.done !== "true") state.start = -Infinity;
      else a.click();
    };
  },
};

const panel: Part = {
  build(box, n) {
    box.append(el({ position: "absolute", left: "0", top: "0", right: "0", height: "1.8em", ...center, ...text(n), background: "#0006", borderRadius: `${n.radius}px ${n.radius}px 0 0`, overflow: "hidden" }, "div", "label"));
  },
  sync(box, n, vars) { setText(find(box, "label"), label(n, vars)); },
};

const STAR = "polygon(50% 0, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)";
const shape = (clip: string): Part => ({
  accent: true,
  build(box, n) { box.append(el({ ...cover, background: n.fill || "transparent", clipPath: clip })); },
});
const line: Part = {
  accent: true,
  build(box, n) {
    const thickness = Math.max(1, n.strokeWidth);
    box.append(el({ position: "absolute", left: "0", right: "0", top: `calc(50% - ${thickness / 2}px)`, height: `${thickness}px`, background: n.fill || "transparent" }));
  },
};

const keybutton: Part = {
  touch: true,
  build(box, n) { box.append(el({ ...cover, ...center, ...text(n), userSelect: "none", touchAction: "none", cursor: "pointer" }, "div", "label")); },
  sync(box, n, vars) { setText(find(box, "label"), label(n, vars)); },
  wire(box, n, a) {
    keepFocus(box);
    box.style.touchAction = "none";
    box.onpointerdown = (e) => {
      box.setPointerCapture(e.pointerId);
      box.style.filter = "brightness(1.4)";
      a.key(n.key, true);
    };
    box.onlostpointercapture = box.onpointercancel = box.onpointerup = () => { box.style.filter = ""; a.key(n.key, false); };
  },
};

const STICK_KEYS: Record<string, string[]> = { wasd: ["KeyW", "KeyS", "KeyA", "KeyD"], arrows: ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"] };
const stick: Part = {
  accent: true, touch: true,
  build(box, n) {
    const base = el({ ...cover, borderRadius: "50%", background: "#0006", border: `3px solid ${n.fill}`, touchAction: "none" }, "div", "base");
    base.append(el({ position: "absolute", left: "30%", top: "30%", width: "40%", height: "40%", borderRadius: "50%", background: n.fill }, "div", "knob"));
    box.append(base);
  },
  wire(box, n, a) {
    keepFocus(box);
    const base = find(box, "base"), knob = find(box, "knob");
    const codes = STICK_KEYS[n.key] ?? STICK_KEYS.wasd;
    const move = (x: number, y: number) => {
      knob.style.transform = `translate(${x * 75}%, ${y * 75}%)`;
      [y < -0.35, y > 0.35, x < -0.35, x > 0.35].forEach((down, i) => a.key(codes[i], down));
    };
    const follow = (e: PointerEvent) => {
      const r = base.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * 2 - 1, y = ((e.clientY - r.top) / r.height) * 2 - 1;
      const length = Math.max(1, Math.hypot(x, y));
      move(x / length, y / length);
    };
    base.onpointerdown = (e) => { base.setPointerCapture(e.pointerId); follow(e); };
    base.onpointermove = (e) => { if (base.hasPointerCapture(e.pointerId)) follow(e); };
    base.onlostpointercapture = base.onpointercancel = () => move(0, 0);
  },
};

const VOLUME_ROWS = [["all", "全体"], ["bgm", "BGM"], ["se", "効果音"], ["ambient", "環境音"], ["video", "動画"]] as const;
const volume: Part = {
  accent: true, touch: true,
  build(box, n) {
    const list = el({ ...cover, ...text(n), display: "flex", flexDirection: "column", justifyContent: "space-evenly", padding: "8px 14px", overflow: "hidden", background: "#1e293b", borderRadius: `${n.radius}px` });
    for (const [target, name] of VOLUME_ROWS) {
      const line = el({ display: "flex", alignItems: "center", gap: "0.5em" }, "label");
      const input = control({ flex: "1", minWidth: "0", accentColor: n.fill }, "range", target);
      input.value = "100";
      const title = el({ width: "4em", flex: "none" }, "span");
      title.textContent = name;
      line.append(title, input);
      list.append(line);
    }
    box.append(list);
  },
  wire(box, _n, a) {
    for (const [target] of VOLUME_ROWS) {
      const input = find<HTMLInputElement>(box, target);
      input.value = String(a.volume(target));
      input.oninput = () => {
        a.volume(target, Number(input.value));
        // 「全体」を動かしたら、他のつまみも合わせる
        if (target === "all") for (const [other] of VOLUME_ROWS) find<HTMLInputElement>(box, other).value = input.value;
      };
      input.onchange = () => input.blur();
    }
  },
};

export const PARTS: Partial<Record<UiNode["type"], Part>> = {
  check, toggle, slider, stepper, select, radio, color, stars, ring, time, message, panel,
  line, triangle: shape("polygon(50% 0, 100% 100%, 0 100%)"), star: shape(STAR), keybutton, stick, volume,
};
