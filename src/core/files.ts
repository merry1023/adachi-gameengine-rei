export interface ProjectFile {
  id: string;
  name: string;
  kind: "folder" | "js";
  parent?: string;
  code?: string;
}

export const TEMPLATE = `function start(obj, game) {
}

function update(obj, game, dt) {
}
`;
