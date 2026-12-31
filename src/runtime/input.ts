// キーボードとマウス。「押した瞬間」「離した瞬間」は1フレームの間だけ真になる
export function createInput(canvas: HTMLCanvasElement) {
  const held = new Set<string>(), pressed = new Set<string>(), released = new Set<string>();
  /** x・yは画面左上からの位置(px)、nx・nyは中央を0にした-1〜1(上が+) */
  const mouse = { x: 0, y: 0, nx: 0, ny: 0, dx: 0, dy: 0, wheel: 0, inside: false };
  const down = (code: string) => { if (!held.has(code)) pressed.add(code); held.add(code); };
  const up = (code: string) => { if (held.delete(code)) released.add(code); };
  const move = (e: PointerEvent) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouse.nx = (e.clientX / innerWidth) * 2 - 1;
    mouse.ny = 1 - (e.clientY / innerHeight) * 2;
    mouse.inside = true;
  };
  addEventListener("keydown", (e) => {
    down(e.code);
    e.preventDefault();
    // ログの引き出しを出す。Ctrl+Tabはブラウザが使うので、Tabを先に押す
    if (e.code === "KeyL" && e.ctrlKey && (held.has("Tab") || e.shiftKey)) parent.postMessage({ egm: "drawer" }, "*");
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
    mouse,
    /** フレームの終わりに呼ぶ */
    endFrame() {
      pressed.clear();
      released.clear();
      mouse.dx = mouse.dy = mouse.wheel = 0;
    },
  };
}
