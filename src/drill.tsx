import { useMemo, useState } from 'preact/hooks'
import { ArrowRight, ChevronRight } from 'lucide-preact'
import { request } from './bridge.ts'
import { dayKey, type Entry } from './model.ts'
import { drillItems } from './trail.ts'
import { Empty, Meter, PageTitle, Play, useStore } from './ui.tsx'

function Gap({ text, word, open }: { text: string; word: string; open: boolean }) {
  const at = text.toLowerCase().indexOf(word.toLowerCase())
  if (at < 0) return <>{text}</>
  return (
    <>
      {text.slice(0, at)}
      {open ? (
        <span class="gap-open">{text.slice(at, at + word.length)}</span>
      ) : (
        <span class="gap" role="img" aria-label="空格" />
      )}
      {text.slice(at + word.length)}
    </>
  )
}
export function Drill() {
  const { snap, go, run } = useStore()
  const items = useMemo(() => drillItems(snap.data), [])
  const [at, setAt] = useState(0),
    [answer, setAnswer] = useState<string>(),
    [right, setRight] = useState(0)
  const item = items[at]
  async function next() {
    setAnswer(undefined)
    setAt(at + 1)
    if (at + 1 === items.length) await run(request('drill'))
  }
  async function choose(value: string) {
    if (answer !== undefined || item.kind !== 'trail') return
    setAnswer(value)
    const pass = value === item.word
    if (pass) setRight(right + 1)
    const known = Object.values(snap.data.cards).find(
      (card) => card.saved && card.word.toLowerCase() === item.word.toLowerCase(),
    )
    if (pass && !known) return
    const context = { text: item.trace.text, original: item.trace.source, site: item.trace.site }
    const entry = await run<Entry>(request('lookup', { word: item.word, text: item.trace.text }))
    if (entry)
      await run(
        request('card', {
          entry,
          action: 'grade',
          grade: pass ? 2 : 0,
          skill: 'recall',
          verified: true,
          context,
        }),
      )
  }
  async function grade(value: number) {
    if (item.kind !== 'card') return
    if (value === 2) setRight(right + 1)
    await run(request('card', { id: item.card.id, action: 'grade', grade: value, skill: 'recall' }))
    await next()
  }
  if (!items.length)
    return (
      <div class="narrow stack">
        <PageTitle title="每天三分钟" />
        <Empty
          title="还没有可以练的句子"
          info="照常上网就好。读过的中英混排句子会自动攒在这里，第二天也能练。"
          action={
            <button class="outline" onClick={() => go('home')}>
              回到今天
            </button>
          }
        />
      </div>
    )
  if (!item)
    return (
      <div class="narrow stack">
        <PageTitle title="今天的三分钟做完了">
          {items.length} 题里想起 {right} 个。没想起的已经排进复习，之后会在网页里再遇到。
        </PageTitle>
        <div class="row">
          <button class="primary" onClick={() => go('home')}>
            回到今天
          </button>
        </div>
      </div>
    )
  const shown = answer !== undefined
  return (
    <div class="narrow stack">
      <PageTitle title="每天三分钟">
        {item.kind === 'card' ? '先回想，再看答案。' : `来自你在 ${item.trace.site || '网页'} 读过的句子。`}
      </PageTitle>
      <div class="sheet">
        <div class="spread">
          <small>
            第 {at + 1} 题，共 {items.length} 题
          </small>
          {shown && <Play text={item.word} label="听发音" />}
        </div>
        <Meter value={at / items.length} />
        {item.text && (
          <p class="passage">
            <Gap text={item.text} word={item.word} open={shown} />
          </p>
        )}
        {item.kind === 'trail' ? (
          <>
            <p class="muted">{item.trace.source}</p>
            <div class="stack-tight">
              {item.answers.map((value) => (
                <button
                  class={
                    'answer-choice' +
                    (shown ? (value === item.word ? ' right' : value === answer ? ' wrong' : '') : '')
                  }
                  disabled={shown}
                  onClick={() => choose(value)}
                >
                  {value}
                  <ChevronRight size={16} />
                </button>
              ))}
            </div>
            {shown && (
              <button class="primary" onClick={next}>
                {at + 1 === items.length ? '完成' : '下一题'} <ArrowRight size={16} />
              </button>
            )}
          </>
        ) : (
          <>
            <p class="gloss-line">{item.card.meaning.split('\n')[0]}</p>
            {shown ? (
              <>
                {!item.text && <h2>{item.word}</h2>}
                <div class="row">
                  {['忘了', '模糊', '记得'].map((label, value) => (
                    <button class={value === 2 ? 'primary' : 'outline'} onClick={() => grade(value)}>
                      {label}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <button class="primary" onClick={() => setAnswer('')}>
                看答案
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
export function DrillCard() {
  const { snap, go } = useStore()
  if (!snap.data.profile.dailyDrill) return null
  const count = useMemo(() => drillItems(snap.data).length, [snap.data.trail, snap.data.cards])
  const done = snap.data.drills.includes(dayKey())
  return (
    <div class="callout">
      <div>
        <strong>每天三分钟</strong>
        <p>
          {done
            ? '今天做完了，明天见。'
            : count
              ? `${count} 题，来自到期的词和你最近读过的网页。`
              : '照常上网，读过的句子会攒成练习。'}
        </p>
      </div>
      {!done && count > 0 && (
        <button class="primary" onClick={() => go('drill')}>
          开始 <ArrowRight size={16} />
        </button>
      )}
    </div>
  )
}
