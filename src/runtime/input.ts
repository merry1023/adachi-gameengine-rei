// キーボードとマウス。「押した瞬間」「離した瞬間」は1フレームの間だけ真になる
/** 音量・明るさ・メディアのキー。端末側の操作なので奪わない */
export const isSystemKey = (e: KeyboardEvent) => /^(AudioVolume|Volume|Media|Brightness)/.test(e.code) || /^(AudioVolume|Media|Brightness)/.test(e.key);

/** Ctrl+Shiftを押したまま D→E→V と押したらtrueになる判定を作る */
export function createDevKey() {
  let step = 0;
  return (e: KeyboardEvent, open: () => void) => {
    if (!e.ctrlKey || !e.shiftKey) { step = 0; return; }
    if (e.repeat || e.key === "Control" || e.key === "Shift") return;
    e.preventDefault(); // ブックマークなどのブラウザ操作を出さない
    step = e.code === ["KeyD", "KeyE", "KeyV"][step] ? step + 1 : e.code === "KeyD" ? 1 : 0;
    if (step === 3) { step = 0; open(); }
  };
}

export function createInput(canvas: HTMLCanvasElement) {
  const held = new Set<string>(), pressed = new Set<string>(), released = new Set<string>();
  /** x・yは画面左上からの位置(px)、nx・nyは中央を0にした-1〜1(上が+) */
  const mouse = { x: 0, y: 0, nx: 0, ny: 0, dx: 0, dy: 0, wheel: 0, inside: false };
  const devKey = createDevKey();
  const down = (code: string) => { if (!held.has(code)) pressed.add(code); held.add(code); };
  const up = (code: string) => { if (held.delete(code)) released.add(code); };
  const move = (e: PointerEvent) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouse.nx = (e.clientX / innerWidth) * 2 - 1;
    mouse.ny = 1 - (e.clientY / innerHeight) * 2;
    mouse.inside = true;
  };
  const typing = (e: Event) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
  addEventListener("focusin", (e) => { if (typing(e)) [...held].forEach(up); });
  addEventListener("keydown", (e) => {
    if (typing(e) || isSystemKey(e)) return; // 入力欄への文字入力はゲームの操作にしない
    down(e.code);
    e.preventDefault();
    devKey(e, () => parent.postMessage({ egm: "drawer" }, "*"));
  });
  addEventListener("keyup", (e) => up(e.code));
  addEventListener("blur", () => [...held].forEach(up));
  canvas.addEventListener("pointermove", (e) => { move(e); mouse.dx += e.movementX; mouse.dy += e.movementY; });
  canvas.addEventListener("pointerdown", (e) => { move(e); down(`Mouse${e.button}`); });
  addEventListener("pointerup", (e) => up(`Mouse${e.button}`));
  addEventListener("pointercancel", () => [0, 1, 2].forEach((b) => up(`Mouse${b}`)));
  canvas.addEventListener("pointerleave", () => { mouse.inside = false; });
  canvas.addEventListener("wheel", (e) => { mouse.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });

  return {
    isDown: (code: string) => held.has(code),
    isPressed: (code: string) => pressed.has(code),
    isReleased: (code: string) => released.has(code),
    /** このフレームで押されたキーの名前(KeyA・Space・Mouse0 など)。なければ空文字 */
    lastPressed: () => [...pressed].at(-1) ?? "",
    mouse,
    /** タッチ操作の部品から、キーを押した・離した扱いにする */
    virtual(code: string, on: boolean) { on ? down(code) : up(code); },
    /** フレームの終わりに呼ぶ */
    endFrame() {
      pressed.clear();
      released.clear();
      mouse.dx = mouse.dy = mouse.wheel = 0;
    },
  };
}
