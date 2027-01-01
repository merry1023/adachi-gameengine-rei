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

/** 時が飛ぶ演出: 画面が赤黒い宇宙に覆われ、ひび割れて砕け散る。操作は止めない */
function timeSkip(doc: Document) {
  const win = doc.defaultView!;
  if (win.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  doc.querySelector(".time-skip")?.remove();
  const canvas = doc.createElement("canvas");
  canvas.className = "time-skip";
  const width = (canvas.width = win.innerWidth), height = (canvas.height = win.innerHeight);
  doc.body.append(canvas);
  const g = canvas.getContext("2d")!;

  // 少しずらした格子を三角形に割って、破片にする
  const cols = 7, rows = 5;
  const points = Array.from({ length: rows + 1 }, (_, y) => Array.from({ length: cols + 1 }, (_, x) => [
    (x + (x && x < cols ? Math.random() * 0.7 - 0.35 : 0)) * (width / cols),
    (y + (y && y < rows ? Math.random() * 0.7 - 0.35 : 0)) * (height / rows),
  ]));
  const shards = points.slice(1).flatMap((row, y) => row.slice(1).flatMap((_, x) => {
    const a = points[y][x], b = points[y][x + 1], c = points[y + 1][x + 1], d = points[y + 1][x];
    return [[a, b, c], [a, c, d]].map((p) => ({ p, cx: (p[0][0] + p[1][0] + p[2][0]) / 3, cy: (p[0][1] + p[1][1] + p[2][1]) / 3, spin: Math.random() * 3 - 1.5, speed: 0.4 + Math.random() }));
  }));
  const stars = Array.from({ length: 160 }, () => ({ angle: Math.random() * Math.PI * 2, distance: Math.random() }));

  const space = g.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, Math.hypot(width, height) / 2);
  space.addColorStop(0, "#5a0018");
  space.addColorStop(0.5, "#21000f");
  space.addColorStop(1, "#050008");

  const LENGTH = 900;
  let from: number | undefined;
  const frame = (now: number) => {
    from ??= now;
    const t = (now - from) / LENGTH;
    if (t >= 1 || !canvas.isConnected) return canvas.remove();
    g.clearRect(0, 0, width, height);
    const burst = Math.max(0, (t - 0.4) / 0.6); // 0.4から砕け始める
    for (const s of shards) {
      g.save();
      const push = burst * burst * s.speed * 1.4;
      g.translate(s.cx + (s.cx - width / 2) * push, s.cy + (s.cy - height / 2) * push);
      g.rotate(s.spin * burst);
      g.scale(1 - burst * 0.6, 1 - burst * 0.6);
      g.translate(-s.cx, -s.cy);
      g.globalAlpha = Math.min(1, t / 0.12) * (1 - burst);
      g.beginPath();
      s.p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.fillStyle = space;
      g.fill();
      if (t > 0.25) {
        g.strokeStyle = "#ff3b5c";
        g.lineWidth = 1.5;
        g.stroke();
      }
      g.restore();
    }
    // 中心から流れる星
    g.globalAlpha = Math.min(1, t / 0.12) * (1 - burst);
    g.strokeStyle = "#fff";
    for (const s of stars) {
      const r = ((s.distance + t * 0.8) % 1) * Math.hypot(width, height) * 0.5, tail = r * 0.88;
      g.beginPath();
      g.moveTo(width / 2 + Math.cos(s.angle) * tail, height / 2 + Math.sin(s.angle) * tail);
      g.lineTo(width / 2 + Math.cos(s.angle) * r, height / 2 + Math.sin(s.angle) * r);
      g.stroke();
    }
    g.globalAlpha = 1;
    win.requestAnimationFrame(frame);
  };
  win.requestAnimationFrame(frame);
}

export function timeFx(kind: "undo" | "redo") {
  const doc = activeDocument();
  if (kind === "undo" && enabled()) timeSkip(doc);
  toast(doc, kind === "undo" ? "キング・クリムゾン" : "MANDAM");
}
