import { createObject, isSceneObject, SHAPES, type SceneObject, type Shape, type Vec3 } from "../core/scene";
import type { Project } from "../core/project";
import { saveProject } from "../core/storage";
import { attachBox } from "./attach";
import { openCode } from "./code";
import { createContent } from "./content";
import { button, h } from "./dom";
import { play } from "./play";
import { createViewport, type Mode } from "./viewport";

export function createEditor(project: Project) {
  const level = project.levels.find((l) => l.id === project.startLevelId)!;
  let objects = level.objects.filter(isSceneObject);
  let selected: string | undefined;
  const past: string[] = [], future: string[] = [];
  const status = h("span", { role: "status" });

  const files = (project.files ??= []);
  const snapshot = () => JSON.stringify([objects, level.scripts ?? [], project.globalScripts ?? []]);
  const record = () => {
    past.push(snapshot());
    if (past.length > 100) past.shift();
    future.length = 0;
  };
  const setShared = (key: "level" | "global", ids: string[]) => {
    record();
    if (key === "level") level.scripts = ids;
    else project.globalScripts = ids;
    save();
    render();
  };
  const usage = (id: string) => [
    ...(project.globalScripts?.includes(id) ? ["ゲーム全体"] : []),
    ...project.levels.filter((l) => l.scripts?.includes(id)).map((l) => l.name),
    ...project.levels.flatMap((l) => l.objects.filter(isSceneObject).filter((x) => x.scripts?.includes(id)).map((x) => x.name)),
  ].join("、") || "なし";

  const save = () => {
    level.objects = objects;
    saveProject(project).then(
      () => (status.textContent = "保存済み"),
      () => (status.textContent = "保存できませんでした"));
  };

  /** 変更はすべてここを通す(元に戻す・保存のため) */
  const commit = (next: SceneObject[], select = selected) => {
    record();
    objects = next;
    selected = select;
    save();
    render();
  };
  const patch = (id: string, change: Partial<SceneObject>) =>
    commit(objects.map((o) => (o.id === id ? { ...o, ...change } : o)));

  const travel = (from: string[], to: string[]) => {
    const state = from.pop();
    if (!state) return;
    to.push(snapshot());
    [objects, level.scripts, project.globalScripts] = JSON.parse(state);
    save();
    render();
  };

  const select = (id?: string) => { selected = id; render(); };
  const add = (type: Shape) => {
    const o = createObject(type);
    const n = objects.filter((x) => x.type === type).length;
    if (n) o.name += ` ${n + 1}`;
    commit([...objects, o], o.id);
  };
  const remove = () => selected && commit(objects.filter((o) => o.id !== selected), undefined);
  const duplicate = () => {
    const src = objects.find((o) => o.id === selected);
    if (!src) return;
    const copy = structuredClone(src);
    copy.id = crypto.randomUUID();
    copy.name += " のコピー";
    copy.position[0] += 1;
    commit([...objects, copy], copy.id);
  };

  const viewport = createViewport({ onSelect: select, onTransform: patch });

  const adder = h("select", { ariaLabel: "図形を追加" }, h("option", { value: "" }, "＋ 図形を追加"),
    ...Object.entries(SHAPES).map(([value, label]) => h("option", { value }, label)));
  adder.onchange = () => { add(adder.value as Shape); adder.value = ""; };

  const modes = (["translate", "rotate", "scale"] as Mode[]).map((m, i) =>
    button(`${i + 1} ${["移動", "回転", "拡大"][i]}`, () => setMode(m)));
  const setMode = (mode: Mode) => {
    viewport.setMode(mode);
    modes.forEach((b, i) => b.ariaPressed = String(["translate", "rotate", "scale"][i] === mode));
  };

  const toolbar = h("div", { className: "toolbar" },
    button("▶ 再生", () => play(structuredClone({ objects, files, levelScripts: level.scripts ?? [], globalScripts: project.globalScripts ?? [] }), project.screen), "primary"),
    ...modes,
    button("元に戻す", () => travel(past, future)), button("やり直す", () => travel(future, past)), status);
  const list = h("ul");
  const inspector = h("aside");

  function renderInspector(o?: SceneObject) {
    if (!o) return inspector.replaceChildren(h("p", {}, "オブジェクトを選ぶと、ここで編集できます。"),
      attachBox(`レベル「${level.name}」`, level.scripts ?? [], files, (ids) => setShared("level", ids)),
      attachBox("ゲーム全体", project.globalScripts ?? [], files, (ids) => setShared("global", ids)));
    const name = h("input", { value: o.name, maxLength: 60 });
    name.onchange = () => patch(o.id, { name: name.value.trim() || o.name });
    const color = h("input", { type: "color", value: o.color });
    color.onchange = () => patch(o.id, { color: color.value });
    const vector = (key: "position" | "rotation" | "scale", label: string) =>
      h("fieldset", {}, h("legend", {}, label), ...["X", "Y", "Z"].map((axis, i) => {
        const input = h("input", { type: "number", step: key === "rotation" ? "15" : "0.1", value: String(+o[key][i].toFixed(3)) });
        input.onchange = () => {
          let v = input.valueAsNumber;
          if (!Number.isFinite(v)) return render();
          if (key === "scale" && v === 0) v = 0.01;
          const next = [...o[key]] as Vec3;
          next[i] = v;
          patch(o.id, { [key]: next });
        };
        return h("label", {}, axis, input);
      }));
    inspector.replaceChildren(h("label", {}, "名前", name), vector("position", "位置"),
      vector("rotation", "回転(度)"), vector("scale", "拡大率"), h("label", {}, "色", color),
      attachBox("スクリプト", o.scripts ?? [], files, (scripts) => patch(o.id, { scripts })),
      h("div", { className: "row" }, button("複製", duplicate), button("削除", remove, "danger")));
  }

  function render() {
    if (!objects.some((o) => o.id === selected)) selected = undefined;
    viewport.sync(objects, selected);
    list.replaceChildren(...objects.map((o) => {
      const b = button(o.name, () => select(o.id));
      b.ariaPressed = String(o.id === selected);
      return h("li", {}, b);
    }));
    renderInspector(objects.find((o) => o.id === selected));
  }

  const content = createContent({
    files: () => files, save, usage, removed: () => { save(); render(); },
    open: (f) => openCode(f, usage(f.id), () => { save(); content.render(); }),
  });
  const abort = new AbortController();
  addEventListener("keydown", (e) => {
    const t = e.target as HTMLElement;
    if (t.matches("input, textarea, select") || document.querySelector("dialog[open]")) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.code === "KeyZ") travel(e.shiftKey ? future : past, e.shiftKey ? past : future);
    else if (mod && e.code === "KeyY") travel(future, past);
    else if (mod && e.code === "KeyD") duplicate();
    else if (mod) return;
    else if (e.code === "Delete" || e.code === "Backspace") remove();
    else if (e.code === "Digit1") setMode("translate");
    else if (e.code === "Digit2") setMode("rotate");
    else if (e.code === "Digit3") setMode("scale");
    else return;
    e.preventDefault();
  }, { signal: abort.signal });

  const element = h("div", { className: "editor" },
    h("nav", {}, adder, list), h("section", {}, toolbar, viewport.element), inspector, content.element);
  setMode("translate");
  render();
  content.render();

  return { element, dispose() { abort.abort(); content.dispose(); viewport.dispose(); document.querySelector<HTMLDialogElement>(".code-dialog")?.close(); } };
}
