import { DEFAULT_LAST_ORDER, LAST_ORDERS, type Project } from "../core/project";
import { saveProject } from "../core/storage";
import { dialog, h, ruby } from "./dom";

const RESOLUTIONS = [
  ["720p (HD)", 1280, 720], ["HD+", 1600, 900], ["1080p (Full HD)", 1920, 1080],
  ["1440p (WQHD)", 2560, 1440], ["4K (UHD)", 3840, 2160],
] as const;

const field = (label: string, input: HTMLElement) => h("label", {}, h("span", {}, ...ruby(label)), input);

/** プロジェクト設定。保存したらtrue(pを直接書き換える) */
export async function updateProjectSettings(p: Project) {
  const name = h("input", { required: true, value: p.name, maxLength: 60 });
  const desc = h("textarea", { value: p.description, rows: 3 });
  const size = (v: number) => h("input", { type: "number", min: "160", max: "7680", required: true, value: String(v) });
  const w = size(p.screen.width), ht = size(p.screen.height);
  const preset = h("select", {}, h("option", { value: "" }, "カスタム"),
    ...RESOLUTIONS.map(([label, x, y]) => h("option", { value: `${x}x${y}` }, `${label} — ${x}×${y}`)));
  const match = () => {
    preset.value = `${w.value}x${ht.value}`;
    if (preset.selectedIndex < 0) preset.value = "";
  };
  preset.onchange = () => { if (preset.value) [w.value, ht.value] = preset.value.split("x"); };
  w.oninput = ht.oninput = match;
  match();
  const start = h("select", {}, ...p.levels.map((l) => h("option", { value: l.id }, l.name)));
  start.value = p.startLevelId;
  const last = h("select", {}, ...LAST_ORDERS.map((n) => h("option", { value: String(n) }, `${n}個`)));
  last.value = String(p.lastOrder ?? DEFAULT_LAST_ORDER);
  if (!(await dialog("常識改変", "保存", field("名前", name), field("説明", desc),
    field("解像度", preset), field("画面の幅", w), field("画面の高さ", ht), field("開始レベル", start), field("打ち止め(ラストオーダー)", last)))) return false;
  Object.assign(p, { name: name.value.trim() || p.name, description: desc.value,
    screen: { width: Number(w.value), height: Number(ht.value) }, startLevelId: start.value, lastOrder: Number(last.value) });
  await saveProject(p);
  return true;
}
