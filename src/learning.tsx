import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import {
  ArrowRight,
  Check,
  ChevronRight,
  Headphones,
  ListChecks,
  Mic,
  Plus,
  Sparkles,
  Trash2,
  Undo2,
  Volume2,
} from 'lucide-preact'
import { request, speakableError } from './bridge.ts'
import {
  assessmentBand,
  clamp,
  compareDictation,
  dueCards,
  kinds,
  levelDefaults,
  levels,
  normalize,
  relatedCards,
  retention,
  schedule,
  skillNames,
  span,
  type Card,
  type Entry,
  type Grade,
  type Skill,
} from './model.ts'
import {
  Dialog,
  Empty,
  LevelPicker,
  Meter,
  PageTitle,
  percent,
  Play,
  RemoteAnswer,
  Section,
  speaker,
  typingIn,
  useStore,
  when,
  WordCard,
} from './ui.tsx'
import { checks, levelNotes, levelSamples } from './sample.ts'
import { wavAudio } from './speech.ts'

function shuffled<Result>(list: Result[]) {
  const next = [...list]
  for (let index = next.length - 1; index > 0; index--) {
    const pick = Math.floor(Math.random() * (index + 1))
    ;[next[index], next[pick]] = [next[pick], next[index]]
  }
  return next
}
export function Assessment() {
  const { snap, go, profile, run } = useStore()
  const [level, setLevel] = useState(snap.data.profile.level),
    [used, setUsed] = useState<number[]>([]),
    [results, setResults] = useState<{ level: number; pass: boolean }[]>([]),
    [started, setStarted] = useState(false),
    [done, setDone] = useState(false),
    [loading, setLoading] = useState(false)
  const current = useMemo(() => {
    const available = checks
      .flatMap((items, index) =>
        items.map((question, number) => ({ index, number: index * 3 + number, question })),
      )
      .filter((item) => !used.includes(item.number))
    const item = shuffled(available).sort(
      (first, second) => Math.abs(first.index - level) - Math.abs(second.index - level),
    )[0]
    return { ...item, answers: shuffled(item.question.slice(2)) }
  }, [level, used])
  async function choose(answer: string) {
    if (loading) return
    const pass = answer === current.question[2]
    const outcome = [...results, { level: current.index, pass }]
    setResults(outcome)
    setUsed([...used, current.number])
    setLevel(clamp(current.index + (pass ? 1 : -1), 0, 6))
    if (outcome.length === 8) {
      setLevel(assessmentBand(outcome))
      setDone(true)
      setLoading(true)
      await run(request('assessment', { answers: outcome }))
      setLoading(false)
    }
  }
  async function apply() {
    await profile({ ...levelDefaults(level), initialized: true })
    go(snap.controls.global ? 'home' : 'welcome/1')
  }
  const right = results.filter((item) => item.pass).length
  return (
    <div class="narrow stack">
      <PageTitle
        title={
          done
            ? `建议从 ${levels[level].replace(' · ', ' ')} 开始`
            : started
              ? '阅读自测'
              : '找到适合你的起点'
        }
      >
        {done
          ? `答对 ${right} / 8 题。这是短篇阅读的粗略估计，觉得不准可以改选。`
          : started
            ? undefined
            : '挑一句刚好读得懂的话，或者做八道短题，让题目来判断。'}
      </PageTitle>
      {!started || done ? (
        <>
          <LevelPicker value={level} onPick={setLevel} />
          <div class="stack-tight">
            <p class="passage">{levelSamples[level]}</p>
            <p class="muted">{levelNotes[level]}</p>
          </div>
          <div class="row">
            <button class="primary" disabled={loading} onClick={apply}>
              从这里开始 <ArrowRight size={16} />
            </button>
            <button
              class="outline"
              onClick={() => {
                setStarted(true)
                setDone(false)
                setResults([])
                setUsed([])
              }}
            >
              {done ? '再测一次' : '做八道短题'}
            </button>
          </div>
          {snap.data.profile.initialized && (
            <p class="footnote">重新选择起点，会把目前自动调整过的难度重置。收藏和复习记录不变。</p>
          )}
        </>
      ) : (
        <div class="sheet">
          <div class="spread">
            <small>第 {results.length + 1} 题，共 8 题。不查词，凭感觉读。</small>
          </div>
          <Meter value={results.length / 8} />
          <p class="passage">{current.question[0]}</p>
          <b>{current.question[1]}</b>
          <div class="stack-tight">
            {[...current.answers, '暂时不确定'].map((answer) => (
              <button class="answer-choice" onClick={() => choose(answer)}>
                {answer}
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
const orders = {
  updated: ['最近更新', (first: Card, second: Card) => second.updated - first.updated],
  due: ['最先到期', (first: Card, second: Card) => first.due - second.due],
  weak: ['最容易忘', (first: Card, second: Card) => retention(first) - retention(second)],
  word: ['字母顺序', (first: Card, second: Card) => first.word.localeCompare(second.word)],
} as const
export function Library({ detail }: { detail?: string }) {
  const { snap, go, run, confirm } = useStore(),
    [query, setQuery] = useState(''),
    [kind, setKind] = useState('全部'),
    [filter, setFilter] = useState('收藏'),
    [add, setAdd] = useState(false),
    [order, setOrder] = useState<keyof typeof orders>('updated'),
    [picking, setPicking] = useState(false),
    [picked, setPicked] = useState<string[]>([]),
    [limit, setLimit] = useState(40)
  const data = snap.data
  const current = detail ? data.cards[decodeURIComponent(detail)] : undefined
  const all = Object.values(data.cards).filter((card) =>
    filter === '查词历史'
      ? card.lookups
      : filter === '待复习'
        ? card.saved && card.pinned !== 'known' && card.due <= Date.now()
        : card.saved,
  )
  const list = all
    .filter(
      (card) =>
        (kind === '全部' || card.kind === kind) &&
        [card.word, card.meaning, card.note, card.text].join(' ').toLowerCase().includes(query.toLowerCase()),
    )
    .sort(orders[order][1])
  const chosen = picked.filter((id) => list.some((card) => card.id === id))
  async function batch(action: 'known' | 'learn' | 'remove') {
    if (
      action === 'remove' &&
      !(await confirm({
        title: `删除 ${chosen.length} 个表达？`,
        body: '它们的释义、笔记和复习记录会一起删除，不能恢复。',
        action: '删除',
        danger: true,
      }))
    )
      return
    const count = await run(
      request('cards', { ids: chosen, action }),
      { known: '已标为掌握', learn: '已标为重点学', remove: '已删除' }[action],
    )
    if (count) {
      setPicked([])
      setPicking(false)
    }
  }
  async function create(event: SubmitEvent) {
    event.preventDefault()
    const form = new FormData(event.currentTarget as HTMLFormElement)
    const [word, meaning, kind, example, note] = ['word', 'meaning', 'kind', 'example', 'note'].map((key) =>
      String(form.get(key) || '').trim(),
    )
    if (!word) return
    const entry = await request<Entry>('lookup', { word, text: example })
    entry.meaning = meaning || entry.meaning
    entry.kind = kind as Entry['kind']
    const result = await run(
      request('card', { entry, action: 'edit', context: { text: example }, meaning: entry.meaning, note }),
      '已加入复习',
    )
    if (result) {
      setAdd(false)
      go('study/' + encodeURIComponent(result.id))
    }
  }
  return (
    <>
      <PageTitle
        title="我的表达"
        action={
          <div class="row">
            <button class="outline" onClick={() => go('settings/data')}>
              导入 / 导出
            </button>
            <button class="primary" onClick={() => setAdd(true)}>
              <Plus size={16} />
              添加表达
            </button>
          </div>
        }
      />
      <div class="stack">
        <div class="spread filters">
          <div class="segments" role="group" aria-label="看哪些">
            {['收藏', '待复习', '查词历史'].map((label) => (
              <button
                aria-pressed={label === filter}
                class={label === filter ? 'selected' : ''}
                onClick={() => setFilter(label)}
              >
                {label}
              </button>
            ))}
          </div>
          <div class="row">
            <input
              aria-label="搜索表达"
              type="search"
              placeholder="搜索表达、释义或笔记"
              value={query}
              onInput={(event) => setQuery(event.currentTarget.value)}
            />
            <select
              value={kind}
              aria-label="知识类型"
              onChange={(event) => setKind(event.currentTarget.value)}
            >
              <option value="全部">全部类型</option>
              {kinds.map((item) => (
                <option>{item}</option>
              ))}
            </select>
            <select
              value={order}
              aria-label="排序"
              onChange={(event) => setOrder(event.currentTarget.value as typeof order)}
            >
              {Object.entries(orders).map(([key, [label]]) => (
                <option value={key}>{label}</option>
              ))}
            </select>
          </div>
        </div>
        {list.length ? (
          <>
            <div class="spread">
              <small>{list.length} 个</small>
              <button
                class="link"
                aria-pressed={picking}
                onClick={() => {
                  setPicking(!picking)
                  setPicked([])
                }}
              >
                <ListChecks size={15} />
                {picking ? '退出多选' : '多选'}
              </button>
            </div>
            <div>
              {list.slice(0, limit).map((card) => {
                const body = (
                  <>
                    {picking && (
                      <input
                        type="checkbox"
                        checked={picked.includes(card.id)}
                        aria-label={`选择 ${card.word}`}
                        onChange={(event) =>
                          setPicked(
                            event.currentTarget.checked
                              ? [...picked, card.id]
                              : picked.filter((id) => id !== card.id),
                          )
                        }
                      />
                    )}
                    <div>
                      <strong>{card.word}</strong>
                      <small>{card.meaning.split('\n')[0] || card.note || '还没有释义'}</small>
                    </div>
                    {(card.kind !== '单词' || card.sense) && (
                      <span class="tag">{card.sense || card.kind}</span>
                    )}
                    <span class="when">
                      {card.pinned === 'known'
                        ? '已掌握'
                        : !card.saved
                          ? `查过 ${card.lookups} 次`
                          : when(card.due)}
                    </span>
                  </>
                )
                return picking ? (
                  <label class="list-row card-row" key={card.id}>
                    {body}
                  </label>
                ) : (
                  <button
                    key={card.id}
                    class="list-row card-row"
                    onClick={() => go('study/' + encodeURIComponent(card.id))}
                  >
                    {body}
                  </button>
                )
              })}
            </div>
            {limit < list.length && (
              <button class="subtle" onClick={() => setLimit(limit + 80)}>
                再显示 {Math.min(80, list.length - limit)} 个
              </button>
            )}
            {picking && (
              <div class="spread batch">
                <span>已选 {chosen.length} 个</span>
                <div class="row gap-s">
                  <button
                    onClick={() =>
                      setPicked(chosen.length === list.length ? [] : list.map((card) => card.id))
                    }
                  >
                    {chosen.length === list.length ? '全不选' : '全选'}
                  </button>
                  <button disabled={!chosen.length} onClick={() => batch('known')}>
                    已掌握
                  </button>
                  <button disabled={!chosen.length} onClick={() => batch('learn')}>
                    重点学
                  </button>
                  <button disabled={!chosen.length} onClick={() => batch('remove')}>
                    删除
                  </button>
                </div>
              </div>
            )}
          </>
        ) : query || kind !== '全部' ? (
          <Empty
            title="没有符合的表达"
            info="换个关键词，或者清空筛选条件。"
            action={
              <button
                class="outline"
                onClick={() => {
                  setQuery('')
                  setKind('全部')
                }}
              >
                清空筛选
              </button>
            }
          />
        ) : filter === '待复习' && data && Object.values(data.cards).some((card) => card.saved) ? (
          <Empty title="没有到期的" info="都还记得牢。到时间会自动回到这里。" />
        ) : (
          <Empty
            title="这里还没有表达"
            info="在网页或文章里点一个词，选「加入复习」。也可以自己添加，或导入现成的词表。"
            action={
              <button class="outline" onClick={() => go('reader/sample')}>
                去示例短文里找一个
              </button>
            }
          />
        )}
      </div>
      {add && (
        <Dialog title="添加表达" onClose={() => setAdd(false)}>
          <form class="stack" onSubmit={create}>
            <label>
              表达
              <input name="word" required maxLength={125} placeholder="look forward to" />
            </label>
            <label>
              类型
              <select name="kind">
                {kinds.map((item) => (
                  <option>{item}</option>
                ))}
              </select>
            </label>
            <label>
              释义
              <textarea name="meaning" placeholder="留空会自动查词典" />
            </label>
            <label>
              例句
              <textarea name="example" />
            </label>
            <label>
              笔记
              <input name="note" />
            </label>
            <button class="primary" type="submit">
              保存
            </button>
          </form>
        </Dialog>
      )}
      {current && (
        <Dialog title="表达详情" onClose={() => go('study')}>
          <LibraryDetail key={current.id} card={current} />
          <div class="row">
            <button class="outline" onClick={() => go('review/' + encodeURIComponent(current.id))}>
              现在练一次
            </button>
            <button
              class="danger"
              onClick={async () => {
                if (
                  await confirm({
                    title: `删除「${current.word}」？`,
                    body: '释义、笔记和复习记录会一起删除，不能恢复。',
                    action: '删除',
                    danger: true,
                  })
                ) {
                  await run(request('card', { action: 'remove', id: current.id }), '已删除')
                  go('study')
                }
              }}
            >
              <Trash2 size={15} />
              删除
            </button>
          </div>
        </Dialog>
      )}
    </>
  )
}
function LibraryDetail({ card }: { card: Card }) {
  const { snap, go } = useStore()
  const related = useMemo(() => relatedCards(snap.data, card), [snap.data.cards, card.id])
  const [entry, setEntry] = useState<Entry>()
  useEffect(() => {
    void request<Entry>('lookup', { word: card.word, text: card.text }).then((found) =>
      setEntry({
        ...found,
        id: card.id,
        word: card.word,
        lemma: card.word,
        sense: card.sense,
        kind: card.kind,
        meaning: card.meaning || found.meaning,
      }),
    )
  }, [card.id])
  if (!entry) return <p class="muted">正在读取…</p>
  return (
    <>
      <WordCard entry={entry} context={{ text: card.text, original: card.original, site: card.site }} />
      {card.note && <p class="quote pre">{card.note}</p>}
      {card.examples.length > 1 && (
        <details>
          <summary>遇见过 {card.examples.length} 次</summary>
          {card.examples.map((example) => (
            <p class="quote">
              {example.text}
              <small>{example.site}</small>
            </p>
          ))}
        </details>
      )}
      {card.reviews > 0 && (
        <div class="facts">
          <span>
            现在大约还记得 <b>{percent(retention(card))}</b>
          </span>
          {Object.entries(card.skills).map(([skill, pair]) => (
            <span>
              {skillNames[skill as Skill]}{' '}
              <b>
                {pair[0]}/{pair[1]}
              </b>
            </span>
          ))}
        </div>
      )}
      {related.length > 0 && (
        <div>
          <h3>相关的表达</h3>
          {related.map((item) => (
            <button class="list-row" onClick={() => go('study/' + encodeURIComponent(item.card.id))}>
              <b class="serif">
                {item.card.word} {item.card.sense}
              </b>
              <span>
                {item.reason}
                <ChevronRight size={15} />
              </span>
            </button>
          ))}
        </div>
      )}
    </>
  )
}
const formats: Record<string, string> = {
  auto: '智能安排',
  recall: '回想词义',
  blank: '原句填空',
  spell: '听写',
  listen: '听辨',
  translate: '中译英',
  sentence: '造句',
  use: '实际运用',
  speak: '跟读',
  grammar: '规则回忆',
}
function exampleFor(card: Card) {
  const selected = card.examples[card.reviews % Math.max(1, card.examples.length)]
  const text = selected?.text || card.text
  const surface = selected?.surface || card.word
  const escaped = surface.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pattern = new RegExp(`\\b${escaped}${selected?.surface ? '' : '(?:d|ed|s|es|ing)?'}\\b`, 'i')
  const answer = text.match(pattern)?.[0]
  return { text, answer, question: answer ? text.replace(new RegExp(pattern, 'gi'), ' ____ ') : text }
}
function decideFormat(card: Card) {
  if (['语法', '语域', '文化'].includes(card.kind)) return 'grammar'
  if (!card.reviews || !card.streak) return 'recall'
  if (card.streak <= 2 && exampleFor(card).answer) return 'blank'
  const modes = [
    ['recall', 'recall'],
    ['translate', 'recall'],
    ['sentence', 'sentence'],
    ['use', 'use'],
    ['listen', 'listen'],
    ['spell', 'spell'],
    ['speak', 'speak'],
  ] as const
  const weight = (skill: Skill) => {
    const [successes, attempts] = card.skills[skill] || [0, 0]
    return attempts ? (successes + 1) / (attempts + 2) : 0.42
  }
  const ordered = [
    ...modes.slice(card.reviews % modes.length),
    ...modes.slice(0, card.reviews % modes.length),
  ]
  return ordered
    .filter(([mode]) => mode !== 'translate' || card.meaning)
    .sort((first, second) => weight(first[1]) - weight(second[1]))[0][0]
}
export function Review({ detail }: { detail?: string }) {
  const { snap, go, run } = useStore(),
    { data } = snap
  const [log, setLog] = useState<{ id: string; word: string; passed: boolean }[]>([])
  const target = detail ? data.cards[decodeURIComponent(detail)] : undefined
  const [practice, setPractice] = useState(false),
    [done, setDone] = useState<string[]>([]),
    [format, setFormat] = useState('auto'),
    [index, setIndex] = useState(0),
    [show, setShow] = useState(false),
    [answer, setAnswer] = useState(''),
    [busy, setBusy] = useState(false)
  const available = target
    ? done.length
      ? []
      : [target]
    : practice
      ? Object.values(data.cards)
          .filter((card) => card.saved && card.pinned !== 'known')
          .sort((first, second) => first.due - second.due)
      : dueCards(data)
  // A forgotten word is due again minutes later and may rejoin this round. Extra practice shows each word once.
  const queue = practice || target ? available.filter((card) => !done.includes(card.id)) : available
  const card = queue[index % Math.max(queue.length, 1)]
  const mode = card ? (format === 'auto' ? decideFormat(card) : format) : 'recall'
  const sample = card ? exampleFor(card) : undefined
  const training = ['blank', 'spell', 'translate', 'sentence', 'use'].includes(mode)
  const exact = mode === 'spell' || (mode === 'blank' && !!sample?.answer)
  const solution = mode === 'blank' ? sample?.answer : card?.word
  const correct = exact && !!answer.trim() && normalize(answer) === normalize(solution || '')
  const skill: Skill =
    mode === 'spell'
      ? 'spell'
      : mode === 'listen'
        ? 'listen'
        : mode === 'speak'
          ? 'speak'
          : mode === 'sentence'
            ? 'sentence'
            : mode === 'use'
              ? 'use'
              : mode === 'grammar'
                ? 'read'
                : 'recall'
  function clear() {
    setShow(false)
    setAnswer('')
    speaker.stop()
  }
  async function grade(grade: Grade) {
    if (busy || !card) return
    setBusy(true)
    const verified = exact && !!answer.trim()
    const result = await run(
      request('card', {
        action: 'grade',
        id: card.id,
        skill,
        grade: verified ? (correct ? 2 : 0) : grade,
        verified,
      }),
      undefined,
    )
    if (result) {
      const passed = verified ? correct : grade >= 2
      setDone([...done, card.id])
      setLog([...log, { id: card.id, word: card.word, passed }])
      clear()
      setIndex(0)
    }
    setBusy(false)
  }
  const [, tick] = useState(0)
  useEffect(() => {
    if (card) return
    const timer = setInterval(() => tick((count) => count + 1), 20000)
    return () => clearInterval(timer)
  }, [!card])
  async function undo() {
    if (busy || !log.length) return
    const card = await run<Card>(request('undo'))
    if (!card) return
    setDone(done.filter((id) => id !== card.id))
    setLog(log.slice(0, -1))
    clear()
    setIndex(0)
  }
  function skip() {
    if (queue.length < 2) return
    clear()
    setIndex(index + 1)
  }
  const checked = exact && !!answer.trim()
  const pass = () => {
    if (!show) setShow(true)
    else if (checked) void grade(correct ? 2 : 0)
  }
  const keys = useRef<(event: KeyboardEvent) => void>()
  keys.current = (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return
    if (document.querySelector('.dialog')) return
    if (typingIn(event.target)) {
      // Enter answers an exact question. Free writing keeps it for new lines.
      if (
        event.key === 'Enter' &&
        !event.shiftKey &&
        card &&
        exact &&
        (event.target as Element).matches('.reply-field')
      ) {
        event.preventDefault()
        pass()
      }
      return
    }
    const key = event.key.toLowerCase()
    if (key === 'z') return void undo()
    if (!card) return
    if (key === ' ' || key === 'enter') {
      if ((event.target as Element).closest('button,a,summary')) return
      event.preventDefault()
      pass()
    } else if (show && !checked && /^[1-4]$/.test(key)) void grade((Number(key) - 1) as Grade)
    else if (key === 's') skip()
    else if (key === 'p')
      void speaker.play(
        [card.word],
        data.profile.voice,
        data.profile.level,
        () => {},
        () => {},
      )
  }
  useEffect(() => {
    const press = (event: KeyboardEvent) => keys.current!(event)
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [])
  const practiceText = (available.length ? available : done.map((id) => data.cards[id]).filter(Boolean))
    .slice(0, 6)
    .map((card) => card.word + ' · ' + card.meaning.slice(0, 50))
    .join('\n')
  const remembered = log.filter((item) => item.passed).length,
    missed = log.filter((item) => !item.passed)
  const upNext = Object.values(data.cards)
    .filter((card) => card.saved && card.pinned !== 'known' && card.due > Date.now())
    .sort((first, second) => first.due - second.due)[0]
  const prompt = {
    sentence: '用它写一个新句子。',
    use: '想一个真实场景，用它说出你的想法。',
    grammar: '这条规则什么时候用？试着举个例子。',
    speak: '听一遍，再录下自己的发音。',
    blank: '原句里找不到这个词形，改成回想意思。',
  }[mode as string]
  return (
    <div class="narrow stack">
      <PageTitle
        title="复习"
        action={
          <select
            aria-label="练习方式"
            value={format}
            onChange={(event) => {
              setFormat(event.currentTarget.value)
              clear()
            }}
          >
            {Object.entries(formats).map(([value, label]) => (
              <option value={value}>{label}</option>
            ))}
          </select>
        }
      />
      {(card || log.length > 0) && (
        <div class="stack-tight">
          <Meter value={done.length / Math.max(1, done.length + queue.length)} />
          <div class="spread">
            <small>
              完成 {done.length}，还剩 {queue.length}
            </small>
            <div class="row">
              {log.length > 0 && (
                <button class="link" onClick={undo}>
                  <Undo2 size={14} />
                  撤销上一个
                </button>
              )}
              {queue.length > 1 && (
                <button class="link" onClick={skip}>
                  稍后再练
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {card ? (
        <div class="sheet exercise" key={card.id}>
          <small>
            {formats[mode]}
            {card.kind !== '单词' && ` · ${card.kind}`}
          </small>
          {mode === 'blank' && sample?.answer ? (
            <p class="passage">{sample.question}</p>
          ) : mode === 'spell' || mode === 'listen' ? (
            <div class="audio-prompt">
              <Play text={card.word} label="播放" />
              <p>{mode === 'spell' ? '听写出这个表达。' : '听一遍，想想它的意思。'}</p>
            </div>
          ) : mode === 'translate' ? (
            <p class="passage pre">{card.meaning || '这个表达还没有释义，请换一种练习方式。'}</p>
          ) : (
            <div class="stack-tight">
              <div class="big-term">
                {card.word} <Play text={card.word} />
              </div>
              <p class="muted">{prompt || (sample?.text ? '它在这句话里是什么意思？' : '它是什么意思？')}</p>
              {!prompt && sample?.text && normalize(sample.text) !== normalize(card.word) && (
                <p class="english">{sample.text}</p>
              )}
            </div>
          )}
          {mode === 'speak' && <Recorder target={card.word} />}
          {training && (
            <textarea
              class="reply-field"
              aria-label="你的答案"
              disabled={show}
              spellcheck={false}
              autoComplete="off"
              rows={exact ? 1 : 3}
              value={answer}
              onInput={(event) => setAnswer(event.currentTarget.value)}
              placeholder={exact ? '输入答案，回车核对' : '写下你的答案，再和参考对比'}
            />
          )}
          {!show ? (
            <button class="primary wide" onClick={() => setShow(true)}>
              {checked ? '核对答案' : '显示答案'}
            </button>
          ) : (
            <>
              <div class="solution">
                <div class="spread">
                  <h2 class="serif">{solution || card.word}</h2>
                  <Play text={card.word} />
                </div>
                <p class="pre">{card.meaning || '还没有释义'}</p>
                {sample?.text && <p class="english">{sample.text}</p>}
                {card.original && <small>{card.original}</small>}
                {card.note && <p class="pre">{card.note}</p>}
              </div>
              {answer && !exact && (
                <RemoteAnswer
                  task="explain"
                  text={`目标表达：${card.word}。请批改我的${formats[mode]}：${answer}`}
                >
                  请 AI 看看我写的
                </RemoteAnswer>
              )}
              {checked ? (
                <button class="primary wide" disabled={busy} onClick={() => grade(correct ? 2 : 0)}>
                  {correct ? '答对了' : '还差一点，过会儿再来'}，继续 <ArrowRight size={16} />
                </button>
              ) : (
                <div class="grade-grid">
                  {['忘记了', '有点模糊', '记得', '很轻松'].map((label, index) => (
                    <button
                      aria-label={label}
                      title={`快捷键 ${index + 1}`}
                      disabled={busy}
                      onClick={() => grade(index as Grade)}
                    >
                      {label}
                      <small>
                        {span(schedule(card, index as Grade, Date.now(), data.profile.recallGoal).interval)}后
                      </small>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      ) : log.length ? (
        <div class="sheet">
          <div>
            <p class="big-term">
              想起 {remembered} / {log.length}
            </p>
            <p class="muted">
              {missed.length ? '没想起来的过几分钟会再出现。' : '全都记得，间隔会拉长。'}
              {upNext && `下一个在 ${when(upNext.due)}。`}
            </p>
          </div>
          {missed.length > 0 && (
            <div class="row gap-s">
              {missed.map((item) => (
                <button class="choice serif" onClick={() => go('study/' + encodeURIComponent(item.id))}>
                  {item.word}
                </button>
              ))}
            </div>
          )}
          <div class="row">
            <button class="primary" onClick={() => go('reader/shelf')}>
              去读点东西
            </button>
            <button class="link" onClick={() => go('growth')}>
              看记录
            </button>
          </div>
        </div>
      ) : (
        <Empty
          title="现在没有要复习的"
          info={
            upNext
              ? `下一个在 ${when(upNext.due)}。想多练，可以不等到期就开始。`
              : '读的时候收藏几个表达，它们会按记忆的快慢回到这里。'
          }
          action={
            upNext ? (
              <button class="outline" onClick={() => setPractice(true)}>
                提前练一轮
              </button>
            ) : (
              <button class="outline" onClick={() => go('reader/sample')}>
                读示例短文
              </button>
            )
          }
        />
      )}
      {practiceText && !show && (
        <details>
          <summary>用这些词生成一篇新短文</summary>
          <RemoteAnswer task="practice" text={practiceText}>
            <Sparkles size={15} /> 生成短文和理解题
          </RemoteAnswer>
        </details>
      )}
    </div>
  )
}
export function Recorder({ target }: { target: string }) {
  const { notice, snap, confirm } = useStore()
  const recorder = useRef<MediaRecorder>(),
    preview = useRef(''),
    timer = useRef(0),
    generation = useRef(0)
  const [waiting, setWaiting] = useState(false)
  const [recording, setRecording] = useState(false),
    [blob, setBlob] = useState<Blob>(),
    [url, setUrl] = useState(''),
    [answer, setAnswer] = useState(''),
    [busy, setBusy] = useState(false)
  function stop() {
    if (recorder.current?.state === 'recording') recorder.current.stop()
    recorder.current?.stream.getTracks().forEach((track) => track.stop())
    clearTimeout(timer.current)
    setRecording(false)
  }
  useEffect(
    () => () => {
      generation.current++
      if (recorder.current) recorder.current.onstop = null
      stop()
      if (preview.current) URL.revokeObjectURL(preview.current)
    },
    [],
  )
  useEffect(() => {
    if (snap.info.privacy) {
      generation.current++
      setWaiting(false)
      stop()
    }
  }, [snap.info.privacy])
  async function start() {
    if (waiting || busy) return
    if (recording) {
      stop()
      return
    }
    const ticket = ++generation.current
    setWaiting(true)
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const chunks: Blob[] = []
      if (ticket !== generation.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      const device = (recorder.current = new MediaRecorder(stream))
      device.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data)
      }
      device.onstop = () => {
        if (preview.current) URL.revokeObjectURL(preview.current)
        const recording = new Blob(chunks, { type: device.mimeType })
        setBlob(recording)
        preview.current = URL.createObjectURL(recording)
        setUrl(preview.current)
        setAnswer('')
      }
      device.start()
      timer.current = window.setTimeout(stop, 30000)
      setRecording(true)
    } catch {
      stream?.getTracks().forEach((track) => track.stop())
      if (ticket === generation.current) notice('用不了麦克风。请在学习中心页面里允许使用麦克风，再试一次。')
    } finally {
      if (ticket === generation.current) setWaiting(false)
    }
  }
  async function assess() {
    if (
      !blob ||
      !(await confirm({
        title: '发送这段录音？',
        body: '录音和目标句会发给你配置的语音模型。录音不会保存在本机。',
        action: '发送',
      }))
    )
      return
    setBusy(true)
    try {
      const result = await request('speech', { text: target, audio: await wavAudio(blob) })
      setAnswer(result.text)
    } catch (error) {
      notice(speakableError(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div class="stack-tight">
      <div class="row">
        <button class={recording ? 'danger' : 'outline'} disabled={waiting || busy} onClick={start}>
          <Mic size={16} />
          {waiting ? '等待允许麦克风…' : recording ? '结束录音' : url ? '重新录音' : '录下跟读'}
        </button>
        <small>最长 30 秒，不保存</small>
      </div>
      {url && !recording && (
        <>
          <audio controls src={url} />
          <button class="subtle" disabled={busy || waiting || snap.info.privacy} onClick={assess}>
            {busy ? '正在听…' : '请 AI 听听发音'}
          </button>
        </>
      )}
      {answer && <p class="answer">{answer}</p>}
    </div>
  )
}
export function Listen() {
  const { snap, notice, profile, go } = useStore()
  const [text, setText] = useState(
      snap.focus?.context.text || 'The last train was delayed by fog. We decided to walk home instead.',
    ),
    [hide, setHide] = useState(false),
    [playing, setPlaying] = useState(false),
    [line, setLine] = useState(''),
    [dictation, setDictation] = useState(''),
    [checked, setChecked] = useState<ReturnType<typeof compareDictation>>()
  const prefs = snap.data.profile,
    voice = prefs.voice
  useEffect(() => () => speaker.stop(), [])
  useEffect(() => {
    if (snap.info.privacy) {
      setPlaying(false)
      setLine('')
    }
  }, [snap.info.privacy])
  async function play() {
    if (playing) {
      speaker.stop()
      setPlaying(false)
      setLine('')
      return
    }
    setPlaying(true)
    await speaker.play(
      [text],
      voice,
      prefs.level,
      (_, value) => setLine(value),
      (error) => {
        setPlaying(false)
        setLine('')
        if (error) notice(error)
      },
      true,
    )
  }
  return (
    <>
      <PageTitle
        title="听说"
        action={
          <button class="outline" onClick={() => go('settings/voice')}>
            语音设置
          </button>
        }
      >
        贴一段英文，先听，再跟读，最后试着默写。
      </PageTitle>
      <div class="two">
        <Section title="听和跟读">
          {hide ? (
            <div class="hidden-text">
              <Headphones size={28} strokeWidth={1.6} />
              <span class="muted">原文已遮住，只用耳朵</span>
            </div>
          ) : (
            <textarea
              aria-label="要听的英文"
              rows={6}
              class="reading-field"
              value={text}
              onInput={(event) => {
                setText(event.currentTarget.value)
                setChecked(undefined)
              }}
            />
          )}
          {line && !hide && <p class="quote english">{line}</p>}
          <div class="row">
            <button class="primary" disabled={!text.trim()} onClick={play}>
              <Volume2 size={17} />
              {playing ? '停止' : '播放'}
            </button>
            <button class="outline" onClick={() => setHide(!hide)}>
              {hide ? '显示原文' : '遮住原文'}
            </button>
          </div>
          <label>
            <span class="spread">
              速度 <small class="num">{voice.rate.toFixed(2)}×</small>
            </span>
            <input
              type="range"
              min="0.5"
              max="1.6"
              step="0.05"
              value={voice.rate}
              onChange={(event) => profile({ voice: { ...voice, rate: Number(event.currentTarget.value) } })}
            />
          </label>
          <small>
            每句读 {voice.repeat} 遍{voice.shadow && '，读完留出跟读时间'}
            {voice.adaptive && '，按你的水平放慢或加快'}
          </small>
          <Recorder key={text} target={text} />
        </Section>
        <Section title="默写">
          <textarea
            aria-label="你听到的内容"
            class="reading-field"
            placeholder="听到什么写什么，标点和大小写不算"
            rows={6}
            spellcheck={false}
            value={dictation}
            onInput={(event) => {
              setDictation(event.currentTarget.value)
              setChecked(undefined)
            }}
          />
          <button
            class="outline"
            disabled={!dictation.trim()}
            onClick={() => setChecked(compareDictation(text, dictation))}
          >
            <Check size={15} />
            对照原文
          </button>
          {checked && (
            <div class="quote">
              <b>{checked.exact ? '一字不差' : `听对 ${checked.right} / ${checked.words.length} 个词`}</b>
              <p class="english">
                {checked.words.map((item) =>
                  item.right ? (
                    item.word + ' '
                  ) : (
                    <>
                      <mark>{item.word}</mark>{' '}
                    </>
                  ),
                )}
              </p>
              {!checked.exact && <small>标出的是漏掉或写错的词。</small>}
            </div>
          )}
        </Section>
      </div>
    </>
  )
}
