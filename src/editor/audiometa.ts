// 音声ファイルに入っている曲の情報を読む
import type { AudioInfo } from "../runtime/audio";

/** 古い日本語のMP3はShift_JISで書かれていることがあり、そのままだと文字化けする */
function repair(text: string) {
  if (!/^[\x00-\xff]*$/.test(text) || (text.match(/[\x80-\xff]/g)?.length ?? 0) < 2) return text;
  try {
    const next = new TextDecoder("shift_jis", { fatal: true }).decode(Uint8Array.from(text, (c) => c.charCodeAt(0)));
    return /[\u3040-\u30ff\u4e00-\u9fff]/.test(next) ? next : text;
  } catch {
    return text;
  }
}

const cache = new Map<string, Promise<AudioInfo>>();

async function read(data: string): Promise<AudioInfo> {
  const { parseBlob } = await import("music-metadata");
  const { common, format } = await parseBlob(await (await fetch(data)).blob());
  const picture = common.picture?.[0];
  let image = "";
  if (picture?.format.startsWith("image/")) {
    let binary = "";
    for (let i = 0; i < picture.data.length; i += 0x8000) binary += String.fromCharCode(...picture.data.subarray(i, i + 0x8000));
    image = `data:${picture.format};base64,${btoa(binary)}`;
  }
  const lyrics = (common.lyrics ?? []).map((l: any) => typeof l === "string" ? l : l.text || l.syncText?.map((s: any) => s.text).join("\n") || "");
  return {
    title: repair(common.title ?? ""),
    artist: repair(common.artists?.join(", ") || common.artist || ""),
    album: repair(common.album ?? ""),
    composer: repair(common.composers?.join(", ") ?? ""),
    year: common.year ? String(common.year) : "",
    lyrics: repair(lyrics.filter(Boolean).join("\n\n")),
    picture: image,
    duration: format.duration ?? 0,
  };
}

export function audioInfo(data: string) {
  if (!cache.has(data)) cache.set(data, read(data));
  return cache.get(data)!;
}
