// Undo(キング・クリムゾン)とRedo(MANDAM)の表示と演出
import { dialog, h } from "./dom";
import { activeDocument } from "./windows";

const KEY = "egm-fx-king-crimson";
const enabled = () => {
  try { return localStorage.getItem(KEY) === "1"; } catch { return false; }
};

export async function effectSettings() {
  const box = h("input", { type: "checkbox", checked: enabled() });
  if (!(await dialog("演出", "決定", h("label", { className: "check" }, box, "キング・クリムゾン(時が飛ぶ演出)")))) return;
  try { localStorage.setItem(KEY, box.checked ? "1" : ""); } catch { /* 保存できない環境 */ }
}

/** 画面の隅に少しだけ名前を出す */
function toast(doc: Document, text: string) {
  doc.querySelector(".time-toast")?.remove();
  const element = doc.createElement("div");
  element.className = "time-toast";
  element.setAttribute("role", "status");
  element.textContent = text;
  doc.body.append(element);
  setTimeout(() => element.remove(), 450); // 0.3秒見せて、残りで消える
}

/** 時が飛ぶ演出: ピンクの帯が横に走って画面を覆い、ちぎれて流れ去る。操作は止めない */
function timeSkip(doc: Document) {
  const win = doc.defaultView!;
  if (win.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  doc.querySelector(".time-skip")?.remove();
  const canvas = doc.createElement("canvas");
  canvas.className = "time-skip";
  const width = (canvas.width = win.innerWidth), height = (canvas.height = win.innerHeight);
  doc.body.append(canvas);
  const g = canvas.getContext("2d")!;

  const COUNT = 9, row = height / COUNT;
  const bands = Array.from({ length: COUNT }, (_, i) => ({
    y: (i + 0.5) * row, enter: Math.random() * 0.18, leave: 0.55 + Math.random() * 0.2, phase: Math.random() * 7,
  }));
  const lines = Array.from({ length: 70 }, () => ({ y: Math.random() * height, x: Math.random(), length: 0.1 + Math.random() * 0.4, size: 1 + Math.random() * 4 }));
  const paint = g.createLinearGradient(0, 0, width, height);
  ["#4a0f30", "#ff5fb8", "#b0204a", "#ffd0ea", "#e0409a", "#5a1440"].forEach((color, i, all) => paint.addColorStop(i / (all.length - 1), color));
  const clamp = (v: number) => Math.min(1, Math.max(0, v));

  const LENGTH = 1000;
  let from: number | undefined;
  const frame = (now: number) => {
    from ??= now;
    const t = (now - from) / LENGTH;
    if (t >= 1 || !canvas.isConnected) return canvas.remove();
    g.clearRect(0, 0, width, height);
    g.save();
    g.beginPath();
    for (const band of bands) {
      // 右から左へ走り込み、後ろの端が追いかけて抜けていく
      const head = width * (1 - (1 - (1 - clamp((t - band.enter) / 0.3)) ** 3) * 1.15);
      const tail = width * (1.15 - clamp((t - band.leave) / (1 - band.leave)) ** 2 * 1.3);
      if (head >= tail) continue;
      // 途中で太って隣とつながり、抜けるときは細くなる
      const half = (row / 2) * (0.2 + clamp((t - band.enter - 0.1) / 0.25) * 0.95) * (1 - clamp((t - band.leave) / 0.3) * 0.7);
      const wave = (x: number) => Math.sin(x / 90 + band.phase + t * 14) * row * 0.18;
      const steps = 16, at = (i: number) => head + ((tail - head) * i) / steps;
      g.moveTo(head, band.y);
      for (let i = 0; i <= steps; i++) g.lineTo(at(i), band.y - half + wave(at(i)));
      for (let i = steps; i >= 0; i--) g.lineTo(at(i), band.y + half + wave(at(i) * 1.3));
      g.closePath();
    }
    g.clip();
    g.fillStyle = paint;
    g.fillRect(0, 0, width, height);
    g.fillStyle = "rgba(255, 240, 250, 0.7)";
    for (const line of lines) {
      const x = ((((line.x - t * 2.5) % 1) + 1) % 1) * width * 1.5 - width * 0.25;
      g.fillRect(x, line.y, line.length * width, line.size);
    }
    g.restore();
    win.requestAnimationFrame(frame);
  };
  win.requestAnimationFrame(frame);
}

export function timeFx(kind: "undo" | "redo") {
  const doc = activeDocument();
  if (kind === "undo" && enabled()) timeSkip(doc);
  toast(doc, kind === "undo" ? "キング・クリムゾン" : "MANDAM");
}
