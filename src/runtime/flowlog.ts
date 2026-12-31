// 「ログ米を流す。」: ゲーム画面を右から左へ横切る文字
const MAX = 100; // 毎フレーム呼ばれても重くならないように
const LINE = 32;

export function createFlowLog() {
  let count = 0, lane = 0;
  return (...args: unknown[]) => {
    if (count >= MAX) return;
    const item = document.createElement("div");
    item.textContent = args.map(String).join(" ");
    const lanes = Math.max(1, Math.floor(innerHeight / LINE));
    item.style.cssText = `position:fixed;left:0;top:${(lane++ % lanes) * LINE}px;white-space:nowrap;pointer-events:none;` +
      `font:bold 24px/${LINE}px system-ui,sans-serif;color:#fff;text-shadow:0 0 3px #000,0 0 3px #000`;
    document.body.append(item);
    count++;
    item.animate([{ transform: `translateX(${innerWidth}px)` }, { transform: `translateX(${-item.offsetWidth}px)` }], { duration: 5000, fill: "both" })
      .onfinish = () => { item.remove(); count--; };
  };
}
