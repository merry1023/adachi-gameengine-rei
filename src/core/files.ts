import { randomGreeting } from "./greetings";
export interface ProjectFile {
  id: string;
  name: string;
  kind: "folder" | "js" | "bp" | "struct" | "ui" | "sef" | "asset"; // bp=ビジュアルプログラミング, struct=構造体
  data?: string; // インポートしたファイル(data URL)
  blob?: string; // 保存先のID(storage.tsが使う)
  parent?: string;
  favorite?: boolean;
  code?: string; // jsはソース、bpはブロックの内容、structは項目の一覧(JSON)
}

export type Media = "image" | "audio" | "video" | "model" | "text";

/** プレビューできる素材の種類。data URLの種類を優先し、不明なら拡張子で判定する */
export function mediaType(f: ProjectFile): Media | undefined {
  if (f.kind !== "asset") return;
  // 拡張子を先に見る(.tsが動画の種類になるなど、ブラウザの判定が合わないことがある)
  if (/\.(obj|fbx|glb|gltf|vrm|stl)$/i.test(f.name)) return "model";
  if (/\.(txt|md|json|csv|tsv|xml|ya?ml|html?|css|ts|glsl|ini|log|mtl|srt)$/i.test(f.name)) return "text";
  const mime = f.data?.match(/^data:(image|audio|video)\//)?.[1] as Media | undefined;
  if (mime) return mime;
  if (/\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(f.name)) return "image";
  if (/\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(f.name)) return "audio";
  if (/\.(mp4|webm|ogv|mov|m4v)$/i.test(f.name)) return "video";
  if (f.data?.startsWith("data:text/")) return "text";
}

/** 同じフォルダ内で重ならない名前にする */
export function uniqueName(files: ProjectFile[], name: string, parent?: string, self?: string) {
  const ext = name.match(/\.\w+$/)?.[0] ?? "";
  const stem = name.slice(0, name.length - ext.length);
  let result = name;
  for (let n = 2; files.some((f) => f.id !== self && f.parent === parent && f.name === result); n++) result = `${stem} ${n}${ext}`;
  return result;
}

/** 新しいjsファイルの中身 */
export const newScript = () => `function start(obj, game) {
  game.log(${JSON.stringify(randomGreeting())});
}

function update(obj, game, dt) {
}
`;
