// 追加フォント。再配布できるものだけを public/fonts/ から配る
const S = "https://font.sumomo.ne.jp/", I = "https://inatsuka.com/extra/";
export const EXTRA_FONTS: { id: string; label: string; family: string; url: string; file?: string }[] = [
  { id: "keifont", label: "けいふぉんと！", family: "egm-keifont", url: `${S}font_1.html`, file: "keifont.ttf" },
  { id: "nekospoon", label: "ねこスプーン", family: "egm-nekospoon", url: `${I}nekospoon`, file: "NekoSpoon.ttf" },
  { id: "haranyan", label: "はらませにゃんこ", family: "egm-haramase-nyanko", url: `${I}haranyan`, file: "haranyan.ttf" },
  { id: "marumi", label: "はらませにゃんこ まるみ", family: "egm-haramase-nyanko-marumi", url: `${I}haranyan`, file: "haranyan_marumi.ttf" },
  { id: "toroman", label: "アンニャントロマン", family: "egm-annyantroman", url: `${I}toroman`, file: "toroman.ttf" },
  { id: "nekomezame", label: "Neko_no_Mezame", family: "egm-neko-no-mezame", url: `${I}nekomezame`, file: "Neko_no_Mezame.ttf" },
  { id: "magicring", label: "MagicRing", family: "egm-magicring", url: `${I}magicring`, file: "MagicRing.ttf" },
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
