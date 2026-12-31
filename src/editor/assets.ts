// アセットの使用状況・置き換え・未使用と参照切れの確認
import { mediaType, type ProjectFile } from "../core/files";
import type { Project } from "../core/project";
import { checkAssets, namedIn, references, type Ref } from "../core/refs";
import { button, h } from "./dom";
import { activeDocument } from "./windows";

export interface AssetContext {
  project: Project;
  jump(ref: Ref): void;
  open(file: ProjectFile): void;
  replace(from: ProjectFile, to: ProjectFile): Promise<void>;
}

function panel(title: string, body: (close: () => void) => Node[]) {
  const d = h("dialog", { className: "asset-dialog" });
  const close = () => { d.close(); d.remove(); };
  d.append(h("h2", {}, title), ...body(close), h("div", { className: "row" }, button("閉じる", close)));
  d.onclose = () => d.remove();
  activeDocument().body.append(d);
  d.showModal();
}

const links = (buttons: HTMLElement[], empty: string) =>
  buttons.length ? h("div", { className: "search-list" }, ...buttons) : h("p", {}, empty);

export function showUsage(file: ProjectFile, c: AssetContext) {
  const files = c.project.files ?? [];
  const refs = references(c.project).filter((r) => r.id === file.id);
  const named = namedIn(files, file);
  panel(`「${file.name}」の使用状況`, (close) => {
    const body: Node[] = [
      h("h3", {}, "使っている場所"),
      links(refs.map((r) => button(r.where, () => { close(); c.jump(r); })), "どこにも指定されていません。"),
    ];
    if (named.length) {
      body.push(h("h3", {}, "名前が書かれているファイル"),
        links(named.map((f) => button(f.name, () => { close(); c.open(f); })), ""));
    }
    const type = mediaType(file);
    const others = file.kind === "asset" && type ? files.filter((f) => f !== file && f.kind === "asset" && mediaType(f) === type) : [];
    if (refs.some((r) => r.objectId || r.fileId) && others.length) {
      const select = h("select", { ariaLabel: "置き換え先" }, ...others.map((f) => h("option", { value: f.id }, f.name)));
      body.push(h("h3", {}, "別のアセットに置き換える"), h("div", { className: "row" }, select, button("置き換える", () => {
        close();
        void c.replace(file, others.find((f) => f.id === select.value)!);
      })), h("p", { className: "note" }, "位置・回転・大きさは変わりません。スクリプトに書いた名前は置き換えません。"));
    }
    return body;
  });
}

export function showAssetCheck(c: AssetContext) {
  const { unused, broken } = checkAssets(c.project);
  panel("アセットの確認", (close) => [
    h("h3", {}, `参照切れ(${broken.length})`),
    links(broken.map((r) => button(`${r.where}: 削除されたファイルを参照しています`, () => { close(); c.jump(r); })), "ありません。"),
    h("h3", {}, `未使用かもしれないアセット(${unused.length})`),
    links(unused.map(({ file, companion }) => button(companion ? `${file.name}(3Dモデルが読み込むかもしれません)` : file.name,
      () => { close(); showUsage(file, c); })), "ありません。"),
    h("p", { className: "note" }, "スクリプトで名前を組み立てて使っている場合は、見つけられません。"),
  ]);
}
