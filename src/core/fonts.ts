// 追加フォント。fileがあるものはサイトから配る(再配布できるライセンスのもの)。
// ないものは、配布ページから端末にインストールして使う
const S = "https://font.sumomo.ne.jp/", I = "https://inatsuka.com/extra/";
export const EXTRA_FONTS: { id: string; label: string; family: string; url: string; file?: string }[] = [
  { id: "keifont", label: "けいふぉんと！", family: "egm-keifont", url: `${S}font_1.html`, file: "keifont.ttf" },
  { id: "nekospoon", label: "ねこスプーン", family: "egm-nekospoon", url: `${I}nekospoon`, file: "NekoSpoon.ttf" },
  { id: "shigoto", label: "仕事メモ書き", family: "ShigotoMemogaki", url: `${S}shigoto.html` },
  { id: "asobi", label: "遊びメモ書き", family: "AsobiMemogaki", url: `${S}asobi.html` },
  { id: "crayon", label: "殴り書きクレヨン", family: "Nagurigaki Crayon", url: `${S}font_2.html` },
  { id: "haranyan", label: "はらませにゃんこ", family: "haramase_nyanko", url: `${I}haranyan` },
  { id: "marumi", label: "はらませにゃんこ まるみ", family: "haramase_nyanko marumi", url: `${I}haranyan` },
  { id: "toroman", label: "アンニャントロマン", family: "AnnyantRoman", url: `${I}toroman` },
  { id: "nekomezame", label: "Neko_no_Mezame", family: "Neko_no_Mezame", url: `${I}nekomezame` },
  { id: "magicring", label: "MagicRing", family: "MagicRing", url: `${I}magicring` },
];

const loading = new Map<string, Promise<unknown>>();
/** textの中にidが出てくる配布フォントを読み込む。失敗しても代わりの文字で続ける */
export function loadFonts(text: string) {
  return Promise.all(EXTRA_FONTS.filter((f) => f.file && text.includes(f.id)).map((f) => {
    let job = loading.get(f.id);
    if (!job) {
      const face = new FontFace(f.family, `url("${new URL(`/fonts/${f.file}`, document.baseURI)}")`);
      document.fonts.add(face);
      job = face.load().catch(() => {});
      loading.set(f.id, job);
    }
    return job;
  }));
}
