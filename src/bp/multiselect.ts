// ブロックの複数選択。BかShiftを押しながら引っ張った四角で選び、まとめて移動・複製・削除する
import * as Blockly from "blockly/core";
import { createPopup, h } from "../editor/dom";

type Block = Blockly.BlockSvg;

/** 右クリックの「幻想殺し」で無効にしたことを示す理由 */
export const DISABLED_BY_USER = "MANUALLY_DISABLED";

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

  /** 選んだかたまりの先頭(他の選んだブロックと一緒に動かないもの) */
  const roots = () => alive().filter((b) => {
    const previous = b.getPreviousBlock() as Block | null;
    return !inside(b) && !(previous && previous.getNextBlock() === b && selected.has(previous));
  });

  /** 選んだ分だけを写し取る(下につながる選んでいないブロックは含めない) */
  const copyStates = () => {
    const save = (block: Block): Blockly.serialization.blocks.State => {
      const state = Blockly.serialization.blocks.save(block, { addCoordinates: true, addNextBlocks: false, saveIds: false })!;
      const next = block.getNextBlock() as Block | null;
      if (next && selected.has(next)) state.next = { block: save(next) };
      return state;
    };
    return roots().map(save);
  };
  let clipboard: Blockly.serialization.blocks.State[] = [];

  /** 写しを少しずらして置き、置いた方を選び直す */
  const paste = (states: Blockly.serialization.blocks.State[]) => {
    if (!states.length) return;
    Blockly.Events.setGroup(true);
    clear();
    for (const state of states) {
      let block = Blockly.serialization.blocks.append(
        { ...state, x: (state.x ?? 0) + 30, y: (state.y ?? 0) + 30 }, ws, { recordUndo: true }) as Block | null;
      for (let s: typeof state | undefined = state; s && block; s = s.next?.block, block = block.getNextBlock() as Block | null) mark(block, true);
    }
    Blockly.Events.setGroup(false);
  };
  const duplicate = () => paste(copyStates());

  const removeAll = () => {
    Blockly.Events.setGroup(true);
    for (const block of detach()) {
      const chain = [block];
      while (chain.at(-1)!.getNextBlock()) chain.push(chain.at(-1)!.getNextBlock() as Block);
      chain.reverse().forEach((b) => { if (!b.isDisposed()) b.dispose(false); });
    }
    selected.clear();
    Blockly.Events.setGroup(false);
  };

  /** 全部が無効なら有効に戻し、そうでなければ全部無効にする */
  const allDisabled = () => alive().every((b) => b.hasDisabledReason(DISABLED_BY_USER));
  const toggleAll = () => {
    const disable = !allDisabled();
    Blockly.Events.setGroup(true);
    alive().forEach((b) => b.setDisabledReason(disable, DISABLED_BY_USER));
    Blockly.Events.setGroup(false);
  };

  const popup = createPopup();
  stage.append(popup.element);

  /**
   * 選んでいないブロックから切り離して、選んだかたまりの先頭を返す。
   * 抜いた場所の前後はつなぎ直す
   */
  const detach = () => {
    const heads = roots();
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
    }, (e) => {
      // ゴミ箱の上で離したら、まとめて削除する
      const bin = stage.querySelector(".blocklyTrash")?.getBoundingClientRect();
      if (heads && bin && e.clientX >= bin.left && e.clientX <= bin.right && e.clientY >= bin.top && e.clientY <= bin.bottom) {
        Blockly.Events.setGroup(group);
        heads.forEach((b) => b.dispose(false));
        selected.clear();
        Blockly.Events.setGroup(false);
      }
    });
  };

  stage.addEventListener("pointerdown", (e) => {
    const target = e.target as Element;
    // 選んだブロックの右クリックは、まとめて操作するメニューにする
    const hit = e.button === 2 && alive().length > 1 && target.closest(".blocklyBlockCanvas") ? blockAt(target) : undefined;
    if (hit && selected.has(hit)) {
      e.preventDefault();
      e.stopPropagation();
      Blockly.hideChaff();
      popup.open(e.clientX, e.clientY, [[`${alive().length}個を${allDisabled() ? "有効化" : "幻想殺し(無効化)"}`, toggleAll], [`${alive().length}個を複製`, duplicate], [`${alive().length}個を削除`, removeAll]]);
      return;
    }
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
    const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    const command = e.ctrlKey || e.metaKey;
    // まとめてコピーした分は、選択を外したあとでも貼り付けられる
    if (command && e.code === "KeyV" && clipboard.length) { stop(); return paste(clipboard); }
    if (!alive().length) {
      if (command && (e.code === "KeyC" || e.code === "KeyX")) clipboard = []; // 1個のコピーはBlocklyに任せる
      return;
    }
    if (e.code === "Escape") return clear();
    if (command && e.code === "KeyD") { stop(); duplicate(); }
    else if (command && e.code === "KeyC") { stop(); clipboard = copyStates(); }
    else if (command && e.code === "KeyX") { stop(); clipboard = copyStates(); removeAll(); }
    else if (e.code === "Delete" || e.code === "Backspace") { stop(); removeAll(); }
  }, { capture: true, signal });
  addEventListener("keyup", (e) => { if (e.code === "KeyB") bKey = false; }, { signal });
  addEventListener("blur", () => (bKey = false), { signal });

  return { dispose() { clear(); abort.abort(); popup.dispose(); } };
}
