// シナリオエディタ(ブロック積み上げ形式)
import type { ProjectFile } from "../core/files";
import { mediaType } from "../core/files";
import { BLOCK_TYPES, parseScenario, type Block, type BlockType } from "../core/scenario";
import { button, h } from "./dom";

export function createScenarioView(file: ProjectFile, files: () => ProjectFile[], save: () => void) {
  const data = parseScenario(file.code);
  const list = h("div", { className: "sef-list" });
  const commit = () => { file.code = JSON.stringify(data); save(); };
  const changed = () => { commit(); render(); };
  const select = (value: string, options: [string, string][], change: (v: string) => void, label: string) => {
    const s = h("select", { ariaLabel: label }, ...options.map(([v, text]) => h("option", { value: v }, text)));
    s.value = value;
    s.onchange = () => change(s.value);
    return s;
  };
  const field = <T extends HTMLInputElement | HTMLTextAreaElement>(el: T, value: string, change: (v: string) => void) => {
    el.value = value;
    el.oninput = () => { change(el.value); commit(); };
    return el;
  };
  const card = (b: Block, i: number) => {
    const move = (step: number) => {
      const to = i + step;
      if (to < 0 || to >= data.blocks.length) return;
      data.blocks.splice(to, 0, ...data.blocks.splice(i, 1));
      changed();
    };
    const body: HTMLElement[] = [];
    if (b.type === "line") {
      const voices: [string, string][] = [["", "ボイスなし"], ...files().filter((f) => mediaType(f) === "audio").map((f): [string, string] => [f.id, f.name])];
      body.push(field(h("input", { placeholder: "話者名" }), b.speaker ?? "", (v) => { b.speaker = v; }),
        select(b.voice ?? "", voices, (v) => { b.voice = v || undefined; commit(); }, "ボイス"));
    }
    if (b.type === "line" || b.type === "narration") {
      body.push(field(h("textarea", { placeholder: "本文", rows: 3 }), b.text ?? "", (v) => { b.text = v; }));
    }
    if (b.type === "script") {
      body.push(field(h("textarea", { placeholder: "await game.wait(1);\nnext(); // 呼ぶと次のブロックへ", rows: 5, spellcheck: false }), b.code ?? "", (v) => { b.code = v; }));
    }
    if (b.type === "wait" || (data.format === "timeline" && b.type !== "script")) {
      const seconds = field(h("input", { type: "number", min: "0", step: "0.1" }), String(b.seconds ?? (b.type === "wait" ? 1 : 3)), (v) => { b.seconds = Math.max(0, Number(v) || 0); });
      body.push(h("label", {}, b.type === "wait" ? "待つ秒数" : "表示する秒数", seconds));
    }
    return h("section", { className: "sef-block" },
      h("div", { className: "sef-head" }, h("b", {}, `${i + 1}. ${BLOCK_TYPES[b.type]}`),
        button("↑", () => move(-1)), button("↓", () => move(1)), button("削除", () => { data.blocks.splice(i, 1); changed(); })),
      ...body);
  };
  const render = () => list.replaceChildren(...(data.blocks.length ? data.blocks.map(card) : [h("p", { className: "note" }, "ブロックを追加してください。")]));
  const add = (type: BlockType) => { data.blocks.push({ id: crypto.randomUUID(), type }); changed(); };
  const format = select(data.format, [["event", "操作・イベント駆動形式"], ["timeline", "タイムライン形式"]], (v) => {
    data.format = v as typeof data.format;
    changed();
  }, "進行形式");
  const element = h("div", { className: "sef" },
    h("div", { className: "toolbar" }, format, ...(Object.entries(BLOCK_TYPES) as [BlockType, string][]).map(([t, label]) => button(`＋${label}`, () => add(t)))), list);
  render();
  return { element, focus: () => format.focus(), destroy() {} };
}
