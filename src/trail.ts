import { dueCards, type Card, type Data, type Trace } from './model.ts'

export type Item =
  | { kind: 'card'; card: Card; text: string; word: string }
  | { kind: 'trail'; trace: Trace; text: string; word: string; answers: string[] }
const spare = [
  'at the same time',
  'in the long run',
  'for example',
  'a large number of',
  'in the end',
  'the most important part',
]
function shuffled<Value>(list: Value[]) {
  const next = [...list]
  for (let index = next.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1))
    ;[next[index], next[other]] = [next[other], next[index]]
  }
  return next
}
/** About three minutes: a few words that are due, then sentences from the pages read in the last days. */
export function drillItems(data: Data): Item[] {
  const cards = dueCards(data)
    .filter((card) => card.meaning)
    .slice(0, 4)
    .map((card): Item => {
      const example = card.examples.find((item) => item.text.toLowerCase().includes(card.word.toLowerCase()))
      return { kind: 'card', card, text: example?.text || '', word: card.word }
    })
  const usable = [...data.trail]
    .reverse()
    .filter((trace) => trace.words.some((word) => trace.text.includes(word)))
  const pool = [...new Set(usable.flatMap((trace) => trace.words))]
  const used = new Set<string>()
  const sentences: Item[] = []
  for (const trace of usable) {
    if (cards.length + sentences.length >= 9) break
    const word = trace.words.find((word) => trace.text.includes(word) && !used.has(word.toLowerCase()))
    if (!word) continue
    used.add(word.toLowerCase())
    // Wrong answers of a similar length, so the shape of the gap gives nothing away.
    const others = shuffled(
      [...pool, ...spare].filter(
        (item) => item.toLowerCase() !== word.toLowerCase() && !trace.text.includes(item),
      ),
    )
      .sort(
        (one, two) =>
          Math.abs(one.split(' ').length - word.split(' ').length) -
          Math.abs(two.split(' ').length - word.split(' ').length),
      )
      .slice(0, 2)
    sentences.push({ kind: 'trail', trace, text: trace.text, word, answers: shuffled([word, ...others]) })
  }
  return [...cards, ...sentences]
}
