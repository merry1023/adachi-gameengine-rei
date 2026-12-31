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
    if (kind === "rickroll" && isWeb(value)) {
      const id = value.match(/^https?:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/)?.[1];
      if (!id) return show(value, link(value));
      const video = node("iframe", { title: "動画", src: `https://www.youtube.com/embed/${id}?autoplay=1`, allow: "autoplay; fullscreen; encrypted-media", referrerPolicy: "strict-origin-when-cross-origin" });
      show(value, video, link(value));
    } else if (kind === "trial" && Object.hasOwn(TRIAL_SITES, value)) {
      // Xの埋め込みは自動再生できないので、再生ボタンを押して見る
      const [name, url] = TRIAL_SITES[value];
      const video = node("iframe", { title: "動画", src: `https://platform.twitter.com/embed/Tweet.html?id=${TRIAL_POST.split("/").pop()}&theme=dark`, allow: "autoplay; fullscreen; encrypted-media" });
      const site = node("p", { textContent: `${name}: ` });
      site.append(link(url));
      show(value, node("p", { textContent: "これは「試練」だ" }), video, link(TRIAL_POST), site);
    } else if (kind === "abe") {
      if (win.performance.now() - opened < 2000) return;
      opened = win.performance.now();
      const page = win.open(ABE_URL, "_blank");
      if (page) page.opener = null;
      else show(ABE_URL, node("p", { textContent: "ブラウザに止められました。下のリンクから開いてください。" }), link(ABE_URL));
    }
  };
}
