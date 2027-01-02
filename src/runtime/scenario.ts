// シナリオの再生。メッセージ欄はUI(.ui)とは別に持つ
import { parseScenario, supported, type Block } from "../core/scenario";

interface File { id: string; kind: string; name: string; code?: string; data?: string }
const DONE = Symbol("next");

export function createScenarioPlayer(files: File[], api: () => { wait(seconds: number): Promise<void>; audio: { bgm(name: string): unknown; se(name: string): unknown } }) {
  let run = 0, box: HTMLElement | undefined, voice: HTMLAudioElement | undefined, advance: (() => void) | undefined;
  const clear = () => {
    voice?.pause();
    box?.remove();
    box = voice = undefined;
    advance = undefined;
  };
  addEventListener("keydown", (e) => { if (!e.repeat && (e.code === "Space" || e.code === "Enter")) advance?.(); });
  addEventListener("pointerdown", (e) => { if (e.button === 0) advance?.(); });

  const message = (b: Block) => {
    const panel = document.createElement("div");
    panel.style.cssText = "position:fixed;left:5%;right:5%;bottom:4%;z-index:20;padding:12px 18px;min-height:4.8em;background:#000c;color:#fff;border:2px solid #fff8;border-radius:10px;font:18px/1.6 system-ui,sans-serif;white-space:pre-wrap;overflow-wrap:anywhere";
    if (b.type === "line" && b.speaker) {
      const name = document.createElement("b");
      name.textContent = b.speaker;
      name.style.display = "block";
      panel.append(name);
    }
    panel.append(b.text ?? "");
    document.body.append((box = panel));
    const file = files.find((f) => f.id === b.voice);
    if (b.type === "line" && file?.data) {
      voice = new Audio(file.data);
      void voice.play().catch(() => {});
    }
  };

  return {
    stop() { run++; clear(); },
    /** 最後まで進むとtrue。止めた場合や別のシナリオを始めた場合はfalse */
    async play(name: unknown) {
      const file = files.find((f) => f.kind === "sef" && (f.name === String(name) || f.name === `${name}.sef`));
      if (!file) throw new Error(`シナリオ「${name}」がありません`);
      const { format, blocks } = parseScenario(file.code);
      const mine = ++run;
      clear();
      const indexOf = (id: string | undefined, next: number) => { const i = blocks.findIndex((x) => x.id === id); return i < 0 ? next : i; };
      for (let i = 0; i < blocks.length;) {
        const b = blocks[i];
        let next = i + 1;
        if (!supported(b.type, format)) { i = next; continue; }
        if (b.type === "jump") {
          await api().wait(0); // ジャンプが続いても固まらないようにする
          next = indexOf(b.to, next);
        } else if (b.type === "bgm" || b.type === "se") {
          const sound = files.find((f) => f.id === b.sound);
          if (sound) api().audio[b.type](sound.name);
        } else if (b.type === "click") await new Promise<void>((resolve) => { advance = resolve; });
        else if (b.type === "choice") {
          message(b);
          const picked = await new Promise<string | undefined>((resolve) => {
            for (const c of b.choices ?? []) {
              const button = document.createElement("button");
              button.textContent = c.text;
              button.style.cssText = "display:block;margin:4px 0;padding:4px 16px;font:inherit;cursor:pointer";
              button.onclick = () => resolve(c.to);
              box!.append(button);
            }
            if (!b.choices?.length) resolve(undefined);
          });
          next = indexOf(picked, next);
        } else if (b.type === "wait") await api().wait(b.seconds ?? 1);
        else if (b.type === "script") {
          // next()が呼ばれるまで止まる。呼んだ処理はそこで終わる
          await new Promise<void>((resolve, reject) => {
            const next = () => { resolve(); throw DONE; };
            const fail = (e: unknown) => { if (e !== DONE) reject(e); };
            const Fn = Object.getPrototypeOf(async () => {}).constructor;
            new Fn("game", "next", b.code ?? "")(api(), next).catch(fail);
          });
        } else {
          message(b);
          if (format === "timeline") await api().wait(b.seconds ?? 3);
          else await new Promise<void>((resolve) => { advance = resolve; });
        }
        if (mine !== run) return false;
        clear();
        i = next;
      }
      return true;
    },
  };
}
