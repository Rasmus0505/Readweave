import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import {
  ArrowRight,
  BookMarked,
  ChevronRight,
  Headphones,
  Mic,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-preact'
import { request, speakableError } from './bridge.ts'
import {
  assessmentBand,
  clamp,
  dueCards,
  kinds,
  levelDefaults,
  levels,
  normalize,
  relatedCards,
  retention,
  skillNames,
  type Card,
  type Entry,
  type Grade,
  type Skill,
} from './model.ts'
import {
  Dialog,
  Empty,
  LevelPicker,
  Lookup,
  Meter,
  PageTitle,
  percent,
  Play,
  RemoteAnswer,
  Section,
  speaker,
  useStore,
  when,
  WordCard,
} from './ui.tsx'
import { wavAudio } from './speech.ts'

const checks = [
  [
    ['The bag is on the chair.', 'Where is the bag?', '椅子上', '门边', '床下'],
    ['Leo has two cats but no dogs.', 'Leo 养了几只狗？', '没有', '一只', '两只'],
    ['It is cold, so Mia puts on a coat.', 'Mia 为什么穿外套？', '天冷', '下雨', '要睡觉'],
  ],
  [
    ['The last bus leaves at six. We arrive at five.', 'Will we miss the bus?', '不会', '一定会', '车已取消'],
    [
      'Ana walks to school on sunny days. Today she took a bus because of the rain.',
      'Why did Ana take a bus?',
      'It was raining.',
      'It was sunny.',
      'She was late.',
    ],
    ['Please turn off the light before you leave.', 'What should happen first?', '关灯', '离开', '开灯'],
  ],
  [
    [
      'The soup was too hot to eat, so we waited.',
      'What did we wait for?',
      'The soup to cool.',
      'More soup.',
      'The cook to arrive.',
    ],
    [
      'Even though the train left late, it got to the city on time.',
      'What was delayed?',
      'Departure only.',
      'Arrival only.',
      'Both.',
    ],
    [
      'I borrowed a novel from Sam last week and returned it yesterday.',
      'Who has the novel now?',
      'Sam',
      'The narrator',
      'A shop',
    ],
  ],
  [
    [
      'A ticket includes lunch unless you book the evening tour.',
      'Who needs a separate meal?',
      'Evening visitors.',
      'Everyone.',
      'Morning visitors.',
    ],
    [
      'Most members voted to postpone the trip rather than call it off.',
      'What do they prefer?',
      'Going later.',
      'Cancelling the trip.',
      'Leaving early.',
    ],
    [
      'The device works without a network, provided that the map was saved earlier.',
      'What is essential for offline use?',
      'A downloaded map.',
      'A new account.',
      'A stronger signal.',
    ],
  ],
  [
    [
      'Had I known the library was closed, I would have stayed home.',
      'Which claim is best supported?',
      'I did not know about the closure.',
      'I knew and stayed home.',
      'The library was open.',
    ],
    [
      'The pilot attracted fewer riders than expected, yet those who joined returned frequently.',
      'What was the main weakness?',
      'Initial uptake.',
      'Retention.',
      'Reliability.',
    ],
    [
      'The increase in applications coincided with lower fees, but the survey did not establish causation.',
      'Which claim is justified?',
      'The changes happened together.',
      'Fees caused the increase.',
      'Lower fees had no effect.',
    ],
  ],
  [
    [
      'The panel stopped short of endorsing the plan, citing the paucity of independent evidence.',
      'What did the panel do?',
      'Withheld approval.',
      'Endorsed it with minor changes.',
      'Dismissed independent evidence.',
    ],
    [
      'Far from undermining the account, the discrepancy lends credence to the claim that the reports were independent.',
      'How is the discrepancy interpreted?',
      'It supports independence.',
      'It invalidates all reports.',
      'It proves a shared source.',
    ],
    [
      'The proposal is not without merit, though its benefits hinge on a premise the authors leave untested.',
      'What is the main reservation?',
      'An unverified assumption.',
      'A lack of benefits altogether.',
      'An inaccurate calculation.',
    ],
  ],
  [
    [
      'If the concession was intended to placate detractors, its effect was, if anything, to embolden them.',
      'Which implication best fits?',
      'Critics grew more assertive.',
      'Critics were appeased.',
      'The concession was withdrawn.',
    ],
    [
      'The ostensible precision of the estimate belies the tenuousness of the assumptions underpinning it.',
      'What does the author imply?',
      'The precision is misleading.',
      'The assumptions ensure accuracy.',
      'The estimate is deliberately vague.',
    ],
    [
      'To read the silence as acquiescence is to presuppose the very freedom to dissent that is in dispute.',
      'What flaw is identified?',
      'Assuming a contested condition.',
      'Equating dissent with agreement.',
      'Ignoring an explicit objection.',
    ],
  ],
]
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
    go('home')
  }
  return (
    <>
      <PageTitle caption="PLACEMENT / 校准" title={done ? '本次阅读起点建议' : '找到适合你的起点'} />
      <div class="narrow stack">
        {!started || done ? (
          <Section
            title={
              done
                ? `${results.filter((item) => item.pass).length} / 8 题正确 · 建议 ${levels[level]}`
                : '你现在读英语的感受'
            }
            description={
              done
                ? '这是短篇阅读的粗略估计，不是正式语言等级。你可以改选，只有确认后才会重设五项阅读参数。'
                : '选择接近你的阅读起点，或让八道短阅读题帮你调整。'
            }
          >
            <LevelPicker value={level} onPick={setLevel} />
            <p class="quote">{checks[level][0][0]}</p>
            <p class="muted">
              {
                [
                  '从图片、短词和简单指令开始',
                  '能读懂简单的日常语句',
                  '能理解常见事务和短消息',
                  '能抓住熟悉主题文章的主旨',
                  '能读懂较复杂的新闻和议论',
                  '能处理抽象概念、长句和言外之意',
                  '能辨析细微语气、修辞与论证',
                ][level]
              }
            </p>
            <div class="row">
              <button class="primary" disabled={loading} onClick={apply}>
                采用这个起点 <ArrowRight size={16} />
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
                {done ? '再测一次' : '开始自适应测试'}
              </button>
            </div>
          </Section>
        ) : (
          <Section
            title={`阅读理解 · ${results.length + 1} / 8`}
            description="不查词，不看提示。答对后会尝试更难的材料。"
          >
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
          </Section>
        )}
        <button class="link" onClick={() => go('settings/data')}>
          已有词库？导入学习记录 <ChevronRight size={15} />
        </button>
      </div>
    </>
  )
}
export function Library({ detail }: { detail?: string }) {
  const { snap, go, run } = useStore(),
    [query, setQuery] = useState(''),
    [kind, setKind] = useState('全部'),
    [filter, setFilter] = useState('收藏'),
    [add, setAdd] = useState(false),
    [lookup, setLookup] = useState(false),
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
    .sort((first, second) => second.updated - first.updated)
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
        caption="COLLECTION / 个人知识库"
        title="我的表达"
        action={
          <div class="row">
            <button class="outline" onClick={() => setLookup(true)}>
              <Search size={16} />
              查词
            </button>
            <button class="primary" onClick={() => setAdd(true)}>
              <Plus size={16} />
              添加表达
            </button>
          </div>
        }
      />
      <section class="card">
        <div class="spread filters">
          <div class="segments">
            {['收藏', '待复习', '查词历史'].map((label) => (
              <button class={label === filter ? 'selected' : ''} onClick={() => setFilter(label)}>
                {label}
              </button>
            ))}
          </div>
          <div class="row">
            <select
              value={kind}
              aria-label="知识类型"
              onChange={(event) => setKind(event.currentTarget.value)}
            >
              {['全部', ...kinds].map((item) => (
                <option>{item}</option>
              ))}
            </select>
            <input
              aria-label="搜索表达"
              type="search"
              placeholder="搜索表达、释义或笔记"
              value={query}
              onInput={(event) => setQuery(event.currentTarget.value)}
            />
          </div>
        </div>
        {list.length ? (
          <>
            <small>{list.length} 条记录 · 按最近更新排列</small>
            <div class="list">
              {list.slice(0, limit).map((card) => (
                <button class="list-row card-row" onClick={() => go('study/' + encodeURIComponent(card.id))}>
                  <div>
                    <strong>{card.word}</strong>
                    <small>{card.meaning.split('\n')[0] || card.note || '待补充释义'}</small>
                  </div>
                  <span class="tag">
                    {card.kind}
                    {card.sense ? ' · ' + card.sense : ''}
                  </span>
                  <span>
                    {card.pinned === 'known'
                      ? '已指定掌握'
                      : card.reviews
                        ? `保持估计 ${percent(retention(card))}`
                        : '未检测'}
                  </span>
                  <span>
                    {card.pinned === 'known' ? '不再提示' : when(card.due)}
                    <ChevronRight size={15} />
                  </span>
                </button>
              ))}
            </div>
            {limit < list.length && (
              <button class="subtle" onClick={() => setLimit(limit + 80)}>
                显示更多
              </button>
            )}
          </>
        ) : (
          <Empty
            title={query ? '没有匹配的表达' : '这里还没有记录'}
            info="点网页中的英文查词，选择收藏，或添加你自己的表达。"
            action={
              <button class="subtle" onClick={() => go('settings/data')}>
                导入词表
              </button>
            }
          />
        )}
      </section>
      {lookup && (
        <Dialog title="离线词典" onClose={() => setLookup(false)}>
          <Lookup />
        </Dialog>
      )}
      {add && (
        <Dialog title="添加一条学习内容" onClose={() => setAdd(false)}>
          <form class="stack" onSubmit={create}>
            <label>
              表达或知识点
              <input name="word" required maxLength={125} placeholder="如：look forward to" />
            </label>
            <label>
              知识类型
              <select name="kind">
                {kinds.map((item) => (
                  <option>{item}</option>
                ))}
              </select>
            </label>
            <label>
              释义或规则
              <textarea name="meaning" placeholder="单词和短语留空时会查离线词典" />
            </label>
            <label>
              语境原句
              <textarea name="example" />
            </label>
            <label>
              自己的笔记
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
          <LibraryDetail card={current} />
          <div class="row">
            <button class="subtle" onClick={() => go('review/' + encodeURIComponent(current.id))}>
              单独练习
            </button>
            <button
              class="danger"
              onClick={async () => {
                if (confirm('移除此条记录及其复习历史？')) {
                  await run(request('card', { action: 'remove', id: current.id }))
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
  if (!entry) return <p>读取词条…</p>
  return (
    <>
      <WordCard entry={entry} context={{ text: card.text, original: card.original, site: card.site }} />
      {card.note && <p class="quote">{card.note}</p>}
      {card.examples.length > 1 && (
        <details>
          <summary>更多真实语境 · {card.examples.length}</summary>
          {card.examples.map((example) => (
            <p class="quote">
              {example.text}
              <small>{example.site}</small>
            </p>
          ))}
        </details>
      )}
      <div class="row tags">
        {Object.entries(card.skills).map(([skill, pair]) => (
          <span class="tag">
            {skillNames[skill as Skill]} {pair[0]}/{pair[1]}
          </span>
        ))}
      </div>
      {related.length > 0 && (
        <div>
          <h3>关联表达</h3>
          {related.map((item) => (
            <button class="list-row" onClick={() => go('study/' + encodeURIComponent(item.card.id))}>
              <b>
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
  const target = detail ? data.cards[decodeURIComponent(detail)] : undefined
  const [practice, setPractice] = useState(false),
    [done, setDone] = useState<string[]>([]),
    [format, setFormat] = useState('auto'),
    [index, setIndex] = useState(0),
    [show, setShow] = useState(false),
    [answer, setAnswer] = useState(''),
    [busy, setBusy] = useState(false)
  const available = target
    ? [target]
    : practice
      ? Object.values(data.cards).filter((card) => card.saved)
      : dueCards(data)
  const queue = available.filter((card) => !done.includes(card.id))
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
      verified ? (correct ? '独立答对' : '已安排再次练习') : undefined,
    )
    if (result) {
      setDone([...done, card.id])
      clear()
      setIndex(0)
    }
    setBusy(false)
  }
  const practiceText = available
    .slice(0, 6)
    .map((card) => card.word + ' · ' + card.meaning.slice(0, 50))
    .join('\n')
  return (
    <>
      <PageTitle
        caption="RECALL / 间隔复习"
        title="复习队列"
        action={
          <button class="outline" onClick={() => go('study')}>
            <BookMarked size={16} />
            我的表达
          </button>
        }
      />
      <div class="narrow stack">
        <div class="spread">
          <div class="row">
            <span class="tag">本轮完成 {done.length}</span>
            <small>剩余 {queue.length}</small>
          </div>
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
        </div>
        {card ? (
          <div class="card exercise" key={card.id}>
            <div class="spread">
              <span class="eyebrow">
                {formats[mode]} · {card.kind}
              </span>
              <button
                class="link"
                disabled={queue.length < 2}
                onClick={() => {
                  clear()
                  setIndex(index + 1)
                }}
              >
                稍后再练 <ChevronRight size={14} />
              </button>
            </div>
            {mode === 'blank' && sample?.answer ? (
              <p class="passage">{sample.question}</p>
            ) : mode === 'spell' || mode === 'listen' ? (
              <div class="audio-prompt">
                <Play text={card.word} label="播放目标表达" />
                <p>{mode === 'spell' ? '听后拼写这个表达。' : '听后在心里说出意思。'}</p>
              </div>
            ) : mode === 'translate' ? (
              <p class="passage">{card.meaning || '释义缺失，请先补充或切换题型。'}</p>
            ) : (
              <>
                <div class="big-term">
                  {card.word} <Play text={card.word} />
                </div>
                <p>
                  {mode === 'sentence'
                    ? '用这个表达写一个新句子。'
                    : mode === 'use'
                      ? '设想一个真实场景，用这个表达说出你的想法。'
                      : mode === 'grammar'
                        ? '说一说这条规则的使用条件，试着给个例子。'
                        : mode === 'speak'
                          ? '听一遍，再录下自己的发音。'
                          : mode === 'blank'
                            ? '原句中没有可核对的词形，改用主动回忆。'
                            : '不看提示，先想想它在语境中的意思。'}
                </p>
              </>
            )}
            {mode === 'speak' && <Recorder target={card.word} />}
            {training && (
              <textarea
                class="reply-field"
                disabled={show}
                spellcheck={false}
                autoComplete="off"
                value={answer}
                onInput={(event) => setAnswer(event.currentTarget.value)}
                placeholder={exact ? '输入答案，核对后自动判定' : '写下你的答案，再比对参考内容'}
              />
            )}
            {!show ? (
              <button class="primary wide" onClick={() => setShow(true)}>
                {exact && answer.trim() ? '核对答案' : '显示参考答案'} <ArrowRight size={16} />
              </button>
            ) : (
              <>
                <div class="solution">
                  <div class="spread">
                    <h2>{solution || card.word}</h2>
                    <Play text={card.word} />
                  </div>
                  <p class="pre">{card.meaning || '暂无释义'}</p>
                  {sample?.text && <p class="english">{sample.text}</p>}
                  {card.original && <small>{card.original}</small>}
                  {card.note && <p>{card.note}</p>}
                </div>
                {answer && !exact && (
                  <RemoteAnswer
                    task="explain"
                    text={`目标表达：${card.word}。请批改我的${formats[mode]}：${answer}`}
                  >
                    请 AI 检查我的表达
                  </RemoteAnswer>
                )}
                {exact && answer.trim() ? (
                  <button class="primary wide" disabled={busy} onClick={() => grade(correct ? 2 : 0)}>
                    {correct ? '答对了' : '还差一点'} · 记录并继续 <ArrowRight size={16} />
                  </button>
                ) : (
                  <>
                    <small>这次是自评，用于安排复习、微调辅助，不计入独立检测。</small>
                    <div class="grade-grid">
                      {['忘记了', '有点模糊', '记得', '很轻松'].map((label, index) => (
                        <button disabled={busy} onClick={() => grade(index as Grade)}>
                          {label}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        ) : (
          <section class="card">
            <Empty
              title={done.length ? '本轮完成' : '暂时没有到期内容'}
              info="在网页上收藏表达，系统会按回忆表现安排下一次出现。"
              action={
                <div class="row">
                  <button class="primary" onClick={() => go('reader/sample')}>
                    试读短文
                  </button>
                  <button
                    class="outline"
                    onClick={() => {
                      setPractice(true)
                      setDone([])
                      setIndex(0)
                      if (!Object.values(data.cards).some((card) => card.saved)) go('study')
                    }}
                  >
                    自由练习
                  </button>
                </div>
              }
            />
          </section>
        )}
        {practiceText && (
          <Section title="在新语境里再遇见" description="使用当前队列中的表达，换一个主题读短文。">
            <RemoteAnswer task="practice" text={practiceText}>
              生成补充阅读与理解题 <Sparkles size={16} />
            </RemoteAnswer>
          </Section>
        )}
      </div>
    </>
  )
}
export function Recorder({ target }: { target: string }) {
  const { notice, snap } = useStore()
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
      if (ticket === generation.current) notice('麦克风不可用或未授权。请在扩展独立页面允许麦克风。')
    } finally {
      if (ticket === generation.current) setWaiting(false)
    }
  }
  async function assess() {
    if (!blob || !confirm('发送本次录音和目标句到已配置的远程语音模型？录音默认只在此页面临时保留。')) return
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
          {waiting ? '等待麦克风授权…' : recording ? '结束录音' : url ? '重新录音' : '开始跟读录音'}
        </button>
        <small>限 30 秒 · 暂存在此页</small>
      </div>
      {url && !recording && (
        <>
          <audio controls src={url} />
          <button class="subtle" disabled={busy || waiting || snap.info.privacy} onClick={assess}>
            {busy ? '正在分析…' : '授权发送本次录音，获取发音建议'}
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
    [checked, setChecked] = useState(false)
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
  const clean = (value: string) => normalize(value.replace(/[.,?!]/g, ''))
  return (
    <>
      <PageTitle
        caption="LISTEN & SPEAK / 听说"
        title="听一句，说一句"
        action={
          <button class="outline" onClick={() => go('settings/voice')}>
            语音偏好
          </button>
        }
      />
      <div class="two">
        <Section
          title="听辨与影子跟读"
          description="可粘贴自己的英文，或从网页选区带入。默认使用系统本地英语音色。"
        >
          {hide ? (
            <div class="hidden-text">
              <Headphones size={28} />
              已隐藏原文
            </div>
          ) : (
            <textarea
              rows={6}
              class="reading-field"
              value={text}
              onInput={(event) => {
                setText(event.currentTarget.value)
                setChecked(false)
              }}
            />
          )}
          {line && !hide && <p class="quote">{line}</p>}
          <div class="row">
            <button class="primary" disabled={!text.trim()} onClick={play}>
              <Volume2 size={17} />
              {playing ? '停止' : '开始伴读'}
            </button>
            <button class="outline" onClick={() => setHide(!hide)}>
              {hide ? '显示原文' : '隐藏原文'}
            </button>
          </div>
          <label>
            播放速度 · {voice.rate.toFixed(2)}×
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
            当前设置：{voice.accent} · 每句 {voice.repeat} 遍 · {voice.shadow ? '预留跟读时间' : '连续伴读'}
            {voice.adaptive ? ' · 自动调整语速与停顿' : ''}
          </small>
          <Recorder key={text} target={text} />
        </Section>
        <Section title="试着写下来" description="对照整段英文练习听写，标点及大小写不计。">
          <textarea
            placeholder="输入你听见的内容…"
            rows={6}
            value={dictation}
            onInput={(event) => {
              setDictation(event.currentTarget.value)
              setChecked(false)
            }}
          />
          <button class="subtle" disabled={!dictation.trim()} onClick={() => setChecked(true)}>
            对照原文
          </button>
          {checked && (
            <div class="quote">
              <b>{clean(text) === clean(dictation) ? '拼写一致' : '再留意这些地方'}</b>
              <p>
                {text
                  .split(/\s+/)
                  .map((word, index) =>
                    clean(word) === clean(dictation.split(/\s+/)[index] || '') ? (
                      word + ' '
                    ) : (
                      <mark>{word} </mark>
                    ),
                  )}
              </p>
            </div>
          )}
          <small>自主练习，不将照抄或自我对照当作独立测验成绩。</small>
        </Section>
      </div>
    </>
  )
}
