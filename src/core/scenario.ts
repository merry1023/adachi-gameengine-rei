// シナリオファイル(.sef = ScenarioEventFile)の中身
export const BLOCK_TYPES = { line: "セリフ", narration: "地の文", wait: "待機", script: "js実行" } as const;
export type BlockType = keyof typeof BLOCK_TYPES;
export interface Block { id: string; type: BlockType; speaker?: string; text?: string; voice?: string; seconds?: number; code?: string }
export interface Scenario { format: "event" | "timeline"; blocks: Block[] }

export function parseScenario(code = ""): Scenario {
  try {
    const data = JSON.parse(code);
    if (Array.isArray(data?.blocks)) {
      return { format: data.format === "timeline" ? "timeline" : "event", blocks: data.blocks.filter((b: Block) => b && Object.hasOwn(BLOCK_TYPES, b.type)) };
    }
  } catch { /* 空や壊れたファイルは、空のシナリオにする */ }
  return { format: "event", blocks: [] };
}
