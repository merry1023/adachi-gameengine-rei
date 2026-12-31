// 再生ウィンドウ側で行う「エンジン開発者のおすすめ」。ゲーム画面(sandbox)からはページを開けないため
import { ABE_URL, RICKROLL_URL, TRIAL_POST, TRIAL_SITES } from "../core/recommended";
import type { GameData } from "../runtime/player";

// プロジェクトに取り込んだ動画のうち、ファイル名で対応させるもの
const LOCAL = { rickroll: "never gonna give you up", trial: "ディアボロ" };

export function createRecommended(win: Window, focusGame: () => void, data: GameData) {
  const doc = win.document;
  // その動画を使うjs・bpがあれば、ゲーム開始時に読み込んでおく
  const videos: Partial<Record<keyof typeof LOCAL, HTMLVideoElement>> = {};
  for (const kind of Object.keys(LOCAL) as (keyof typeof LOCAL)[]) {
    const used = data.files.some((f) => f.code?.includes(`game.${kind}(`));
    const file = used && data.files.find((f) => f.data?.startsWith("data:video/") && f.name.normalize().toLowerCase().includes(LOCAL[kind]));
    if (!file) continue;
    const video = Object.assign(doc.createElement("video"), { preload: "auto", controls: true, playsInline: true, src: file.data! });
    video.load();
    videos[kind] = video;
  }
  const start = (video: HTMLVideoElement) => {
    video.currentTime = 0;
    void video.play().catch(() => {}); // 自動再生が止められたら、再生ボタンで見る
  };
  let shown: { key: string; element: HTMLElement } | undefined;
  let opened = -Infinity;

  const node = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}) =>
    Object.assign(doc.createElement(tag), props);
  const link = (url: string) => node("a", { href: url, target: "_blank", rel: "noopener noreferrer", textContent: url });
  const close = () => {
    Object.values(videos).forEach((v) => v.pause());
    shown?.element.remove();
    shown = undefined;
    focusGame();
  };
  const show = (key: string, ...children: HTMLElement[]) => {
    if (shown?.key === key) return; // 毎フレーム呼ばれても作り直さない
    Object.values(videos).forEach((v) => v.pause());
    shown?.element.remove();
    const element = node("div", { className: "play-overlay" });
    element.append(...children, node("button", { type: "button", textContent: "✕ 閉じる", onclick: close }));
    shown = { key, element };
    doc.body.append(element);
  };
  // スクリプトから渡る値なので、httpとhttps以外は開かない
  const isWeb = (url: string) => /^https?:\/\//i.test(url);

  return (kind: string, value: string) => {
    if (kind === "rickroll" && value === RICKROLL_URL && videos.rickroll) {
      if (shown?.key === value) return;
      show(value, videos.rickroll, link(value));
      start(videos.rickroll);
    } else if (kind === "rickroll" && isWeb(value)) {
      const id = value.match(/^https?:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/)?.[1];
      if (!id) return show(value, link(value));
      const video = node("iframe", { title: "動画", src: `https://www.youtube.com/embed/${id}?autoplay=1`, allow: "autoplay; fullscreen; encrypted-media", referrerPolicy: "strict-origin-when-cross-origin" });
      show(value, video, link(value));
    } else if (kind === "trial") {
      if (shown?.key === kind) return;
      // Xの埋め込みは自動再生できないので、取り込んだ動画がなければ再生ボタンを押して見る
      const video = videos.trial ?? node("iframe", { title: "動画", src: `https://platform.twitter.com/embed/Tweet.html?id=${TRIAL_POST.split("/").pop()}&theme=dark`, allow: "autoplay; fullscreen; encrypted-media" });
      const sites = node("ul", { className: "play-links" });
      sites.append(...Object.values(TRIAL_SITES).map(([name, url]) => {
        const item = node("li", { textContent: `${name}: ` });
        item.append(link(url));
        return item;
      }));
      show(kind, node("p", { textContent: "これは「試練」だ" }), video, link(TRIAL_POST), sites);
      if (videos.trial) start(videos.trial);
    } else if (kind === "abe") {
      if (win.performance.now() - opened < 2000) return;
      opened = win.performance.now();
      const page = win.open(ABE_URL, "_blank");
      if (page) page.opener = null;
      else show(ABE_URL, node("p", { textContent: "ブラウザに止められました。下のリンクから開いてください。" }), link(ABE_URL));
    }
  };
}
