// 再生中のログを、停止した後も見られるようにする欄
import type { ErrorPlace } from "../runtime/player";
import { button, h } from "./dom";

export function createLogView(open: (place: ErrorPlace) => void) {
  const list = h("ol", { className: "log-list" });
  const add = (text: string, error: boolean, place?: ErrorPlace) => {
    const item = h("li", { className: error ? "danger" : "", title: place ? "クリックでエラーの場所を開く" : "" }, text);
    if (place) item.onclick = () => open(place);
    list.append(item);
    if (list.children.length > 500) list.firstChild!.remove();
    list.scrollTop = list.scrollHeight;
  };
  const element = h("div", { className: "log-view", hidden: true },
    h("div", { className: "toolbar" }, button("消去", () => list.replaceChildren())), list);
  return { element, add };
}
