// .sefを開いている間の専用画面(プレビュー・インスペクタ・下の引き出し)
import type { ProjectFile } from "../core/files";
import type { Block } from "../core/scenario";
import { button, h } from "./dom";
import type { ScenarioView } from "./scenarioview";

interface UiEditor { element: HTMLElement; panels?: { list: HTMLElement; props: HTMLElement }; destroy(): void }
interface Options {
  root: HTMLElement;
  scene: HTMLElement; // 3Dビュー
  content: HTMLElement;
  /** 3Dビューと下の欄を元の場所に戻す */
  restore(): void;
  enter(): void;
  sceneDetached(): boolean;
  uiFiles(): ProjectFile[];
  overlay(id: string): void;
  uiEditor(file: ProjectFile): Promise<UiEditor>;
}
type Mode = "3d" | "ui" | "both";

export function createScenarioWorkspace(o: Options) {
  let view: ScenarioView | undefined, ui: UiEditor | undefined, mode: Mode = "3d", uiId = "", turn = 0;
  const host = h("div", { className: "sef-host" });
  const message = h("div", { className: "sef-message", hidden: true });
  const side = h("div", { className: "sef-side" });
  const uiSelect = h("select", { ariaLabel: "プレビューするUI" });
  const modes: [Mode, string][] = [["3d", "3Dビュー"], ["ui", "UI編集"], ["both", "3D&UI"]];
  const modeButtons = modes.map(([m, label]) => button(label, () => { mode = m; void render(); }));
  const preview = h("div", { className: "sef-preview", hidden: true }, h("div", { className: "toolbar" }, ...modeButtons, uiSelect), h("div", { className: "sef-stage" }, host, message));
  side.hidden = true;
  const body = h("div", { className: "sef-drawer-body", hidden: true });
  const handle = button("▲ コンテンツ", () => {
    body.hidden = !body.hidden;
    handle.textContent = body.hidden ? "▲ コンテンツ" : "▼ コンテンツ";
  });
  const drawer = h("div", { className: "sef-drawer", hidden: true }, handle, body);
  o.root.append(preview, side, drawer);
  uiSelect.onchange = () => { uiId = uiSelect.value; void render(); };

  const closeUi = () => { ui?.destroy(); ui?.element.remove(); ui = undefined; };
  const showMessage = (b?: Block) => {
    const text = b && ["line", "narration", "choice"].includes(b.type);
    message.hidden = !text || mode === "ui";
    if (text) message.textContent = `${b.type === "line" && b.speaker ? `${b.speaker}\n` : ""}${b.text ?? ""}${(b.choices ?? []).map((c) => `\n▶ ${c.text}`).join("")}`;
  };
  async function render() {
    if (!view) return;
    const mine = ++turn, files = o.uiFiles();
    if (!files.some((f) => f.id === uiId)) uiId = files[0]?.id ?? "";
    uiSelect.replaceChildren(...(files.length ? files.map((f) => h("option", { value: f.id }, f.name)) : [h("option", { value: "" }, "UIファイルなし")]));
    uiSelect.value = uiId;
    uiSelect.hidden = mode === "3d";
    modeButtons.forEach((b, i) => { b.ariaPressed = String(modes[i][0] === mode); });
    closeUi();
    o.overlay(mode === "both" ? uiId : "");
    if (o.sceneDetached()) host.replaceChildren(h("p", { className: "note" }, "3Dビューは別ウィンドウで開いています。"));
    else {
      o.scene.hidden = mode === "ui";
      host.replaceChildren(o.scene);
    }
    side.replaceChildren(view.inspector);
    view.watch(showMessage);
    const file = files.find((f) => f.id === uiId);
    if (mode !== "ui" || !file) return;
    const made = await o.uiEditor(file);
    if (mine !== turn) return made.destroy();
    ui = made;
    host.append(ui.element);
    if (ui.panels) side.append(ui.panels.list, ui.panels.props);
  }

  return {
    /** .sefのタブを開いたらそのビューを、ほかのタブならundefinedを渡す */
    set(next?: ScenarioView) {
      if (!view && !next) return;
      const entered = !view && !!next;
      view = next;
      o.root.classList.toggle("sef-mode", !!next);
      preview.hidden = side.hidden = drawer.hidden = !next;
      if (!next) {
        turn++;
        closeUi();
        o.overlay("");
        o.restore();
        return;
      }
      if (entered) {
        o.enter();
        body.append(o.content);
      }
      void render();
    },
  };
}
