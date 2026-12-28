import { useEffect, useRef, useState } from 'preact/hooks'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  ChevronRight,
  ExternalLink,
  Languages,
  Pause,
  PenLine,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-preact'
import { getSnapshot, request, speakableError } from './bridge.ts'
import {
  coachSource,
  counts,
  domainOf,
  hash,
  kinds,
  sensitive,
  type Context,
  type Lesson,
  type Line,
  type Message,
} from './model.ts'
import { grammarHints } from './offline.ts'
import { Dialog, Lookup, PageTitle, Play, RemoteAnswer, Section, speaker, useStore } from './ui.tsx'

const demo: Lesson = {
  id: 'a:sample',
  title: '雨停之前，去读一本书',
  site: '织读原创 · 练习短文',
  position: 0,
  savedAt: 0,
  notes: {},
  paragraphs: [
    '昨晚的天气预报说，今天会有大雨。我还是决定出门，去河边的咖啡店读书。',
    'The match was called off owing to adverse weather conditions. For once, I had a whole afternoon to myself.',
    '这家咖啡店周末提供免费续杯。窗边的位子上，有人正低头画着街道的轮廓。',
    'I sat by the window and opened a book about sustainable cities. The writer asked a simple question: What would change if everyone lived within a short walk of a park?',
    '作者从公共交通谈到空气质量，又把话题带回日常生活。原来城市可以从一扇窗户开始观察。',
    'Outside, two children were racing paper boats along the edge of the road. A stranger stopped to help them clear a path through the leaves.',
    'By the time the rain stopped, I had read only twelve pages. But the street I walked home along felt like a completely different place.',
  ],
}
export function SentencePanel({ context }: { context: Context }) {
  const { run, notice } = useStore(),
    [show, setShow] = useState(false),
    [answer, setAnswer] = useState(''),
    [kind, setKind] = useState('表达'),
    [term, setTerm] = useState('')
  const hints = grammarHints(context.text)
  async function save(word: string, meaning: string, kind: string) {
    if (!word.trim() || !meaning.trim()) {
      notice('请补充表达和你的理解')
      return
    }
    await run(
      request('card', {
        action: 'save',
        entry: { word, lemma: word, meaning, kind, sense: kind === '语法' ? meaning.slice(0, 45) : '' },
        context,
      }),
      '已加入个人知识库',
    )
  }
  return (
    <div class="stack">
      <div class="quote">
        <div class="spread">
          <small>选中内容</small>
          <Play text={context.text} />
        </div>
        <p class="english">{context.text}</p>
        {context.original && context.original !== context.text && (
          <>
            <small>原句对照</small>
            <p>{context.original}</p>
          </>
        )}
      </div>
      <div>
        <div class="spread">
          <h3>句子线索</h3>
          <small>离线规则</small>
        </div>
        {hints.length ? (
          hints.map((hint) => (
            <div class="hint">
              <div class="spread">
                <b>
                  {hint.term} · {hint.type}
                </b>
                <button
                  class="icon"
                  title="收藏语法"
                  onClick={() => save(hint.term, hint.type + '：' + hint.tip, '语法')}
                >
                  <Plus size={15} />
                </button>
              </div>
              {hint.tip}
            </div>
          ))
        ) : (
          <p class="muted">未识别出可靠的常见结构。可以查词或请求逐句讲解。</p>
        )}
      </div>
      <div class="row tags">
        {Array.from(new Set(context.text.match(/[a-zA-Z]+(?:['’-][a-zA-Z]+)*/g) || []))
          .slice(0, 42)
          .map((word) => (
            <button class={'choice ' + (term === word ? 'selected' : '')} onClick={() => setTerm(word)}>
              {word}
            </button>
          ))}
      </div>
      {term && <Lookup key={term} initial={term} context={context} />}
      <RemoteAnswer task="explain" text={context.text}>
        翻译、句子成分与长难句拆解 <Sparkles size={15} />
      </RemoteAnswer>
      <button class="subtle" onClick={() => setShow(!show)}>
        <Bookmark size={15} />
        记为知识点
      </button>
      {show && (
        <div class="stack-tight">
          <select value={kind} onChange={(event) => setKind(event.currentTarget.value)}>
            {kinds.map((item) => (
              <option>{item}</option>
            ))}
          </select>
          <textarea
            placeholder="写下该表达的意思或使用场合"
            value={answer}
            onInput={(event) => setAnswer(event.currentTarget.value)}
          />
          <button class="primary" onClick={() => save(context.text.slice(0, 125), answer, kind)}>
            保存到复习
          </button>
        </div>
      )}
    </div>
  )
}
export function Side() {
  const { snap, go } = useStore()
  const focus = snap.focus,
    context = focus?.context || { text: '' }
  const [mode, setMode] = useState(focus?.entry ? 'word' : 'sentence')
  const [input, setInput] = useState(context.text)
  const focusKey = JSON.stringify([
    snap.tabId,
    focus?.entry?.id,
    focus?.entry?.word,
    context.text,
    context.original,
  ])
  useEffect(() => {
    setMode(focus?.entry ? 'word' : focus?.selection ? 'sentence' : 'word')
    setInput(context.text)
  }, [focusKey])
  return (
    <div class="side-inner">
      <div class="spread">
        <h2>精读侧栏</h2>
        <button class="icon" onClick={() => go('home')} title="学习中心">
          <ExternalLink size={17} />
        </button>
      </div>
      <div class="segments wide">
        {[
          ['word', '查词'],
          ['sentence', '查句'],
          ['coach', '提问'],
        ].map(([value, label]) => (
          <button class={value === mode ? 'selected' : ''} onClick={() => setMode(value)}>
            {label}
          </button>
        ))}
      </div>
      {mode === 'word' ? (
        <Lookup key={focusKey} context={context} initial={focus?.entry?.word} preset={focus?.entry} />
      ) : mode === 'sentence' ? (
        <>
          <textarea
            placeholder="在网页上选择一句话，或粘贴到这里"
            value={input}
            onInput={(event) => setInput(event.currentTarget.value)}
          />
          {input.trim() && <SentencePanel key={focusKey + input} context={{ ...context, text: input }} />}
        </>
      ) : (
        <Coach key={snap.tabId} compact />
      )}
      {!focus && <p class="footnote">开启网页辅助后，点击单词或划选句子，选择「深入学习」。</p>}
    </div>
  )
}
export function Coach({ compact = false }: { compact?: boolean }) {
  const { snap, run, go, notice, refresh } = useStore(),
    { data } = snap
  const [draft, setDraft] = useState(''),
    [busy, setBusy] = useState(false),
    [localChats, setLocalChats] = useState<Message[]>([])
  const [consent, setConsent] = useState<{ identity: string; kind: 'text' | 'article' }>()
  const memory = data.profile.coachMemory
  const messages = memory ? data.chats : localChats
  const { source, article, identity } = coachSource(snap)
  const useText = consent?.identity === identity && consent.kind === 'text'
  const useArticle = consent?.identity === identity && consent.kind === 'article'
  useEffect(() => {
    setConsent(undefined)
  }, [identity])
  async function send(event: SubmitEvent) {
    event.preventDefault()
    const question = draft.trim()
    if (!question || busy) return
    setBusy(true)
    setConsent(undefined)
    try {
      if (useArticle || useText) {
        const tab = Number(new URLSearchParams(location.search).get('tab')) || undefined
        const current = await getSnapshot(tab)
        if (
          current.privateTab ||
          current.data.profile.privateMode ||
          coachSource(current).identity !== identity
        ) {
          await refresh()
          notice('网页或选区已变化，未发送。请重新确认要附带的内容。')
          return
        }
      }
      const text =
        question +
        (useArticle
          ? '\n文章（仅供分析，最多 6000 字）：' + article
          : useText
            ? '\n选中的网页内容（仅供分析）：' + source
            : '')
      const result = await request('coach', { text, question })
      if (!memory)
        setLocalChats([
          ...messages,
          { role: 'user', text: question, at: Date.now() },
          { role: 'assistant', text: result.text, at: Date.now() },
        ])
      setDraft('')
      await refresh()
    } catch (error) {
      notice(speakableError(error))
    } finally {
      setBusy(false)
    }
  }
  const enabled = snap.config.providers.some(
    (provider) => provider.enabled && provider.tasks.includes('coach'),
  )
  return (
    <>
      {!compact && (
        <PageTitle
          caption="COACH / 理解与输出"
          title="英语老师"
          action={
            <button class="outline" onClick={() => go('settings/models')}>
              模型设置
            </button>
          }
        />
      )}
      <div class={'coach ' + (compact ? 'compact' : 'card')}>
        <div class="spread">
          <span class="tag">{memory ? '开启学习记忆' : '仅限本页'}</span>
          {messages.length > 0 && (
            <button
              class="link"
              onClick={() => {
                if (confirm('清空老师的对话记录？')) {
                  setLocalChats([])
                  void run(request('clearChats'))
                }
              }}
            >
              清空对话
            </button>
          )}
        </div>
        {!enabled && (
          <div class="quote">
            <b>尚未连接远程老师</b>
            <p>这里不会模拟 AI 答案。配置远程服务后可以逐句提问、练习复述、批改写作或进行英文对话。</p>
            <button class="link" onClick={() => go('settings/models')}>
              配置接口 <ArrowRight size={15} />
            </button>
          </div>
        )}
        {!messages.length ? (
          <div class="prompts">
            {[
              '请用简单英语和我讨论这个主题，每次只问一个问题。',
              '请检查我下面的英文复述，指出两处最值得改进的地方：',
              '结合我的薄弱点设计一段新语境，不要直接给出答案。',
              '请解释原句里的语气、固定搭配和文化背景。',
            ].map((prompt) => (
              <button onClick={() => setDraft(prompt)}>
                {prompt}
                <ArrowUpRightIcon />
              </button>
            ))}
          </div>
        ) : (
          <div class="chat-log">
            {messages.slice(-24).map((item) => (
              <div class={'message ' + item.role}>
                <small>{item.role === 'user' ? '我' : '英语老师'}</small>
                <p>{item.text}</p>
              </div>
            ))}
          </div>
        )}
        {source && (
          <label class="check">
            <input
              type="checkbox"
              disabled={busy || useArticle}
              checked={useText}
              onChange={(event) =>
                setConsent(event.currentTarget.checked ? { identity, kind: 'text' } : undefined)
              }
            />
            仅本次附带所选片段：{source.slice(0, 90)}
          </label>
        )}
        {snap.lesson && article && (
          <label class="check">
            <input
              type="checkbox"
              disabled={busy}
              checked={useArticle}
              onChange={(event) =>
                setConsent(event.currentTarget.checked ? { identity, kind: 'article' } : undefined)
              }
            />
            仅本次授权附带文章《{snap.lesson.title}》正文（最多 6000 字）
          </label>
        )}
        <form class="stack-tight" onSubmit={send}>
          <textarea
            rows={compact ? 4 : 5}
            placeholder="输入问题、英文造句或文章复述…"
            maxLength={5000}
            value={draft}
            onInput={(event) => setDraft(event.currentTarget.value)}
          />
          <div class="spread">
            <small>
              {memory ? '发送学习偏好、易错点与最近 8 条对话' : '不保存新对话'} ·{' '}
              {useArticle ? '包含文章正文' : useText ? '包含所选片段' : '不发送网页正文'}
            </small>
            <button class="primary" disabled={busy || !draft.trim() || !enabled}>
              <Send size={15} />
              {busy ? '等待回答…' : '发送'}
            </button>
          </div>
        </form>
      </div>
    </>
  )
}
function ArrowUpRightIcon() {
  return <ArrowRight size={15} />
}
export function Reader({ detail }: { detail?: string }) {
  const { snap, run, notice } = useStore()
  const [custom, setCustom] = useState<Lesson>(),
    [paste, setPaste] = useState(false)
  const saved = Object.values(snap.data.articles).sort((first, second) => second.savedAt - first.savedAt)
  const lesson =
    custom ||
    (detail === 'sample'
      ? snap.data.articles[demo.id] || demo
      : detail
        ? snap.data.articles[detail]
        : snap.lesson)
  const [library, setLibrary] = useState(false)
  useEffect(() => {
    setLibrary(false)
    setCustom(undefined)
  }, [detail])
  function create(event: SubmitEvent) {
    event.preventDefault()
    const form = new FormData(event.currentTarget as HTMLFormElement)
    const text = String(form.get('passage') || '').trim(),
      title = String(form.get('title') || '').trim() || '我的精读文章'
    if (!text || sensitive(text)) {
      notice('请移除敏感信息或补充正文')
      return
    }
    const paragraphs = text
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean)
    if (paragraphs.some((line) => line.length > 6000)) {
      notice('单段超过 6000 字，请先分段')
      return
    }
    setCustom({
      id: 'a:' + hash(text),
      title,
      site: '手动添加',
      paragraphs,
      notes: {},
      position: 0,
      savedAt: 0,
    })
    setLibrary(false)
    setPaste(false)
  }
  if (lesson && !library) return <Reading key={lesson.id} lesson={lesson} leave={() => setLibrary(true)} />
  return (
    <>
      <PageTitle
        caption="READER / 沉浸阅读"
        title="阅读书架"
        action={
          <button class="primary" onClick={() => setPaste(true)}>
            <Plus size={16} />
            粘贴文章
          </button>
        }
      />
      <Section
        title="从这里开始"
        description="也可以在网页工具栏点书本图标，切换成纯净阅读模式。只有主动收藏的文章才会长期保留。"
      >
        <button
          class="list-row"
          onClick={() => {
            setCustom(demo)
            setLibrary(false)
          }}
        >
          <div>
            <strong>{demo.title}</strong>
            <small>织读原创 · 中英混合示例</small>
          </div>
          <span>
            开始试读 <ArrowRight size={16} />
          </span>
        </button>
        {snap.lesson && (
          <button
            class="list-row"
            onClick={() => {
              setCustom(snap.lesson)
              setLibrary(false)
            }}
          >
            <div>
              <strong>{snap.lesson.title}</strong>
              <small>当前网页 · 临时会话</small>
            </div>
            <ChevronRight size={16} />
          </button>
        )}
      </Section>
      <Section title={`收藏文章 · ${saved.length}`}>
        {saved.length ? (
          saved.map((article) => (
            <div class="spread">
              <button
                class="list-row grow"
                onClick={() => {
                  setCustom(article)
                  setLibrary(false)
                }}
              >
                <div>
                  <strong>{article.title}</strong>
                  <small>
                    {article.site} · 上次读到第 {article.position + 1} 段
                  </small>
                </div>
                <ChevronRight size={16} />
              </button>
              <button
                title="删除收藏"
                class="icon"
                onClick={() => {
                  if (confirm('移除文章全文和段落笔记？'))
                    void run(request('article', { remove: true, id: article.id }))
                }}
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))
        ) : (
          <p>你还没有收藏文章。阅读时点击「收藏全文」即可保留原文和进度。</p>
        )}
      </Section>
      {paste && (
        <Dialog title="粘贴一篇文章" onClose={() => setPaste(false)}>
          <form class="stack" onSubmit={create}>
            <label>
              标题
              <input name="title" maxLength={160} />
            </label>
            <label>
              正文
              <textarea name="passage" rows={12} maxLength={120000} required />
            </label>
            <button class="primary">进入精读</button>
          </form>
        </Dialog>
      )}
    </>
  )
}
function Reading({ lesson, leave }: { lesson: Lesson; leave: () => void }) {
  const { snap, run, notice } = useStore()
  const profile = snap.data.profile,
    saved = snap.data.articles[lesson.id]
  const [lines, setLines] = useState<Record<number, Line>>({}),
    [position, setPosition] = useState(Math.min(lesson.position, lesson.paragraphs.length - 1)),
    [dual, setDual] = useState(false),
    [notes, setNotes] = useState<Record<string, string>>(saved?.notes || lesson.notes),
    [playing, setPlaying] = useState(false),
    [speaking, setSpeaking] = useState(-1),
    [font, setFont] = useState(20),
    [original, setOriginal] = useState(false),
    [clip, setClip] = useState<Context>(),
    [word, setWord] = useState(''),
    [compose, setCompose] = useState(false),
    [output, setOutput] = useState(''),
    [status, setStatus] = useState('')
  const mounted = useRef(true),
    seen = useRef(new Set<number>()),
    pending = useRef(new Set<number>()),
    article = useRef<HTMLDivElement>(null),
    positionRef = useRef(position),
    notesRef = useRef(notes)
  const privacy = useRef(snap.info.privacy)
  privacy.current = snap.info.privacy
  useEffect(() => {
    if (snap.info.privacy) {
      setPlaying(false)
      setSpeaking(-1)
    }
  }, [snap.info.privacy])
  const textAt = (index: number) =>
    original ? lesson.paragraphs[index] : lines[index]?.text || lesson.paragraphs[index]
  const progress = (index: number, extra: Record<string, unknown> = {}) =>
    request('progress', {
      tabId: lesson.sourceTab,
      id: lesson.id,
      position: index,
      notes: notesRef.current,
      ...extra,
    })
  function goto(index: number) {
    positionRef.current = index
    setPosition(index)
    article.current
      ?.querySelector(`[data-paragraph="${index}"]`)
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }
  useEffect(() => {
    let timer = 0,
      readTimer = 0,
      lastInteraction = Date.now(),
      seconds = 0
    const activity = () => {
      lastInteraction = Date.now()
    }
    const controller = new AbortController()
    for (const name of ['scroll', 'keydown', 'pointerdown', 'pointermove'])
      window.addEventListener(name, activity, { signal: controller.signal, passive: true })
    const observer = new IntersectionObserver(
      (events) => {
        const visible = events.filter((event) => event.isIntersecting)
        if (!visible.length) return
        const index = Number((visible[0].target as HTMLElement).dataset.paragraph)
        clearTimeout(timer)
        timer = window.setTimeout(() => {
          positionRef.current = index
          setPosition(index)
        }, 260)
      },
      { rootMargin: '-15% 0px -55% 0px' },
    )
    for (const paragraph of article.current?.querySelectorAll('[data-paragraph]') || [])
      observer.observe(paragraph)
    if (position > 0)
      article.current?.querySelector(`[data-paragraph="${position}"]`)?.scrollIntoView({ block: 'center' })
    mounted.current = true
    readTimer = window.setInterval(() => {
      if (privacy.current) {
        seconds = 0
        return
      }
      if (document.hidden || Date.now() - lastInteraction > 75000) return
      const paragraphs = Array.from(
        article.current?.querySelectorAll<HTMLElement>('[data-paragraph]') || [],
      ).filter((node) => {
        const rect = node.getBoundingClientRect()
        return rect.top < innerHeight && rect.bottom > 0
      })
      if (!paragraphs.length) return
      seconds += 3
      const text = paragraphs
        .flatMap((node) => {
          const index = Number(node.dataset.paragraph)
          if (seen.current.has(index)) return []
          seen.current.add(index)
          return [node.querySelector('.reading-copy')?.textContent || '']
        })
        .join(' ')
      if (text || seconds >= 15) {
        void request('exposure', { info: { ...counts(text), domain: domainOf(text), seconds } }).catch(
          () => {},
        )
        seconds = 0
      }
    }, 3000)
    return () => {
      mounted.current = false
      controller.abort()
      observer.disconnect()
      clearTimeout(timer)
      clearInterval(readTimer)
      speaker.stop()
      if (!privacy.current) void progress(positionRef.current).catch(() => {})
    }
  }, [lesson.id])
  useEffect(() => {
    if (original) return
    const start = Math.max(0, position - 1)
    const ids = lesson.paragraphs
      .slice(start, start + 8)
      .map((_, offset) => offset + start)
      .filter((index) => !pending.current.has(index) && !lines[index])
    if (!ids.length) return
    ids.forEach((index) => pending.current.add(index))
    void request<Line[]>('lines', {
      lessonSite: lesson.site,
      lines: ids.map((index) => lesson.paragraphs[index]),
      protected: lesson.protected,
      protectedLines: ids.flatMap((index, offset) =>
        lesson.protectedLines?.includes(index) ? [offset] : [],
      ),
    })
      .then((items) => {
        if (!mounted.current) return
        setLines((previous) => ({
          ...previous,
          ...Object.fromEntries(ids.map((index, offset) => [index, items[offset]])),
        }))
        setStatus(items.find((item) => item.notice)?.notice || '')
      })
      .catch((error) => setStatus(speakableError(error)))
      .finally(() => ids.forEach((index) => pending.current.delete(index)))
  }, [position, original])
  useEffect(() => {
    if (snap.info.privacy) return
    const timer = setTimeout(() => void progress(position).catch(() => {}), 450)
    return () => clearTimeout(timer)
  }, [position, notes, snap.info.privacy])
  function inspect(index: number, term = '') {
    const text = textAt(index),
      context = {
        text,
        original: text === lesson.paragraphs[index] ? undefined : lesson.paragraphs[index],
        site: lesson.site,
      }
    setClip(context)
    setWord(term)
    positionRef.current = index
    setPosition(index)
  }
  function content(index: number) {
    const text = textAt(index),
      marks = original ? [] : lines[index]?.marks || []
    let cursor = 0
    const parts = []
    for (const mark of marks) {
      parts.push(text.slice(cursor, mark.start))
      const target = text.slice(mark.start, mark.end)
      parts.push(
        <button
          class="word-mark"
          title={mark.why}
          onClick={(event) => {
            event.stopPropagation()
            inspect(index, target)
          }}
          style={{ '--strength': mark.power }}
        >
          {target}
        </button>,
      )
      cursor = mark.end
    }
    parts.push(text.slice(cursor))
    return parts
  }
  function play() {
    if (playing) {
      speaker.stop()
      setPlaying(false)
      setSpeaking(-1)
      return
    }
    setPlaying(true)
    void speaker.play(
      lesson.paragraphs.slice(position).map((_, offset) => textAt(position + offset)),
      profile.voice,
      profile.level,
      (index) => {
        setSpeaking(position + index)
        goto(position + index)
      },
      (error) => {
        setPlaying(false)
        setSpeaking(-1)
        if (error) notice(error)
      },
      true,
    )
  }
  async function save() {
    if (!saved && !confirm('将这篇文章的全文、来源域名和段落笔记保存到本机学习库？')) return
    await run(request('article', { lesson: { ...lesson, position, notes } }), '已收藏全文和笔记')
  }
  return (
    <>
      <div class="spread reader-tools">
        <button class="link" onClick={leave}>
          <ArrowLeft size={16} />
          阅读书架
        </button>
        <div class="row gap-s">
          <button class={dual ? 'subtle selected' : 'outline'} onClick={() => setDual(!dual)}>
            <Languages size={15} />
            对照
          </button>
          <button class="outline" onClick={() => setOriginal(!original)}>
            {original ? '显示改写' : '只看原文'}
          </button>
          <button class="outline" onClick={play}>
            {playing ? <Pause size={15} /> : <Volume2 size={15} />}
            {playing ? '停止' : '伴读'}
          </button>
          <button class="primary" onClick={save}>
            {saved ? <BookmarkCheck size={15} /> : <Bookmark size={15} />}
            {saved ? '保存笔记' : '收藏全文'}
          </button>
        </div>
      </div>
      <div class="reader-grid">
        <div class="paper" ref={article}>
          <div class="eyebrow">{lesson.site}</div>
          <h1>{lesson.title}</h1>
          <div class="spread">
            <small>共 {lesson.paragraphs.length} 段 · 点击段落精读，悬浮改写查看原文</small>
            <div class="row gap-s">
              <button class="icon" onClick={() => setFont(Math.max(16, font - 2))}>
                A−
              </button>
              <button class="icon" onClick={() => setFont(Math.min(30, font + 2))}>
                A+
              </button>
            </div>
          </div>
          {status && <p class="warn">{status}</p>}
          {lesson.paragraphs.map((source, index) => {
            const line = lines[index],
              changed = textAt(index) !== source
            return (
              <div
                key={index}
                class={
                  'paragraph ' + (speaking === index ? 'speaking' : '') + (position === index ? ' here' : '')
                }
                data-paragraph={index}
              >
                <span class="num">{String(index + 1).padStart(2, '0')}</span>
                <p
                  class={'reading-copy ' + (changed ? 'changed' : '')}
                  style={{ fontSize: font }}
                  onClick={() => {
                    const selected = getSelection()?.toString().trim()
                    if (selected) {
                      setClip({ text: selected, original: changed ? source : undefined })
                      setWord(
                        selected.split(/\s+/).length <= 3 && /^[a-z' -]+$/i.test(selected) ? selected : '',
                      )
                    } else inspect(index)
                  }}
                >
                  {content(index)}
                </p>
                {changed && (
                  <div class={'original-copy ' + (dual ? 'always' : '')}>
                    <small>{line?.reason}</small>
                    {source}
                  </div>
                )}
                {notes[index] && <p class="margin-note">{notes[index]}</p>}
              </div>
            )
          })}
          <div class="row">
            <button class="primary" onClick={() => setCompose(true)}>
              用英语复述 <PenLine size={16} />
            </button>
            {lesson.sourceTab && (
              <button
                class="outline"
                onClick={async () => {
                  try {
                    await progress(position, { jump: true })
                    await chrome.tabs.update(lesson.sourceTab!, { active: true })
                  } catch {
                    notice('原标签页已关闭')
                  }
                }}
              >
                回到原网页 <ExternalLink size={15} />
              </button>
            )}
          </div>
        </div>
        <div class="reader-aside stack">
          <Section title={`第 ${position + 1} 段`} action={<Play text={textAt(position)} />}>
            <div class="row gap-s">
              <button class="subtle" disabled={position <= 0} onClick={() => goto(position - 1)}>
                上一段
              </button>
              <button
                class="subtle"
                disabled={position >= lesson.paragraphs.length - 1}
                onClick={() => goto(position + 1)}
              >
                下一段
              </button>
            </div>
            <button class="link" onClick={() => inspect(position)}>
              逐句分析 <ChevronRight size={15} />
            </button>
            <label>
              段落笔记
              <textarea
                value={notes[position] || ''}
                placeholder="记录一个表达或疑问…"
                maxLength={3000}
                disabled={snap.info.privacy}
                onInput={(event) => {
                  const next = { ...notes, [position]: event.currentTarget.value }
                  notesRef.current = next
                  setNotes(next)
                }}
              />
            </label>
            <small>
              {snap.info.privacy
                ? '隐私模式下不记录笔记'
                : saved
                  ? '自动保存到收藏'
                  : '未收藏的笔记不会长期保留'}
            </small>
          </Section>
          <Section title="理解反馈">
            <p class="muted">只调整接下来的材料。</p>
            <div class="row gap-s">
              {[
                ['easy', '太容易'],
                ['difficult', '有点难'],
              ].map(([reason, label]) => (
                <button
                  class="outline"
                  onClick={() => run(request('feedback', { reason }), '已调整后续难度')}
                >
                  {label}
                </button>
              ))}
            </div>
            <small>
              目标英语占比 {Math.round(profile.languageShare * 100)}% · 提示强度{' '}
              {Math.round(profile.aid * 100)}%
            </small>
          </Section>
        </div>
      </div>
      {clip && (
        <Dialog title={word ? '查词' : '句子精读'} onClose={() => setClip(undefined)}>
          {word ? <Lookup initial={word} context={clip} /> : <SentencePanel context={clip} />}
        </Dialog>
      )}
      {compose && (
        <Dialog title="尝试用英语复述" onClose={() => setCompose(false)}>
          <textarea
            rows={7}
            value={output}
            onInput={(event) => setOutput(event.currentTarget.value)}
            placeholder="What surprised you most?"
          />
          <RemoteAnswer
            task="explain"
            text={
              output
                ? `请根据以下原文批改英文复述的准确性、词汇和语法。\n原文节选：${lesson.paragraphs.join('\n').slice(0, 4000)}\n复述：${output}`
                : ''
            }
          >
            发送节选与复述，获得反馈
          </RemoteAnswer>
        </Dialog>
      )}
    </>
  )
}
