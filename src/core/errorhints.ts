// よくあるエラーに、直し方のヒントを添える
const HINTS: [RegExp, string][] = [
  [/is not defined/, "変数名や関数名のつづりと、作ってから使っているかを確認してください。"],
  [/Cannot (read|set) propert(y|ies) of (null|undefined)|(null|undefined) is not an object/,
    "中身がないものを使っています。「名前で探す」の名前が、オブジェクト名と同じか確認してください。"],
  [/is not a function/, "関数名のつづりと、呼んでいる相手が正しいかを確認してください。"],
  [/SyntaxError/, "かっこや引用符の閉じ忘れ、全角の記号がないか確認してください。"],
  [/Maximum call stack/, "関数が自分自身を呼び続けています。終わる条件を足してください。"],
];
export const errorHint = (text: string) => HINTS.find(([pattern]) => pattern.test(text))?.[1];
