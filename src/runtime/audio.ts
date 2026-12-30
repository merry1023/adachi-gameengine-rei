// スクリプトから鳴らすBGMと効果音。BGMは1つだけ、効果音は重ねて鳴らせる
import type { ProjectFile } from "../core/files";

export interface AudioInfo {
  title: string; artist: string; album: string; composer: string; year: string; lyrics: string;
  picture: string; // data URL(なければ空)
  duration: number;
}
const EMPTY: AudioInfo = { title: "", artist: "", album: "", composer: "", year: "", lyrics: "", picture: "", duration: 0 };

export function createGameAudio(files: ProjectFile[], info: Record<string, AudioInfo> = {}) {
  const urls = new Map<string, string>();
  const effects = new Set<HTMLAudioElement>();
  let bgm: { id: string; el: HTMLAudioElement } | undefined;
  let bgmPaused = false;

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

  return {
    /** 今のBGMを止めて切り替える。同じ曲が流れている間は何もしない(毎フレーム呼んでも途切れない) */
    bgm(name: unknown) {
      const file = find(name);
      if (bgm?.id === file.id && !bgmPaused) return;
      bgm?.el.pause();
      bgm = { id: file.id, el: new Audio(url(file)) };
      bgm.el.loop = true;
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
      effects.add(el);
      el.onended = () => effects.delete(el);
      play(el);
    },
    stopSe() { effects.forEach((el) => el.pause()); effects.clear(); },
    info: (name: unknown): AudioInfo => ({ ...(info[find(name).id] ?? EMPTY) }),
  };
}
