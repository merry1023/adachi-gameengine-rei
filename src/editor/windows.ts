// 別ウィンドウに分けた場合も、キー操作やクリックがどのウィンドウでも届くようにする
type Entry = [string, EventListener, AddEventListenerOptions];
const windows = new Set<Window>([window]);
const entries = new Set<Entry>();
let active: Document = document;

/** addEventListenerと同じ。後から開いたウィンドウにも付ける */
export function listenAll<K extends keyof WindowEventMap>(type: K, fn: (e: WindowEventMap[K]) => void, options: AddEventListenerOptions = {}) {
  const entry: Entry = [type, fn as EventListener, options];
  entries.add(entry);
  windows.forEach((w) => w.addEventListener(...entry));
  options.signal?.addEventListener("abort", () => entries.delete(entry));
  return () => {
    entries.delete(entry);
    windows.forEach((w) => w.removeEventListener(...entry));
  };
}

/** 本体と、別ウィンドウに分けた分の画面 */
export const allDocuments = () => [...windows].filter((w) => !w.closed).map((w) => w.document);

/** 最後に操作したウィンドウ(ダイアログを出す先) */
export const activeDocument = () => (active.defaultView && !active.defaultView.closed ? active : document);
for (const type of ["pointerdown", "keydown", "contextmenu"] as const)
  listenAll(type, (e) => { active = (e.currentTarget as Window).document; }, { capture: true });

/** ブラウザ(OS)の右クリックメニューを出さない */
export const blockContextMenu = () => listenAll("contextmenu", (e) => e.preventDefault(), { capture: true });

/** sharedがfalseなら、エディタのキー操作を付けない(再生ウィンドウ) */
export function openWindow(title: string, width: number, height: number, shared = true) {
  const win = width ? window.open("", "", `popup,width=${Math.round(width)},height=${Math.round(height)}`) : window.open("", "_blank"); // 大きさ0ならタブ
  if (!win) return;
  win.document.title = title;
  for (const style of document.querySelectorAll<HTMLElement>('style, link[rel="stylesheet"]')) {
    const copy = win.document.importNode(style, true) as HTMLLinkElement;
    if (copy.href) copy.href = (style as HTMLLinkElement).href; // about:blankでは相対パスが使えない
    win.document.head.append(copy);
  }
  if (shared) {
    windows.add(win);
    entries.forEach((entry) => win.addEventListener(...entry));
  }
  return win;
}

export function closeWindow(win: Window) {
  windows.delete(win);
  if (!win.closed) win.close();
}
