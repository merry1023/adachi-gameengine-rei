import { createProject, parseProject, type Project } from "../core/project";
import { deleteProject, listProjects, saveProject } from "../core/storage";
import { button, dialog, h } from "./dom";

const field = (label: string, input: HTMLElement) => h("label", {}, label, input);

export async function renderHome(root: HTMLElement) {
  const projects = await listProjects();
  const refresh = () => renderHome(root);

  const create = async () => {
    const name = h("input", { required: true, value: "新しいゲーム", maxLength: 60 });
    if (!(await dialog("新規プロジェクト", "作成", field("名前", name)))) return;
    const p = createProject(name.value.trim() || "新しいゲーム");
    await saveProject(p);
    location.hash = `edit-${p.id}`;
  };

  const file = h("input", { type: "file", accept: ".json", hidden: true });
  file.onchange = async () => {
    try {
      await saveProject(parseProject(await file.files![0].text()));
      refresh();
    } catch {
      alert("読み込めませんでした。easygame-makerで書き出したファイルを選んでください。");
    }
  };

  const settings = async (p: Project) => {
    const name = h("input", { required: true, value: p.name, maxLength: 60 });
    const desc = h("textarea", { value: p.description, rows: 3 });
    const size = (v: number) => h("input", { type: "number", min: "160", max: "7680", required: true, value: String(v) });
    const w = size(p.screen.width), ht = size(p.screen.height);
    const start = h("select", {}, ...p.levels.map((l) => h("option", { value: l.id }, l.name)));
    start.value = p.startLevelId;
    if (!(await dialog("プロジェクト設定", "保存", field("名前", name), field("説明", desc),
      field("画面の幅", w), field("画面の高さ", ht), field("開始レベル", start)))) return;
    await saveProject({ ...p, name: name.value.trim() || p.name, description: desc.value,
      screen: { width: Number(w.value), height: Number(ht.value) }, startLevelId: start.value });
    refresh();
  };

  const download = (p: Project) => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(p)], { type: "application/json" }));
    h("a", { href: url, download: `${p.name.replace(/[\\/:*?"<>|]/g, "_")}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const row = (p: Project) => h("li", {},
    h("a", { href: `#edit-${p.id}`, className: "title" }, p.name),
    h("p", {}, p.description || `更新 ${new Date(p.updatedAt).toLocaleString("ja-JP")}`),
    h("div", { className: "actions" },
      button("設定", () => settings(p)),
      button("複製", async () => {
        await saveProject({ ...structuredClone(p), id: crypto.randomUUID(), name: `${p.name} のコピー` });
        refresh();
      }),
      button("ファイルに保存", () => download(p)),
      button("削除", async () => {
        if (!(await dialog(`「${p.name}」を削除しますか?`, "削除する", h("p", {}, "元に戻せません。")))) return;
        await deleteProject(p.id);
        refresh();
      }, "danger")));

  root.replaceChildren(
    h("header", {}, h("h1", {}, "easygame-maker"),
      button("アカウント", () => void dialog("アカウント", "閉じる",
        h("p", {}, "ログインは今後対応します。今はプロジェクトがこのブラウザ内に保存されます。")))),
    h("main", { className: "home" },
      h("div", { className: "bar" }, h("h2", {}, "プロジェクト"),
        button("ファイルを読み込む", () => file.click()), button("新規プロジェクト", create, "primary"), file),
      projects.length
        ? h("ul", {}, ...projects.map(row))
        : h("p", { className: "empty" }, "まだプロジェクトがありません。「新規プロジェクト」から始めましょう。")));
}
