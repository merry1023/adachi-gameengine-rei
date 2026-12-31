// 再生ウィンドウ側で行う「エンジン開発者のおすすめ」。ゲーム画面(sandbox)からはページを開けないため
import { ABE_URL, TRIAL_POST, TRIAL_SITES } from "../core/recommended";

export function createRecommended(win: Window, focusGame: () => void) {
  const doc = win.document;
  let shown: { key: string; element: HTMLElement } | undefined;
  let opened = -Infinity;

  const node = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}) =>
    Object.assign(doc.createElement(tag), props);
  const link = (url: string) => node("a", { href: url, target: "_blank", rel: "noopener noreferrer", textContent: url });
  const close = () => {
    shown?.element.remove();
    shown = undefined;
    focusGame();
  };
  const show = (key: string, ...children: HTMLElement[]) => {
    if (shown?.key === key) return; // 毎フレーム呼ばれても作り直さない
    shown?.element.remove();
    const element = node("div", { className: "play-overlay" });
    element.append(...children, node("button", { type: "button", textContent: "✕ 閉じる", onclick: close }));
    shown = { key, element };
    doc.body.append(element);
  };
  // スクリプトから渡る値なので、httpとhttps以外は開かない
  const isWeb = (url: string) => /^https?:\/\//i.test(url);

  return (kind: string, value: string) => {
    if (kind === "rickroll" || kind === "trial") {
      // どちらもURLの埋め込みで再生する。リックロールは公式のYouTube、試練は元の投稿
      const key = kind === "trial" ? kind : value;
      if (shown?.key === key) return;
      const links: [string, string][] = kind === "trial"
        ? [["元の投稿", TRIAL_POST], ...Object.values(TRIAL_SITES)]
        : isWeb(value) ? [["リンク", value]] : [];
      const list = node("ul", { className: "play-links" });
      list.append(...links.map(([name, url]) => {
        const item = node("li", { textContent: `${name}: ` });
        item.append(link(url));
        return item;
      }));
      const embed = (src: string) => node("iframe", { title: "動画", className: "play-video", src, allow: "autoplay; fullscreen; encrypted-media", referrerPolicy: "strict-origin-when-cross-origin" });
      const id = value.match(/^https?:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/)?.[1];
      const video = kind === "trial"
        ? embed(`https://platform.twitter.com/embed/Tweet.html?id=${TRIAL_POST.split("/").pop()}&theme=dark`)
        : id ? embed(`https://www.youtube.com/embed/${id}?autoplay=1`) : undefined;
      // 投稿の埋め込みは中の再生ボタンを押すので、URLを重ねずに下へ並べる
      if (video && kind === "trial") video.className = "";
      show(key, ...(video ? [video] : []), list);
      if (video) doc.documentElement.requestFullscreen().catch(() => {}); // 止められても、ウィンドウいっぱいには表示される
    } else if (kind === "abe") {
      if (win.performance.now() - opened < 2000) return;
      opened = win.performance.now();
      const page = win.open(ABE_URL, "_blank");
      if (page) page.opener = null;
      else show(ABE_URL, node("p", { textContent: "ブラウザに止められました。下のリンクから開いてください。" }), link(ABE_URL));
    }
  };
}
