// プロジェクト全体の元に戻す・やり直し。保存のたびに、前との違いを1手として覚える
import type { Project } from "../core/project";

// js・bp・uiの中身は、それぞれのエディタの元に戻すに任せる(名前の一括変更などは一緒に戻す)
const OWN_UNDO = ["js", "bp", "ui"];
type Codes = Record<string, string | undefined>;
interface State { json: string; codes: Codes }
export interface Step { before: string; after: string; old: Codes; neu: Codes }

export function createHistory(project: Project) {
  // 素材の中身は大きいので、1つだけ持って番号で参照する
  const strings: string[] = [], index = new Map<string, number>();
  const intern = (s: string) => {
    let i = index.get(s);
    if (i === undefined) index.set(s, (i = strings.push(s) - 1));
    return i;
  };
  const take = (): State => ({
    json: JSON.stringify(project, function (this: Record<string, unknown>, key, value) {
      if (this === (project as unknown) && key === "updatedAt") return undefined;
      if (key === "data" && typeof value === "string") return { $data: intern(value) };
      if (key === "code" && typeof value === "string" && OWN_UNDO.includes(this.kind as string)) return { $code: true };
      return value;
    }),
    codes: Object.fromEntries((project.files ?? []).filter((f) => OWN_UNDO.includes(f.kind)).map((f) => [f.id, f.code])),
  });

  const past: Step[] = [], future: Step[] = [];
  let base = take();

  /** projectを、jsonの状態に書き換える。画面が持っている配列やファイルは、同じものを使い続ける */
  const apply = (json: string, codes: Codes) => {
    const next = JSON.parse(json, (_, v) => (v && typeof v === "object" && "$data" in v ? strings[v.$data] : v));
    const live = new Map((project.files ?? []).map((f) => [f.id, f]));
    const files = ((next.files ?? []) as NonNullable<Project["files"]>).map((n) => {
      const current = live.get(n.id);
      if (n.code !== undefined && typeof n.code !== "string") n.code = n.id in codes ? codes[n.id] : current?.code;
      if (!current) return n;
      for (const key of Object.keys(current)) if (!(key in n)) delete (current as unknown as Record<string, unknown>)[key];
      return Object.assign(current, n);
    });
    (project.files ??= []).splice(0, Infinity, ...files);
    for (const key of Object.keys(project)) if (key !== "files" && key !== "updatedAt" && !(key in next)) delete (project as unknown as Record<string, unknown>)[key];
    delete next.files;
    Object.assign(project, next);
  };

  return {
    past, future,
    /** withCodeは、js・bp・uiの中身だけの変更も1手にする(エディタの外から書き換えたとき) */
    record(withCode = false) {
      const now = take();
      if (now.json !== base.json || (withCode && Object.keys(now.codes).some((id) => now.codes[id] !== base.codes[id]))) {
        const old: Codes = {}, neu: Codes = {};
        for (const id of new Set([...Object.keys(base.codes), ...Object.keys(now.codes)])) {
          if (base.codes[id] === now.codes[id]) continue;
          old[id] = base.codes[id];
          neu[id] = now.codes[id];
        }
        past.push({ before: base.json, after: now.json, old, neu });
        if (past.length > 100) past.shift();
        future.length = 0;
      }
      base = now;
    },
    /** 1手戻る(redoならやり直す)。戻せるものがなければundefined */
    travel(redo: boolean): Step | undefined {
      const step = (redo ? future : past).pop();
      if (!step) return;
      (redo ? past : future).push(step);
      apply(redo ? step.after : step.before, redo ? step.neu : step.old);
      base = take();
      return step;
    },
  };
}
