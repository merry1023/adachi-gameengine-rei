import type { Project } from "../core/project";
import { saveProject } from "../core/storage";
import { dialog, h } from "./dom";

const field = (label: string, input: HTMLElement) => h("label", {}, label, input);

/** プロジェクト設定。保存したらtrue(pを直接書き換える) */
export async function projectSettings(p: Project) {
  const name = h("input", { required: true, value: p.name, maxLength: 60 });
  const desc = h("textarea", { value: p.description, rows: 3 });
  const size = (v: number) => h("input", { type: "number", min: "160", max: "7680", required: true, value: String(v) });
  const w = size(p.screen.width), ht = size(p.screen.height);
  const start = h("select", {}, ...p.levels.map((l) => h("option", { value: l.id }, l.name)));
  start.value = p.startLevelId;
  if (!(await dialog("プロジェクト設定", "保存", field("名前", name), field("説明", desc),
    field("画面の幅", w), field("画面の高さ", ht), field("開始レベル", start)))) return false;
  Object.assign(p, { name: name.value.trim() || p.name, description: desc.value,
    screen: { width: Number(w.value), height: Number(ht.value) }, startLevelId: start.value });
  await saveProject(p);
  return true;
}
