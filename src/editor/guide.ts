// はじめてガイド。実際に操作すると次へ進む小さな窓
import { button, h } from "./dom";

const STORE = "egm-guide-done";
export interface GuideStep { title: string; text: string; done(): boolean; begin?(): void }

export const guideSeen = () => {
  try { return !!localStorage.getItem(STORE); }
  catch { return true; }
};

export function startGuide(steps: GuideStep[], signal: AbortSignal) {
  document.querySelector(".guide")?.remove();
  const box = h("div", { className: "guide", role: "status" });
  let index = 0, timer = 0;
  const close = () => {
    clearInterval(timer);
    box.remove();
    try { localStorage.setItem(STORE, "1"); } catch { /* 次回もう一度出る */ }
  };
  const draw = () => {
    const step = steps[index];
    box.replaceChildren(
      h("strong", {}, step ? `はじめてガイド ${index + 1}/${steps.length}: ${step.title}` : "はじめてガイド: おわり"),
      h("p", {}, step?.text ?? "基本操作はこれで一通りです。困ったら Ctrl+P で機能を検索できます。"),
      h("div", { className: "row" }, button("閉じる", close),
        ...(step ? [button("とばす", () => go(index + 1))] : [])));
  };
  const go = (next: number) => {
    index = next;
    steps[index]?.begin?.();
    draw();
  };
  go(0);
  document.body.append(box);
  timer = window.setInterval(() => { if (steps[index]?.done()) go(index + 1); }, 400);
  // エディタを離れたら、見たことにせず片付ける
  signal.addEventListener("abort", () => { clearInterval(timer); box.remove(); });
}
