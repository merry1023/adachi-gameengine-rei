// バックアップの一覧から選んで復元する
import { listBackups, restoreBackup } from "../core/storage";
import { confirmDialog, dialog, h } from "./dom";

export async function restoreDialog(id: string) {
  const list = await listBackups(id);
  if (!list.length) {
    await dialog("バックアップから復元", "閉じる", h("p", {}, "バックアップはまだありません。"));
    return;
  }
  const select = h("select", {}, ...list.map((b, i) => h("option", { value: String(i) },
    `${new Date(b.at).toLocaleString("ja-JP")}(ファイル${b.project.files?.length ?? 0}件)`)));
  if (!(await confirmDialog("バックアップから復元しても大丈夫か。", h("label", {}, "戻す時点", select),
    h("p", {}, "今の状態もバックアップに残ります。復元後はページを読み込み直します。")))) return;
  await restoreBackup(list[Number(select.value)]);
  location.reload();
}
