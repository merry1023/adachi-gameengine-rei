// 構造体ファイルの編集画面
import type { ProjectFile } from "../core/files";
import { FIELD_TYPES, parseStruct, structName, type Field } from "../core/struct";
import { button, h } from "./dom";

export function createStructView(file: ProjectFile, files: () => ProjectFile[], onChange: () => void) {
  const element = h("div", { className: "preview struct" });
  let fields: Field[];
  try {
    fields = parseStruct(file.code);
  } catch {
    // 読めない内容を上書きしないように、編集させない
    element.append(h("p", { className: "note" }, "この構造体ファイルは読み込めませんでした(内容は変更しません)。"));
    return { element, focus() {}, destroy: () => element.remove() };
  }
  const save = () => {
    file.code = JSON.stringify({ fields }, null, 2);
    onChange();
  };
  const unique = (name: string, self?: Field) => {
    const base = name.trim() && name.trim() !== "__proto__" ? name.trim() : "項目";
    let result = base;
    for (let n = 2; fields.some((f) => f !== self && f.name === result); n++) result = `${base}${n}`;
    return result;
  };
  const valueInput = (f: Field) => {
    if (f.type.startsWith("struct:")) return h("span", { className: "note" }, "構造体の初期値を使います");
    if (f.type === "boolean") return h("input", { type: "checkbox", ariaLabel: "初期値", checked: f.value === true,
      onchange: (e: Event) => { f.value = (e.target as HTMLInputElement).checked; save(); } });
    if (f.type === "vector") {
      const v = Array.isArray(f.value) ? f.value : [0, 0, 0];
      return h("span", { className: "row" }, ...["X", "Y", "Z"].map((axis, i) => h("input", { type: "number", ariaLabel: `初期値${axis}`, value: String(v[i] ?? 0),
        onchange: (e: Event) => { v[i] = (e.target as HTMLInputElement).valueAsNumber || 0; f.value = v; save(); } })));
    }
    return h("input", { type: f.type === "number" ? "number" : "text", ariaLabel: "初期値", value: String(f.value ?? ""),
      onchange: (e: Event) => { const input = e.target as HTMLInputElement; f.value = f.type === "number" ? input.valueAsNumber || 0 : input.value; save(); } });
  };
  function render() {
    const others = files().filter((x) => x.kind === "struct" && x.id !== file.id).map(structName);
    const rows = fields.map((f, i) => {
      const name = h("input", { value: f.name, ariaLabel: "項目名", maxLength: 60 });
      name.onchange = () => { f.name = unique(name.value, f); save(); render(); };
      const type = h("select", { ariaLabel: "型" }, ...Object.entries(FIELD_TYPES).map(([value, label]) => h("option", { value }, label)),
        ...others.map((n) => h("option", { value: `struct:${n}` }, `構造体: ${n}`)));
      type.value = f.type;
      type.onchange = () => { f.type = type.value; delete f.value; save(); render(); };
      const up = button("↑", () => { [fields[i - 1], fields[i]] = [f, fields[i - 1]]; save(); render(); });
      up.disabled = i === 0;
      return h("tr", {}, h("td", {}, name), h("td", {}, type), h("td", {}, valueInput(f)),
        h("td", {}, up, button("✕", () => { fields.splice(i, 1); save(); render(); }, "danger")));
    });
    element.replaceChildren(
      h("p", { className: "note" }, `構造体「${structName(file)}」。名前や項目名を変えたら、使っているブロックも置き直してください。`),
      h("table", {}, h("tr", {}, ...["項目名", "型", "初期値", ""].map((t) => h("th", {}, t))), ...rows),
      h("div", {}, button("＋ 項目を追加", () => { fields.push({ name: unique("項目"), type: "number" }); save(); render(); }, "primary")));
  }
  render();
  // 他の構造体が増減したら、型の候補を作り直す
  return { element, focus() {}, show: render, destroy: () => element.remove() };
}
