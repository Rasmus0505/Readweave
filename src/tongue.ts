// Which language a text is in, worked out on the spot so nothing has to be sent anywhere to find out.
export type Shape = 'english' | 'mixed' | 'pair'
export type ForeignChoice = 'auto' | Shape | 'off'
export const foreignChoices: ForeignChoice[] = ['auto', 'english', 'mixed', 'pair', 'off']

const common: Record<string, string> = {
  en: 'the of and to in is for that with on are was as it be by this from at have not or an you your we our will can has their which but they his her its more all about when what how who',
  es: 'el la los las de que y en un una es por con para del se no su al lo como más pero sus le ya este porque esta son entre cuando muy sin sobre también ha fue está hay',
  fr: 'le la les des de et en un une est que qui dans pour sur pas au aux avec ce cette il elle ne par plus se son sa ses du mais nous vous ont été sont être leur comme',
  de: 'der die das und ist in den von zu mit auf für nicht ein eine einen dem des sich auch es als an wird aus bei nach wie im am oder aber wir sie ich haben hat sind war werden über',
  pt: 'o a os as de que e em um uma é por com para do da dos das no na se não mais como mas foi ao ele ela seu sua ou são pelo pela também está você tem',
  it: 'il la lo gli le di che e in un una è per con del della dei delle non si da al nel sono come più ma anche alla ha questo questa nella essere',
  nl: 'de het een en van in is dat op te voor met niet zijn aan er om ook als bij door naar maar uit wordt dit deze hij zij ze heeft worden over nog',
  sv: 'och att det som en på är av för med den till inte har de om ett var jag vi från men så kan eller ska när',
  no: 'og det som en på er av for med den til ikke har de om et var jeg vi fra men så kan eller skal når seg',
  da: 'og det som en på er af for med den til ikke har de om et var jeg vi fra men så kan eller skal når sig blev',
  pl: 'w i z na do się nie jest to że o jak po za od przez dla ale czy są tym oraz być może jego został',
  cs: 'a v na se je že to s z do o k i pro ale jako za by po jsou jeho nebo tak který která být',
  tr: 've bir bu da de için ile çok daha en gibi olarak olan ne kadar sonra ama var yok değil',
  id: 'dan yang di ke dari ini itu dengan untuk pada adalah tidak dalam akan juga atau oleh sebagai karena bisa ada',
  vi: 'và của là có các được cho trong một không những với này để người đã khi từ đến về như ở',
  ro: 'și de în la cu o un pe nu este că din mai sunt pentru care ce au fost sau prin',
  hu: 'a az és hogy nem is egy ez van meg de csak már mint volt azt vagy ki lesz',
  fi: 'ja on ei että se oli hän joka mutta ovat kun myös niin kuin tai sen ole tämä',
}
const tables = Object.entries(common).map(([code, words]) => [code, new Set(words.split(' '))] as const)
const cyrillic = ['ru', 'uk', 'bg', 'sr', 'mk', 'be', 'kk', 'mn', 'ky', 'tg']
const scripts: [RegExp, (text: string, page: string) => string][] = [
  [/[\u0400-\u04ff]/g, (text, page) => (cyrillic.includes(page) ? page : /[іїєґ]/i.test(text) ? 'uk' : 'ru')],
  [
    /[\u0600-\u06ff]/g,
    (text, page) => (['ar', 'fa', 'ur', 'ps'].includes(page) ? page : /[پچژگ]/.test(text) ? 'fa' : 'ar'),
  ],
  [/[\u0590-\u05ff]/g, () => 'he'],
  [/[\u0370-\u03ff]/g, () => 'el'],
  [/[\u0e00-\u0e7f]/g, () => 'th'],
  [/[\u0900-\u097f]/g, (_, page) => (['mr', 'ne'].includes(page) ? page : 'hi')],
  [/[\u0980-\u09ff]/g, () => 'bn'],
  [/[\u0b80-\u0bff]/g, () => 'ta'],
  [/[\u0c00-\u0c7f]/g, () => 'te'],
  [/[\u0c80-\u0cff]/g, () => 'kn'],
]
const latinPage = (page: string) =>
  !!page &&
  !/^(?:en|zh|ja|ko|ar|fa|ur|ps|he|el|th|hi|mr|ne|bn|ta|te|kn)$/.test(page) &&
  !cyrillic.includes(page)
const size = (text: string, pattern: RegExp) => text.match(pattern)?.length || 0
function measure(text: string) {
  return {
    han: size(text, /[\u3400-\u9fff]/g),
    kana: size(text, /[\u3040-\u30ff]/g),
    hangul: size(text, /[\uac00-\ud7af]/g),
    letters: size(text, /\p{L}/gu),
  }
}
/** Share of a text made of each language's most common words. English is reported apart from the best of the others. */
function weigh(text: string) {
  const words = text.toLowerCase().match(/\p{L}+/gu) || []
  let english = 0,
    best = '',
    score = 0
  for (const [code, table] of tables) {
    const share = words.filter((word) => table.has(word)).length / Math.max(1, words.length)
    if (code === 'en') english = share
    else if (share > score) {
      score = share
      best = code
    }
  }
  return { words: words.length, english, best, score }
}
/** nb-NO and iw are other names for languages the translator knows as no and he. */
export function plainCode(code = '') {
  const base = code.trim().toLowerCase().split(/[-_]/)[0]
  return (
    ({ nb: 'no', nn: 'no', iw: 'he', in: 'id', cmn: 'zh', yue: 'zh', jp: 'ja' } as Record<string, string>)[
      base
    ] || base
  )
}
/** The language of a page. What the page says about itself is only trusted when its text does not disagree. */
export function pageTongue(declared: string, sample: string) {
  const said = plainCode(declared)
  const { han, kana, hangul, letters } = measure(sample)
  if (!letters) return said || 'en'
  if (kana > letters * 0.08 || (said === 'ja' && kana > 1)) return 'ja'
  if (hangul > letters * 0.25) return 'ko'
  for (const [pattern, name] of scripts) if (size(sample, pattern) > letters * 0.4) return name(sample, said)
  if (han > letters * 0.12) return said === 'ja' && han > letters * 0.5 && letters < 24 ? 'ja' : 'zh'
  const { words, english, best, score } = weigh(sample)
  if (words < 12) return latinPage(said) ? said : 'en'
  if (latinPage(said) && !(english > 0.1 && english > score)) return said
  return score > 0.12 && score > english * 1.4 ? best : 'en'
}
/** The language of one piece of text when it is neither Chinese nor English, otherwise nothing. */
export function tongueOf(text: string, page: string): string | undefined {
  const { han, kana, hangul, letters } = measure(text)
  if (!letters) return
  const latin = letters - han - kana - hangul
  if (kana && page === 'ja' && kana + han > latin * 0.3) return 'ja'
  // A shop name in katakana does not make a Chinese sentence Japanese. Its small words are always hiragana.
  const soft = size(text, /[\u3041-\u309f]/g)
  if (soft > 3 && soft > (letters - latin * 0.5) * 0.2) return 'ja'
  if (hangul && hangul > letters * (page === 'ko' ? 0.15 : 0.3)) return 'ko'
  for (const [pattern, name] of scripts) if (size(text, pattern) > letters * 0.4) return name(text, page)
  if (han) return page === 'ja' && han >= latin ? 'ja' : undefined
  const { words, english, best, score } = weigh(text)
  if (latinPage(page)) return words >= 3 && english > score && english > 0.12 ? undefined : page
  // A quotation on a Chinese or English page has to be long and clear before it is taken for another language.
  return words >= 8 && score > 0.2 && english < score * 0.4 ? best : undefined
}
export function tongueName(code: string) {
  try {
    return new Intl.DisplayNames(['zh-CN'], { type: 'language' }).of(code) || code
  } catch {
    return code
  }
}
/**
 * How a page in another language is shown. There is no familiar text to fall back on, so readers below B2 get
 * Chinese with English woven in, and from B2, or one level earlier in study mode, the page is simply in English.
 * `whole` is how pages look while everything is in English.
 */
export function shapeOf(choice: ForeignChoice, share: number, whole?: Shape): Shape | undefined {
  if (choice === 'off') return
  if (choice === 'auto' && whole) return whole
  return choice === 'auto' ? (share >= 0.295 ? 'english' : 'mixed') : choice
}
/** Splits a text into sentences. Pieces that are too short to be translated alone stay with their neighbour. */
export function splitSentences(text: string, tongue: string, closed: { start: number; end: number }[] = []) {
  let cuts: number[]
  try {
    cuts = Array.from(
      new Intl.Segmenter(tongue, { granularity: 'sentence' }).segment(text),
      ({ index, segment }) => index + segment.length,
    )
  } catch {
    cuts = Array.from(text.matchAll(/[.!?。！？\n]+\s*/g), (match) => match.index + match[0].length)
  }
  const least = /^(?:zh|ja|ko|th)$/.test(tongue) ? 6 : 14
  const parts: { start: number; end: number }[] = []
  let start = 0
  for (const cut of [...cuts, text.length]) {
    if (cut <= start || (cut < text.length && closed.some((span) => span.start < cut && span.end > cut)))
      continue
    const piece = text.slice(start, cut)
    if (cut < text.length && piece.trim().length < least && !/\n\s*$/.test(piece)) continue
    if (piece.trim()) parts.push({ start, end: cut })
    start = cut
  }
  return parts
}
/** Links inside a sentence travel through the translator as numbered tags, so they come out around the right words. */
export function untag(source: string) {
  // The translator sometimes loses one bracket of a tag, or writes a full-width one.
  const tagged = source
    .replace(/＜/g, '<')
    .replace(/＞/g, '>')
    .replace(/<?\s*\/\s*a\s*(\d+)\s*>/gi, '</a$1>')
    .replace(/(^|[^<\/\w])a(\d+)\s*>/gi, '$1<a$2>')
    .replace(/<\s*(\/?)\s*a\s*(\d+)(?!\s*>|\d)/gi, '<$1a$2>')
  let text = ''
  let cursor = 0
  const open = new Map<number, number>()
  const links: { id: number; start: number; end: number }[] = []
  for (const match of tagged.matchAll(/<\s*(\/?)\s*a\s*(\d+)\s*>/gi)) {
    text += tagged.slice(cursor, match.index)
    cursor = match.index + match[0].length
    const id = Number(match[2])
    if (!match[1]) open.set(id, text.length)
    else if (open.has(id)) {
      let start = open.get(id)!,
        end = text.length
      while (start < end && text[start] === ' ') start++
      while (end > start && text[end - 1] === ' ') end--
      if (end > start && links.every((link) => link.id !== id && (link.end <= start || link.start >= end)))
        links.push({ id, start, end })
      open.delete(id)
    }
  }
  text += tagged.slice(cursor)
  return { text, links: links.sort((first, second) => first.start - second.start) }
}
