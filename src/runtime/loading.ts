// ロード画面。TIPSはリポジトリ直下のENGINETIPS.textの{}で囲まれた文字から選ぶ(ビルドのたびに取り込む)
import source from "../../ENGINETIPS.text?raw";

const TIPS = [...source.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1].trim()).filter(Boolean);
const MIN = 2000; // TIPSを読めるように、最低これだけは表示する(ミリ秒)

/** ロード画面を出して、閉じる関数を返す */
export function showLoading() {
  const screen = document.createElement("div");
  screen.style.cssText = "position:fixed;inset:0;z-index:100;background:#000;color:#fff;font:16px/1.6 system-ui,sans-serif";
  const label = document.createElement("div");
  label.textContent = "読み込み中…";
  label.style.cssText = "position:absolute;inset:0;display:grid;place-items:center";
  const tip = document.createElement("div");
  tip.textContent = TIPS.length ? `TIPS: ${TIPS[Math.floor(Math.random() * TIPS.length)]}` : "";
  tip.style.cssText = "position:absolute;left:16px;bottom:16px;right:16px";
  screen.append(label, tip);
  document.body.append(screen);
  const shown = performance.now();
  return async () => {
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, MIN - (performance.now() - shown))));
    screen.remove();
  };
}
