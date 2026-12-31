// 「ログ米を流す。」: ゲーム画面を右から左へ横切る文字
const MAX = 100; // 毎フレーム呼ばれても重くならないように
const LINE = 32;

/** historyはログに残すか、speedは流れる速さ(px/秒。省略すると長さに合わせて自動) */
export interface FlowOptions { history?: boolean; speed?: number }

export function createFlowLog(record: (text: string) => void) {
  let count = 0, lane = 0;
  return (...args: unknown[]) => {
    const last = args[args.length - 1];
    const options: FlowOptions = last && typeof last === "object" && ("history" in last || "speed" in last) ? (args.pop() as FlowOptions) : {};
    const text = args.map(String).join(" ");
    if (options.history !== false) record(text);
    if (count >= MAX) return;
    const item = document.createElement("div");
    item.textContent = text;
    const lanes = Math.max(1, Math.floor(innerHeight / LINE));
    item.style.cssText = `position:fixed;left:0;top:${(lane++ % lanes) * LINE}px;white-space:nowrap;pointer-events:none;` +
      `font:bold 24px/${LINE}px system-ui,sans-serif;color:#fff;text-shadow:0 0 3px #000,0 0 3px #000`;
    document.body.append(item);
    count++;
    item.animate([{ transform: `translateX(${innerWidth}px)` }, { transform: `translateX(${-item.offsetWidth}px)` }], { duration: Number(options.speed) > 0 ? ((innerWidth + item.offsetWidth) / Number(options.speed)) * 1000 : 5000, fill: "both" })
      .onfinish = () => { item.remove(); count--; };
  };
}
