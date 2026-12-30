// 構造体ファイル(.struct)の形式と、初期値からの値の作成
import type { ProjectFile } from "./files";

export const FIELD_TYPES = { number: "数値", string: "文字", boolean: "真偽", vector: "ベクトル" } as const;
export interface Field { name: string; type: string; value?: unknown } // type: FIELD_TYPESのキー または "struct:名前"

export const structName = (f: ProjectFile) => f.name.replace(/\.struct$/i, "");

export function parseStruct(code = ""): Field[] {
  if (!code) return [];
  const data = JSON.parse(code);
  if (!Array.isArray(data?.fields)) throw new Error("構造体ファイルの形式が違います");
  return data.fields.filter((f: any) => typeof f?.name === "string" && typeof f.type === "string");
}

/** 初期値が入った新しい値を作る。構造体の中に自分自身があれば、そこはnull */
export function createStruct(files: ProjectFile[], name: string, seen: string[] = []): Record<string, unknown> {
  const file = files.find((f) => f.kind === "struct" && structName(f) === name);
  if (!file) throw new Error(`構造体「${name}」がありません`);
  return Object.fromEntries(parseStruct(file.code).map(({ name: key, type, value }) => {
    if (type.startsWith("struct:")) {
      const child = type.slice(7);
      return [key, [...seen, name].includes(child) ? null : createStruct(files, child, [...seen, name])];
    }
    if (type === "number") return [key, Number(value) || 0];
    if (type === "boolean") return [key, value === true];
    if (type === "vector") {
      const [x, y, z] = Array.isArray(value) ? value.map(Number) : [];
      return [key, { x: x || 0, y: y || 0, z: z || 0 }];
    }
    return [key, String(value ?? "")];
  }));
}
