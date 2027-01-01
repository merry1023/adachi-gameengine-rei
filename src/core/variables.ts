// 変数管理で登録する変数
export const VARIABLE_TYPES = { number: "数値", string: "文字", boolean: "真偽" } as const;
export type VariableType = keyof typeof VARIABLE_TYPES;
export interface Variable { id: string; name: string; type: VariableType; value: number | string | boolean }

export const convert = (v: unknown, type: VariableType) =>
  type === "number" ? (Number.isFinite(Number(v)) ? Number(v) : 0) : type === "boolean" ? v === true || v === "true" || Number(v) > 0 : String(v);

/** 名前 → 初期値 */
export const initialValues = (list: Variable[] = []) =>
  Object.fromEntries(list.map((v) => [v.name, convert(v.value, v.type)])) as Record<string, unknown>;
