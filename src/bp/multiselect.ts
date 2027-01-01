// ブロックの複数選択。BかShiftを押しながら引っ張った四角で選び、まとめて移動・削除する
import * as Blockly from "blockly/core";
import { h } from "../editor/dom";

type Block = Blockly.BlockSvg;

export function createMultiSelect(ws: Blockly.WorkspaceSvg, stage: HTMLElement) {
  const selected = new Set<Block>();
  let bKey = false;
  const abort = new AbortController();
  const { signal } = abort;

  const mark = (block: Block, on: boolean) => {
    if (on) selected.add(block);
    else selected.delete(block);
    block.getSvgRoot()?.classList.toggle("egm-multi", on);
  };
  const clear = () => [...selected].forEach((b) => mark(b, false));
  const alive = () => {
    selected.forEach((b) => { if (b.isDisposed()) selected.delete(b); });
    return [...selected];
  };
  /** 選んだブロックの中に入っているか(親と一緒に動くもの) */
  const inside = (block: Block) => {
    for (let child: Block = block, p = block.getParent() as Block | null; p; child = p, p = p.getParent() as Block | null)
      if (selected.has(p) && p.getNextBlock() !== child) return true;
    return false;
  };

  /**
   * 選んでいないブロックから切り離して、選んだかたまりの先頭を返す。
   * 抜いた場所の前後はつなぎ直す
   */
  const detach = () => {
    const heads = alive().filter((b) => {
      const previous = b.getPreviousBlock() as Block | null;
      return !inside(b) && !(previous && previous.getNextBlock() === b && selected.has(previous));
    });
    for (const head of heads) {
      let tail = head;
      while (tail.getNextBlock() && selected.has(tail.getNextBlock() as Block)) tail = tail.getNextBlock() as Block;
      const after = tail.getNextBlock() as Block | null;
      after?.previousConnection!.disconnect();
      const before = head.previousConnection?.targetConnection;
      head.unplug(false);
      if (after && before) before.connect(after.previousConnection!);
    }
    return heads;
  };

  const blockAt = (target: EventTarget | null) => {
    const root = (target as Element).closest?.(".blocklyDraggable");
    return ws.getAllBlocks(false).find((b) => b.getSvgRoot() === root && !b.isShadow()) as Block | undefined;
  };

  /** ポインタを離すまで追いかける */
  const track = (down: PointerEvent, move: (e: PointerEvent) => void, end: (e: PointerEvent) => void) => {
    const drag = new AbortController();
    signal.addEventListener("abort", () => drag.abort(), { signal: drag.signal });
    const finish = (e: PointerEvent) => { drag.abort(); end(e); };
    addEventListener("pointermove", (e) => { if (e.pointerId === down.pointerId) move(e); }, { capture: true, signal: drag.signal });
    for (const type of ["pointerup", "pointercancel"] as const)
      addEventListener(type, (e) => { if (e.pointerId === down.pointerId) finish(e); }, { capture: true, signal: drag.signal });
  };

  const selectBox = (down: PointerEvent) => {
    const box = h("div", { className: "bp-marquee" });
    const origin = stage.getBoundingClientRect();
    const rect = (e: PointerEvent) => ({
      left: Math.min(down.clientX, e.clientX), top: Math.min(down.clientY, e.clientY),
      right: Math.max(down.clientX, e.clientX), bottom: Math.max(down.clientY, e.clientY),
    });
    stage.append(box);
    Blockly.getFocusManager().focusTree(ws);
    Blockly.hideChaff();
    track(down, (e) => {
      const r = rect(e);
      Object.assign(box.style, { left: `${r.left - origin.left}px`, top: `${r.top - origin.top}px`, width: `${r.right - r.left}px`, height: `${r.bottom - r.top}px` });
    }, (e) => {
      box.remove();
      const r = rect(e);
      if (r.right - r.left < 4 && r.bottom - r.top < 4) { // クリックなら1個ずつ足し引き
        const block = blockAt(down.target);
        if (block) mark(block, !selected.has(block));
        return;
      }
      for (const block of ws.getAllBlocks(false) as Block[]) {
        if (block.isShadow()) continue;
        const b = block.pathObject.svgPath.getBoundingClientRect();
        // 中に大きく開くブロックは、見出しの行に触れたときだけ選ぶ
        const head = Math.min(b.bottom, b.top + 36 * ws.scale), top = b.top + 6 * ws.scale; // 凸部分のはみ出しは数えない
        if (b.left < r.right && b.right > r.left && top < r.bottom && head > r.top) mark(block, true);
      }
    });
  };

  const moveAll = (down: PointerEvent) => {
    let last = { x: down.clientX, y: down.clientY };
    let heads: Block[] | undefined;
    let group = "";
    track(down, (e) => {
      if (!heads && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 4) return;
      Blockly.Events.setGroup(group || true); // 「元に戻す」1回で戻るようにまとめる
      group ||= Blockly.Events.getGroup();
      heads ??= detach();
      const dx = (e.clientX - last.x) / ws.scale, dy = (e.clientY - last.y) / ws.scale;
      heads.forEach((b) => b.moveBy(dx, dy));
      last = { x: e.clientX, y: e.clientY };
      Blockly.Events.setGroup(false);
    }, () => {});
  };

  stage.addEventListener("pointerdown", (e) => {
    const target = e.target as Element;
    // 右側のボタンやゴミ箱、スクロールバーはそのまま
    if (e.button !== 0 || !target.closest(".blocklyBlockCanvas, .blocklyMainBackground")) return;
    if (bKey || e.shiftKey) selectBox(e);
    else {
      const block = blockAt(target);
      if (!block || !selected.has(block) || alive().length < 2) return clear();
      moveAll(e);
    }
    e.preventDefault();
    e.stopPropagation();
  }, { capture: true, signal });

  const typing = (e: Event) => (e.target as Element).matches?.("input, textarea, select") || !!document.querySelector("dialog[open]");
  addEventListener("keydown", (e) => {
    if (!stage.offsetParent || typing(e)) return;
    if (e.code === "KeyB" && !e.ctrlKey && !e.metaKey) { bKey = true; return; }
    if (!alive().length) return;
    if (e.code === "Escape") return clear();
    if (e.code !== "Delete" && e.code !== "Backspace") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    Blockly.Events.setGroup(true);
    for (const block of detach()) {
      const chain = [block];
      while (chain.at(-1)!.getNextBlock()) chain.push(chain.at(-1)!.getNextBlock() as Block);
      chain.reverse().forEach((b) => { if (!b.isDisposed()) b.dispose(false); });
    }
    selected.clear();
    Blockly.Events.setGroup(false);
  }, { capture: true, signal });
  addEventListener("keyup", (e) => { if (e.code === "KeyB") bKey = false; }, { signal });
  addEventListener("blur", () => (bKey = false), { signal });

  return { selected: alive, dispose() { clear(); abort.abort(); } };
}
