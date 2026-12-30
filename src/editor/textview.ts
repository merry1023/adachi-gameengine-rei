// 文字列ファイル(md・txtなど)の編集。素材はdata URLのまま保存する
import type { ProjectFile } from "../core/files";
import { createCodeView } from "./code";
import { h } from "./dom";

function decode(data: string) {
  const binary = atob(data.slice(data.indexOf(",") + 1));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes), sjis: false };
  } catch {
    return { text: new TextDecoder("shift_jis").decode(bytes), sjis: true };
  }
}

function encode(text: string, mime: string) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(binary)}`;
}

export function createTextView(file: ProjectFile, onChange: () => void) {
  const { text, sjis } = decode(file.data!);
  const newline = text.includes("\r\n") ? "\r\n" : "\n"; // 改行コードは元のまま保存する
  const mime = file.data!.match(/^data:(text\/[\w.+-]+)/)?.[1] ?? "text/plain";
  const view = createCodeView(text, (next) => {
    file.data = encode(next.replaceAll("\n", newline), mime);
  }, onChange, false);
  if (!sjis) return view;
  const element = h("div", { className: "preview" },
    h("p", { className: "note" }, "Shift_JISとして開いています。編集すると UTF-8 で保存されます。"), view.element);
  return { element, focus: view.focus, destroy() { view.destroy(); element.remove(); } };
}
