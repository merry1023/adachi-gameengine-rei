// スクリプトから鳴らすBGMと効果音。BGMは1つだけ、効果音は重ねて鳴らせる
import type { ProjectFile } from "../core/files";

export interface AudioInfo {
  title: string; artist: string; album: string; composer: string; year: string; lyrics: string;
  picture: string; // data URL(なければ空)
  duration: number;
  lines?: [number, string][]; // 時刻付きの歌詞(秒, 文字)
}
const EMPTY: AudioInfo = { title: "", artist: "", album: "", composer: "", year: "", lyrics: "", picture: "", duration: 0, lines: [] };

export function createGameAudio(files: ProjectFile[], info: Record<string, AudioInfo> = {}) {
  const urls = new Map<string, string>();
  const effects = new Set<HTMLAudioElement>();
  let bgm: { id: string; el: HTMLAudioElement } | undefined;
  let bgmPaused = false;
  const volume = { bgm: 1, se: 1 };

  const find = (name: unknown) => {
    const wanted = String(name);
    const list = files.filter((f) => f.kind === "asset" && f.data?.startsWith("data:audio/"));
    const file = list.find((f) => f.name === wanted) ?? list.find((f) => f.name.replace(/\.\w+$/, "") === wanted);
    if (!file) throw new Error(`音声ファイル「${wanted}」がありません`);
    return file;
  };
  // data URLのままだと位置の移動ができないことがあるのでBlob URLにする
  const url = (f: ProjectFile) => {
    if (!urls.has(f.id)) {
      const [head, body] = f.data!.split(",");
      const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
      urls.set(f.id, URL.createObjectURL(new Blob([bytes], { type: head.slice(5).split(";")[0] })));
    }
    return urls.get(f.id)!;
  };
  const play = (el: HTMLAudioElement) => void el.play().catch(() => {});
  // ブラウザが自動再生を止めた場合は、次の操作で鳴らす
  const resume = () => { if (bgm && !bgmPaused && bgm.el.paused && !bgm.el.ended) play(bgm.el); };
  addEventListener("pointerdown", resume);
  addEventListener("keydown", resume);
  const seek = (seconds: number) => {
    if (!bgm || !Number.isFinite(seconds)) return;
    const end = bgm.el.duration;
    bgm.el.currentTime = Math.max(0, Number.isFinite(end) ? Math.min(end, seconds) : seconds);
  };

  const lines = (name: unknown) => info[find(name).id]?.lines ?? [];
  /** n番目(1始まり)のフレーズ */
  const phrase = (name: unknown, n: unknown) => {
    const list = lines(name), found = list[Number(n) - 1];
    if (!list.length) throw new Error(`「${name}」には時刻付きの歌詞がありません`);
    if (!found) throw new Error(`フレーズ番号は1〜${list.length}です`);
    return found;
  };

  return {
    lyricCount: (name: unknown) => lines(name).length,
    lyricText: (name: unknown, n: unknown) => phrase(name, n)[1],
    lyricTime: (name: unknown, n: unknown) => phrase(name, n)[0],
    /** 直前のフレーズとの差(秒)。1番目は曲の頭からの秒数 */
    lyricGap: (name: unknown, n: unknown) =>
      Math.round((phrase(name, n)[0] - (Number(n) > 1 ? phrase(name, Number(n) - 1)[0] : 0)) * 1000) / 1000,
    /** 今のBGMを止めて切り替える。同じ曲が流れている間は何もしない(毎フレーム呼んでも途切れない) */
    bgm(name: unknown) {
      const file = find(name);
      if (bgm?.id === file.id) return; // 一時停止中も、頭から鳴らし直さない
      bgm?.el.pause();
      bgm = { id: file.id, el: new Audio(url(file)) };
      bgm.el.loop = true;
      bgm.el.volume = volume.bgm;
      bgmPaused = false;
      play(bgm.el);
    },
    pauseBgm() { bgmPaused = true; bgm?.el.pause(); },
    resumeBgm() { bgmPaused = false; if (bgm) play(bgm.el); },
    restartBgm() { seek(0); this.resumeBgm(); },
    stopBgm() { bgm?.el.pause(); bgm = undefined; },
    seekBgm: (seconds: number) => seek(Number(seconds)),
    skipBgm: (seconds: number) => seek((bgm?.el.currentTime ?? 0) + Number(seconds)),
    bgmTime: () => bgm?.el.currentTime ?? 0,
    se(name: unknown) {
      const el = new Audio(url(find(name)));
      // 鳴らしすぎで重くならないように、古いものから止める
      if (effects.size >= 32) { const first = effects.values().next().value!; first.pause(); effects.delete(first); }
      el.volume = volume.se;
      effects.add(el);
      el.onended = () => effects.delete(el);
      play(el);
    },
    stopSe() { effects.forEach((el) => el.pause()); effects.clear(); },
    /** BGM・効果音の音量(0〜1)。これから鳴らす音にも効く */
    setVolume(kind: "bgm" | "se", value: number) {
      volume[kind] = value;
      if (kind === "se") effects.forEach((el) => (el.volume = value));
      else if (bgm) bgm.el.volume = value;
    },
    info: (name: unknown): AudioInfo => ({ ...(info[find(name).id] ?? EMPTY) }),
  };
}
