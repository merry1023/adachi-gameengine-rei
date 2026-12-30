import { createObject, isSceneObject, SHAPES, type SceneObject, type Shape, type Vec3 } from "../core/scene";
import type { Project } from "../core/project";
import { saveProject } from "../core/storage";
import { attachBox } from "./attach";
import { createCodeView } from "./code";
import { createMenubar } from "./menubar";
import { projectSettings } from "./settings";
import { createContent, loadTileView, type TileView } from "./content";
import { createPreview } from "./preview";
import { mediaType, uniqueName } from "../core/files";
import { button, dialog, h } from "./dom";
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

  const startPlay = () => play(structuredClone({ objects, files: files.filter((f) => f.kind === "js"),
    levelScripts: level.scripts ?? [], globalScripts: project.globalScripts ?? [] }), project.screen);
  const toolbar = h("div", { className: "toolbar" },
    ...(["translate", "rotate", "scale"] as Mode[]).map((m, i) =>
      button(["移動", "回転", "拡大"][i] + "ハンドル", () => viewport.setMode(m))), status);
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

  // タブ: シーンと開いているファイル(コード・素材)
  const tabs = h("div", { className: "tabs" });
  const scenePane = h("div", { className: "pane" }, toolbar, viewport.element);
  const codePane = h("div", { className: "pane", hidden: true });
  interface View { element: HTMLElement; focus(): void; destroy(): void; hide?(): void; unsaved?(): boolean }
  const open = new Map<string, View>();
  let current: string | undefined;
  const show = (id?: string) => {
    current = id;
    scenePane.hidden = !!id;
    codePane.hidden = !id;
    for (const [key, view] of open) {
      view.element.hidden = key !== id;
      if (key !== id) view.hide?.();
    }
    renderTabs();
    if (id) open.get(id)!.focus();
  };
  const close = async (id: string, force = false) => {
    if (!force && open.get(id)?.unsaved?.() &&
      !(await dialog("保存していない編集があります", "破棄して閉じる", h("p", {}, "この画像の編集内容は失われます。")))) return;
    open.get(id)?.destroy();
    open.delete(id);
    show(current === id ? undefined : current);
  };
  function renderTabs() {
    const tab = (label: string, id?: string) => {
      const b = button(label, () => show(id));
      b.ariaPressed = String(current === id);
      return b;
    };
    tabs.replaceChildren(tab("シーン"), ...[...open.keys()].map((id) => {
      const x = button("✕", () => void close(id));
      x.ariaLabel = "タブを閉じる";
      return h("span", {}, tab(files.find((f) => f.id === id)!.name, id), x);
    }));
  }
  const content = createContent({
    files: () => files, usage,
    save: () => { save(); renderTabs(); },
    removed: () => {
      for (const id of [...open.keys()]) if (!files.some((f) => f.id === id)) void close(id, true);
      save();
      render();
    },
    open: (f) => {
      const media = mediaType(f);
      if (f.kind !== "js" && !(media && f.data)) return;
      if (!open.has(f.id)) {
        const view = media ? createPreview(f, media, {
          overwrite: (data) => { f.data = data; save(); content.render(); },
          copy: (data, name) => {
            const copy = { ...f, id: crypto.randomUUID(), name: uniqueName(files, name, f.parent), data };
            files.push(copy);
            save();
            content.render();
            return copy.name;
          },
        }) : createCodeView(f, () => { save(); content.render(); });
        open.set(f.id, view);
        codePane.append(view.element);
      }
      show(f.id);
    },
  });
  const abort = new AbortController();
  addEventListener("keydown", (e) => {
    const t = e.target as HTMLElement;
    if (scenePane.hidden || t.closest(".cm-editor")) return;
    if (t.matches("input, textarea, select") || document.querySelector("dialog[open]")) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.code === "KeyZ") travel(e.shiftKey ? future : past, e.shiftKey ? past : future);
    else if (mod && e.code === "KeyY") travel(future, past);
    else if (mod && e.code === "KeyD") duplicate();
    else if (mod) return;
    else if (e.code === "Delete" || e.code === "Backspace") remove();
    else return;
    e.preventDefault();
  }, { signal: abort.signal });

  const nav = h("nav", {}, adder, list);
  const shown = (label: string, el: HTMLElement, key: string): [string, () => void] =>
    [`${el.hidden ? "　" : "✓"} ${label}`, () => { el.hidden = !el.hidden; element.classList.toggle(`no-${key}`, el.hidden); }];
  const help = () => dialog("操作一覧", "閉じる", ...[
    "1: カメラ操作 / 2: オブジェクト操作",
    "G 移動 / R 回転 / S 拡大縮小 → X・Y・Zで軸(Yが上) → 数値(-可)",
    "クリック・Enterで確定 / Esc・右クリックで取消",
    "カメラ: ホイール押し込みドラッグで回転、Shift併用で移動",
    "Ctrl+Z 元に戻す / Ctrl+Y やり直し / Ctrl+D 複製 / Delete 削除",
  ].map((t) => h("p", {}, t)));
  const displaySettings = async () => {
    const view = h("select", {}, h("option", { value: "below" }, "アイコンの下に名前"),
      h("option", { value: "beside" }, "アイコンの横に名前"));
    view.value = loadTileView();
    if (await dialog("表示設定", "保存", h("label", {}, "コンテンツウィンドウの表示", view))) content.setView(view.value as TileView);
  };
  const menubar = createMenubar([
    ["ファイル", () => [["ホームへ戻る", () => { location.hash = ""; }]]],
    ["編集", () => [["元に戻す", () => travel(past, future)], ["やり直し", () => travel(future, past)],
      ["複製", selected ? duplicate : undefined], ["削除", selected ? remove : undefined]]],
    ["プロジェクト設定", () => [["設定を開く", async () => { if (await projectSettings(project)) document.querySelector("h1")!.textContent = project.name; }]]],
    ["UI", () => [["UIエディタ(準備中)"]]],
    ["ウィンドウレイアウト", () => [shown("オブジェクト一覧", nav, "nav"), shown("インスペクタ", inspector, "aside"),
      shown("コンテンツ", content.element, "content"),
      ["左右を入れ替える", () => element.classList.toggle("swap")],
      ["初期状態に戻す", () => { nav.hidden = inspector.hidden = content.element.hidden = false; element.className = "editor"; }]]],
    ["環境設定", () => [["表示設定", () => void displaySettings()], ["キー設定", viewport.openKeySettings], ["操作一覧", () => void help()]]],
  ], abort.signal);
  menubar.append(button("▶ 再生", startPlay, "primary"));
  const element = h("div", { className: "editor" }, menubar,
    nav, h("section", {}, tabs, scenePane, codePane), inspector, content.element);
  render();
  content.render();
  renderTabs();

  return { element, unsaved: () => [...open.values()].some((v) => v.unsaved?.()), dispose() { abort.abort(); open.forEach((v) => v.destroy()); content.dispose(); viewport.dispose(); } };
}
