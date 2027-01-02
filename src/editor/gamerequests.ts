// ゲームからの依頼(アラート・通知・URL・権限)を再生タブで処理する
const NAMES: Record<string, string> = { notification: "通知", popup: "ポップアップ(新しいタブ)", fullscreen: "全画面表示" };

export function createGameRequests(win: Window, reply: (id: number, ok: boolean) => void, focusGame: () => void) {
  const doc = win.document;
  let shown: HTMLElement | undefined, opened = 0;
  const node = (tag: string, text = "") => Object.assign(doc.createElement(tag), { textContent: text });
  /** 画面に重ねる箱。同時に出すのは1つだけ */
  const box = (lines: (string | Node)[], buttons: [string, () => void][]) => {
    if (shown) return false;
    const gate = Object.assign(doc.createElement("div"), { className: "fullscreen-gate popup-gate" });
    gate.append(...lines.map((l) => (typeof l === "string" ? node("p", l) : l)), ...buttons.map(([label, run]) => {
      const b = Object.assign(doc.createElement("button"), { type: "button", textContent: label });
      b.onclick = () => { gate.remove(); shown = undefined; run(); focusGame(); };
      return b;
    }));
    doc.body.append((shown = gate));
    return true;
  };
  const openUrl = (url: string) => {
    if (!/^https?:\/\//i.test(url) || Date.now() - opened < 1000) return; // 連続で開かない
    opened = Date.now();
    const tab = win.open("", "_blank");
    if (tab) {
      tab.opener = null;
      tab.location.href = url;
      return;
    }
    const link = Object.assign(doc.createElement("a"), { href: url, textContent: url, target: "_blank", rel: "noopener noreferrer" });
    box(["新しいタブが止められました。リンクから開けます。", link], [["閉じる", () => {}]]);
  };

  return (kind: string, text: string, id: number) => {
    const N = (win as Window & typeof globalThis).Notification;
    if (kind === "openUrl") return openUrl(text);
    if (kind === "alert") return void box(["ゲームからのお知らせ", text], [["OK", () => reply(id, true)]]) ;
    if (kind === "notify") {
      try {
        if (N?.permission === "granted") new N("ゲームからの通知", { body: text });
      } catch { /* この端末では通知を出せない */ }
      return reply(id, N?.permission === "granted");
    }
    if (!Object.hasOwn(NAMES, text)) return reply(id, false);
    // 通知はブラウザが一度決めると聞き直せないので、黙って終わらせず結果を知らせる
    if (text === "notification" && (!N || N.permission !== "default")) {
      const granted = N?.permission === "granted";
      const why = !N ? "このブラウザは通知に対応していません。"
        : granted ? "通知はすでに許可されています。"
        : "通知はブロックされています。アドレスバー左のサイト設定で通知を許可してから、再生し直してください。";
      if (!box([why], [["OK", () => reply(id, granted)]])) reply(id, granted);
      return;
    }
    const allow = () => {
      if (text === "notification") void N.requestPermission().then((r) => reply(id, r === "granted"));
      else if (text === "fullscreen") void doc.documentElement.requestFullscreen().then(() => reply(id, true), () => reply(id, false));
      else {
        const probe = win.open("", "_blank");
        probe?.close();
        reply(id, !!probe);
      }
    };
    const note = text === "popup" ? "常に許可するには、アドレスバーからこのサイトのポップアップを許可してください。" : "";
    if (!box([`このゲームが「${NAMES[text]}」の許可を求めています。`, note], [["許可する", allow], ["許可しない", () => reply(id, false)]])) reply(id, false);
  };
}
