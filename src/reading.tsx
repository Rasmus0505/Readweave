import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Languages,
  Pause,
  PenLine,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-preact'
import { getSnapshot, request, speakableError, stream } from './bridge.ts'
import {
  coachSource,
  counts,
  domainOf,
  hash,
  kinds,
  letters,
  sensitive,
  wordsIn,
  type Context,
  type Lesson,
  type Line,
  type Message,
  type ReaderLook,
} from './model.ts'
import { lessonFile, lessonMarkdown, paragraphsOf, saveFile } from './exchange.ts'
import { grammarHints } from './offline.ts'
import { demo } from './sample.ts'
import {
  Brand,
  Dialog,
  Empty,
  fmt,
  Lookup,
  PageTitle,
  percent,
  Play,
  RemoteAnswer,
  Section,
  speaker,
  typingIn,
  useStore,
} from './ui.tsx'

const phrase = new RegExp(`^[${letters}'’ -]+$`)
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
      '已加入复习',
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
      <div class="stack-tight">
        <h3>句子结构</h3>
        {hints.length ? (
          hints.map((hint) => (
            <div class="hint">
              <div class="spread">
                <b>
                  <span class="serif">{hint.term}</span> · {hint.type}
                </b>
                <button
                  class="icon"
                  title="收藏这条语法"
                  aria-label="收藏这条语法"
                  onClick={() => save(hint.term, hint.type + '：' + hint.tip, '语法')}
                >
                  <Plus size={15} />
                </button>
              </div>
              {hint.tip}
            </div>
          ))
        ) : (
          <p class="muted">本机规则没认出常见结构。可以点词查看，或请 AI 逐句讲解。</p>
        )}
      </div>
      <div class="row gap-s">
        {Array.from(new Set(wordsIn(context.text)))
          .slice(0, 42)
          .map((word) => (
            <button class={'choice serif ' + (term === word ? 'selected' : '')} onClick={() => setTerm(word)}>
              {word}
            </button>
          ))}
      </div>
      {term && <Lookup key={term} initial={term} context={context} />}
      <RemoteAnswer task="explain" text={context.text}>
        <Sparkles size={15} /> 请 AI 翻译并拆解这句
      </RemoteAnswer>
      <button class="subtle" onClick={() => setShow(!show)}>
        <Bookmark size={15} />
        整句记成知识点
      </button>
      {show && (
        <div class="stack-tight">
          <select aria-label="知识类型" value={kind} onChange={(event) => setKind(event.currentTarget.value)}>
            {kinds.map((item) => (
              <option>{item}</option>
            ))}
          </select>
          <textarea
            aria-label="你的理解"
            placeholder="它是什么意思，什么时候用？"
            value={answer}
            onInput={(event) => setAnswer(event.currentTarget.value)}
          />
          <button class="primary" onClick={() => save(context.text.slice(0, 125), answer, kind)}>
            加入复习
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
        <Brand />
        <button class="icon" onClick={() => go('home')} title="打开学习中心" aria-label="打开学习中心">
          <ExternalLink size={17} />
        </button>
      </div>
      <div class="segments wide">
        {[
          ['word', '查词'],
          ['sentence', '查句'],
          ['coach', '提问'],
        ].map(([value, label]) => (
          <button
            aria-pressed={value === mode}
            class={value === mode ? 'selected' : ''}
            onClick={() => setMode(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === 'word' ? (
        <Lookup key={focusKey} context={context} initial={focus?.entry?.word} preset={focus?.entry} />
      ) : mode === 'sentence' ? (
        <>
          <textarea
            aria-label="要精读的句子"
            placeholder="在网页上划选一句话，或粘贴到这里"
            value={input}
            onInput={(event) => setInput(event.currentTarget.value)}
          />
          {input.trim() && <SentencePanel key={focusKey + input} context={{ ...context, text: input }} />}
        </>
      ) : (
        <Coach key={snap.tabId} compact />
      )}
      {!focus && (
        <p class="footnote">
          在开启了织读的网页上点一个词，或划选一句话，再点「深入学习」，内容会出现在这里。
        </p>
      )}
    </div>
  )
}
export function Coach({ compact = false }: { compact?: boolean }) {
  const { snap, run, go, notice, refresh, confirm } = useStore(),
    { data } = snap
  const [draft, setDraft] = useState(''),
    [busy, setBusy] = useState(false),
    [localChats, setLocalChats] = useState<Message[]>([]),
    [pending, setPending] = useState<Message[]>([])
  const log = useRef<HTMLDivElement>(null)
  const [consent, setConsent] = useState<{ identity: string; kind: 'text' | 'article' }>()
  const memory = data.profile.coachMemory
  const saved = memory ? data.chats : localChats
  const messages = [...saved, ...pending]
  const { source, article, identity } = coachSource(snap)
  const useText = consent?.identity === identity && consent.kind === 'text'
  const useArticle = consent?.identity === identity && consent.kind === 'article'
  useEffect(() => {
    setConsent(undefined)
  }, [identity])
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight })
  }, [saved.length, pending])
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
      const asked: Message = { role: 'user', text: question, at: Date.now() }
      setPending([asked, { role: 'assistant', text: '正在想…', at: Date.now() }])
      setDraft('')
      const result = await stream('coach', { text, question }, (text) =>
        setPending([asked, { role: 'assistant', text, at: Date.now() }]),
      )
      if (!memory) setLocalChats([...saved, asked, { role: 'assistant', text: result.text, at: Date.now() }])
      await refresh()
    } catch (error) {
      setDraft((current) => current || question)
      notice(speakableError(error))
    } finally {
      setPending([])
      setBusy(false)
    }
  }
  async function clear() {
    if (
      await confirm({
        title: '清空对话？',
        body: '和老师的全部对话会被删除，不能恢复。',
        action: '清空',
        danger: true,
      })
    ) {
      setLocalChats([])
      void run(request('clearChats'))
    }
  }
  const enabled = snap.config.providers.some(
    (provider) => provider.enabled && provider.tasks.includes('coach'),
  )
  return (
    <>
      {!compact && (
        <PageTitle
          title="英语老师"
          action={
            messages.length > 0 && (
              <button class="link" onClick={clear}>
                清空对话
              </button>
            )
          }
        >
          {memory ? '记得你最近的对话和容易错的词。' : '不保存对话，关掉页面就没了。'}
        </PageTitle>
      )}
      <div class={'stack coach' + (compact ? '' : ' narrow')}>
        {!enabled && (
          <div class="hint">
            <p>老师的回答来自你自己的模型服务，目前还没有连接。连上之后可以提问、批改复述、用英语聊天。</p>
            <button class="link" onClick={() => go('settings/models')}>
              去连接 <ArrowRight size={14} />
            </button>
          </div>
        )}
        {messages.length ? (
          <div class="chat-log" ref={log} aria-live="polite">
            {messages.slice(-24).map((item) => (
              <div class={'message ' + item.role}>
                <small>{item.role === 'user' ? '我' : '老师'}</small>
                <p>{item.text}</p>
              </div>
            ))}
          </div>
        ) : (
          <div class="prompts">
            {[
              '请用简单英语和我讨论这个主题，每次只问一个问题。',
              '请检查我下面的英文复述，指出两处最值得改进的地方：',
              '结合我的薄弱点设计一段新语境，不要直接给出答案。',
              '请解释原句里的语气、固定搭配和文化背景。',
            ].map((prompt) => (
              <button onClick={() => setDraft(prompt)}>
                {prompt}
                <ArrowRight size={15} />
              </button>
            ))}
          </div>
        )}
        <form class="stack-tight" onSubmit={send}>
          <textarea
            aria-label="问老师"
            rows={compact ? 4 : 5}
            placeholder="提问，或写一段英文请老师看"
            maxLength={5000}
            value={draft}
            onInput={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.isComposing) {
                event.preventDefault()
                event.currentTarget.form?.requestSubmit()
              }
            }}
          />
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
              <span>这次附上选中的内容：{source.slice(0, 90)}</span>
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
              <span>这次附上《{snap.lesson.title}》的正文（最多 6000 字）</span>
            </label>
          )}
          <div class="spread">
            <small>
              会发送：你的问题、学习偏好{memory && '、易错的词和最近 8 条对话'}
              {useArticle ? '、文章正文' : useText ? '、选中的内容' : ''}
            </small>
            <button class="primary" disabled={busy || !draft.trim() || !enabled}>
              <Send size={15} />
              {busy ? '回答中…' : '发送'}
            </button>
          </div>
        </form>
        {compact && messages.length > 0 && (
          <button class="link" onClick={clear}>
            清空对话
          </button>
        )}
      </div>
    </>
  )
}
const drafts = new Map<string, Lesson>()
const draftKey = (id: string) => 'lesson:' + id
function draftOf(id: string) {
  // Pasted text lives in this tab only, but survives a reload.
  if (!drafts.has(id))
    try {
      const saved = sessionStorage.getItem(draftKey(id))
      if (saved) drafts.set(id, JSON.parse(saved))
    } catch {}
  return drafts.get(id)
}
function keepDraft(lesson: Lesson, privacy: boolean) {
  drafts.set(lesson.id, lesson)
  if (!privacy)
    try {
      sessionStorage.setItem(draftKey(lesson.id), JSON.stringify(lesson))
    } catch {}
}
export function Reader({ detail = '' }: { detail?: string }) {
  const { snap, run, notice, go, confirm } = useStore()
  const { articles } = snap.data
  const [title, setTitle] = useState(''),
    [passage, setPassage] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  const shelf = ['shelf', 'paste'].includes(detail)
  const lesson =
    detail === 'sample'
      ? articles[demo.id] || demo
      : detail
        ? articles[detail] || draftOf(detail) || (snap.lesson?.id === detail ? snap.lesson : undefined)
        : snap.lesson
  if (lesson && !shelf) return <Reading key={lesson.id} lesson={lesson} leave={() => go('reader/shelf')} />
  const saved = Object.values(articles).sort((first, second) => second.savedAt - first.savedAt)
  async function open(file: File) {
    try {
      const loaded = await lessonFile(file)
      setTitle(loaded.title)
      setPassage(loaded.text)
      if (loaded.cut) notice('这本书很长，先导入前 40 万字')
    } catch (error) {
      notice(speakableError(error))
    }
  }
  function create(event: SubmitEvent) {
    event.preventDefault()
    const text = passage.trim()
    if (!text) return
    const all = paragraphsOf(text)
    const paragraphs = all.filter((line) => !sensitive(line))
    if (!paragraphs.length) {
      notice('这段内容像是包含账号、密码或证件号，没有打开')
      return
    }
    if (paragraphs.some((line) => line.length > 6000)) {
      notice('有一段超过 6000 字，请先分段')
      return
    }
    const next: Lesson = {
      id: 'a:' + hash(text),
      title: title.trim() || paragraphs[0].slice(0, 40),
      site: '自己添加',
      paragraphs,
      notes: {},
      position: 0,
      savedAt: 0,
    }
    keepDraft(next, snap.info.privacy)
    if (all.length > paragraphs.length)
      notice(`有 ${all.length - paragraphs.length} 段疑似含个人信息，已略过`)
    setTitle('')
    setPassage('')
    go('reader/' + next.id)
  }
  const row = (article: Lesson, route: string, note: string) => (
    <button class="list-row grow" onClick={() => go(route)}>
      <div>
        <strong>{article.title}</strong>
        <small>{note}</small>
      </div>
      <span>
        {article.position > 0 && (
          <b class="num">{percent((article.position + 1) / article.paragraphs.length)}</b>
        )}
        <ChevronRight size={16} />
      </span>
    </button>
  )
  return (
    <>
      <PageTitle
        title="阅读书架"
        action={
          <button class="primary" onClick={() => go('reader/paste')}>
            <Plus size={16} />
            添加文章
          </button>
        }
      >
        在网页上点「精读」，正文会在这里打开。收藏过的文章会一直留着。
      </PageTitle>
      {saved.length > 0 && (
        <div>
          {saved.map((article) => (
            <div class="spread">
              {row(
                article,
                'reader/' + article.id,
                `${article.site} · 约 ${fmt(counts(article.paragraphs.join(' ')).words)} 词${
                  Object.values(article.notes).filter(Boolean).length
                    ? ` · ${Object.values(article.notes).filter(Boolean).length} 条笔记`
                    : ''
                }`,
              )}
              <button
                title="删除"
                aria-label={`删除《${article.title}》`}
                class="icon"
                onClick={async () => {
                  if (
                    await confirm({
                      title: '删除这篇文章？',
                      body: `《${article.title}》的全文和段落笔记会一起删除。收藏的表达不受影响。`,
                      action: '删除',
                      danger: true,
                    })
                  )
                    void run(request('article', { remove: true, id: article.id }), '已删除')
                }}
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      )}
      <Section title={saved.length ? '也可以读这些' : '从这里开始'}>
        <div>
          {snap.lesson && !articles[snap.lesson.id] && row(snap.lesson, 'reader', '刚才的网页，还没收藏')}
          {!articles[demo.id] && row(demo, 'reader/sample', '织读原创，中英混排的示例短文')}
        </div>
      </Section>
      {detail === 'paste' && (
        <Dialog title="添加文章" onClose={() => go('reader/shelf')}>
          <form class="stack" onSubmit={create}>
            <label>
              正文
              <textarea
                name="passage"
                rows={11}
                maxLength={400000}
                required
                placeholder="粘贴英文、中文或混排的文章"
                value={passage}
                onInput={(event) => setPassage(event.currentTarget.value)}
              />
            </label>
            <label>
              标题
              <input
                name="title"
                maxLength={160}
                placeholder="不填就用第一句"
                value={title}
                onInput={(event) => setTitle(event.currentTarget.value)}
              />
            </label>
            <input
              hidden
              ref={picker}
              type="file"
              accept=".pdf,.epub,.html,.htm,.txt,.md,.markdown,.srt,.vtt"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0]
                if (file) void open(file)
                event.currentTarget.value = ''
              }}
            />
            <div class="row">
              <button class="primary" disabled={!passage.trim()}>
                开始阅读
              </button>
              <button type="button" class="outline" onClick={() => picker.current?.click()}>
                <Upload size={15} />
                选择文件
              </button>
              <small>支持 PDF、EPUB 电子书、网页文件、TXT、Markdown 和字幕</small>
            </div>
          </form>
        </Dialog>
      )}
      {detail && !shelf && (
        <Empty
          title="这篇文章不在了"
          info="它可能已被删除，或者是没收藏就关掉的临时文章。"
          action={
            <button class="outline" onClick={() => go('reader/shelf')}>
              看书架
            </button>
          }
        />
      )}
    </>
  )
}
function Reading({ lesson, leave }: { lesson: Lesson; leave: () => void }) {
  const { snap, run, notice, confirm } = useStore()
  const profile = snap.data.profile,
    saved = snap.data.articles[lesson.id]
  const [lines, setLines] = useState<Record<number, Line>>({}),
    [position, setPosition] = useState(Math.min(lesson.position, lesson.paragraphs.length - 1)),
    [dual, setDual] = useState(false),
    [notes, setNotes] = useState<Record<string, string>>(saved?.notes || lesson.notes),
    [playing, setPlaying] = useState(false),
    [speaking, setSpeaking] = useState(-1),
    [look, setLook] = useState<ReaderLook>(profile.reader),
    [panel, setPanel] = useState(false),
    [tab, setTab] = useState<'notes' | 'words'>('notes'),
    [original, setOriginal] = useState(false),
    [clip, setClip] = useState<Context>(),
    [word, setWord] = useState(''),
    [compose, setCompose] = useState(false),
    [output, setOutput] = useState(''),
    [status, setStatus] = useState('')
  const mounted = useRef(true),
    seen = useRef(new Set<number>()),
    requested = useRef(new Set<number>()),
    toolbar = useRef<HTMLDivElement>(null),
    article = useRef<HTMLDivElement>(null),
    paragraphs = useRef<HTMLElement[]>([]),
    anchor = useRef<{ element: HTMLElement; top: number }>(),
    // Pages scroll by whole pixels. The remainder is carried over, or the text creeps with every change.
    remainder = useRef<{ element: HTMLElement; error: number }>(),
    queued = useRef(new Map<number, Line>()),
    scrollTimer = useRef(0),
    lastScroll = useRef(0),
    follow = useRef(false),
    positionRef = useRef(position),
    notesRef = useRef(notes)
  const privacy = useRef(snap.info.privacy)
  privacy.current = snap.info.privacy
  useEffect(() => {
    if (snap.info.privacy) {
      follow.current = false
      setPlaying(false)
      setSpeaking(-1)
    }
  }, [snap.info.privacy])
  const textAt = (index: number) =>
    original ? lesson.paragraphs[index] : lines[index]?.text || lesson.paragraphs[index]
  const progress = (index: number, extra: Record<string, unknown> = {}) => {
    const draft = draftOf(lesson.id)
    if (draft) keepDraft({ ...draft, position: index, notes: notesRef.current }, privacy.current)
    return request('progress', {
      tabId: lesson.sourceTab,
      id: lesson.id,
      position: index,
      notes: notesRef.current,
      ...extra,
    })
  }
  function setCurrent(index: number) {
    clearTimeout(scrollTimer.current)
    positionRef.current = index
    setPosition(index)
  }
  function readingTop() {
    return (toolbar.current?.getBoundingClientRect().bottom || 0) + 12
  }
  function goto(index: number, fromSpeech = false) {
    if (!fromSpeech) follow.current = false
    setCurrent(index)
    const element = paragraphs.current[index]
    if (!element) return
    const rect = element.getBoundingClientRect()
    const top = readingTop()
    if (rect.top >= top && rect.bottom <= innerHeight - 12) return
    const room = innerHeight - top - 12
    const offset = rect.height > room * 0.75 ? top : top + (room - rect.height) / 2
    window.scrollBy({ top: rect.top - offset, behavior: 'instant' })
    lastScroll.current = scrollY
  }
  function firstAt(height: number) {
    let start = 0,
      end = paragraphs.current.length
    while (start < end) {
      const middle = Math.floor((start + end) / 2)
      if (paragraphs.current[middle].getBoundingClientRect().bottom <= height) start = middle + 1
      else end = middle
    }
    return start
  }
  function rememberAnchor() {
    if (scrollY > 0 && !anchor.current) {
      const current = paragraphs.current[positionRef.current]?.getBoundingClientRect()
      const element =
        current && current.bottom > readingTop() && current.top < innerHeight
          ? paragraphs.current[positionRef.current]
          : paragraphs.current[firstAt(innerHeight * 0.3)]
      if (element) {
        const top = element.getBoundingClientRect().top
        const error = remainder.current?.element === element ? remainder.current.error : 0
        if (top < innerHeight) anchor.current = { element, top: top - error }
      }
    }
  }
  function applyQueued() {
    if (!mounted.current || !queued.current.size) return
    const selection = getSelection()
    if (selection && !selection.isCollapsed && article.current?.contains(selection.anchorNode)) return
    rememberAnchor()
    const batch = Object.fromEntries(queued.current)
    queued.current.clear()
    setLines((previous) => ({ ...previous, ...batch }))
  }
  useLayoutEffect(() => {
    const saved = anchor.current
    anchor.current = undefined
    if (!saved?.element.isConnected) return
    const delta = saved.element.getBoundingClientRect().top - saved.top
    if (Math.abs(delta) >= 1) {
      window.scrollBy({ top: delta, behavior: 'instant' })
    }
    remainder.current = {
      element: saved.element,
      error: saved.element.getBoundingClientRect().top - saved.top,
    }
    lastScroll.current = scrollY
  }, [lines, original, dual, look])
  useLayoutEffect(() => {
    paragraphs.current = Array.from(article.current?.querySelectorAll<HTMLElement>('[data-paragraph]') || [])
    lastScroll.current = scrollY
    if (position > 0) goto(position)
    mounted.current = true
    let lastInteraction = Date.now(),
      seconds = 0
    const activity = () => {
      lastInteraction = Date.now()
    }
    const controller = new AbortController()
    for (const name of ['scroll', 'keydown', 'pointerdown', 'pointermove'])
      window.addEventListener(name, activity, { signal: controller.signal, passive: true })
    document.addEventListener('selectionchange', applyQueued, { signal: controller.signal })
    window.addEventListener(
      'scroll',
      () => {
        if (scrollY === lastScroll.current) return
        lastScroll.current = scrollY
        remainder.current = undefined
        follow.current = false
        clearTimeout(scrollTimer.current)
        scrollTimer.current = window.setTimeout(() => {
          if (
            document.activeElement?.closest('.reader-aside, .popover') ||
            document.querySelector('[role=dialog]')
          )
            return
          const index = scrollY === 0 ? 0 : firstAt(Math.max(readingTop(), innerHeight * 0.3))
          if (paragraphs.current[index]) setCurrent(index)
        }, 180)
      },
      { signal: controller.signal, passive: true },
    )
    const readTimer = window.setInterval(() => {
      if (privacy.current) {
        seconds = 0
        return
      }
      if (document.hidden || Date.now() - lastInteraction > 75000) return
      const visible = paragraphs.current
        .slice(firstAt(readingTop()), firstAt(innerHeight) + 1)
        .filter((node) => node.getBoundingClientRect().top < innerHeight)
      if (!visible.length) return
      seconds += 3
      const text = visible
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
      clearTimeout(scrollTimer.current)
      clearInterval(readTimer)
      speaker.stop()
      if (!privacy.current) void progress(positionRef.current).catch(() => {})
    }
  }, [lesson.id])
  useLayoutEffect(() => {
    const page = document.documentElement
    page.dataset.immersive = ''
    return () => {
      delete page.dataset.immersive
      delete page.dataset.tone
    }
  }, [])
  useLayoutEffect(() => {
    if (look.tone === 'auto') delete document.documentElement.dataset.tone
    else document.documentElement.dataset.tone = look.tone
  }, [look.tone])
  const lookTimer = useRef(0)
  function restyle(patch: Partial<ReaderLook>) {
    rememberAnchor()
    const next = { ...look, ...patch }
    setLook(next)
    clearTimeout(lookTimer.current)
    lookTimer.current = window.setTimeout(
      () =>
        void request('profile', { patch: { reader: next } }).catch((error) => notice(speakableError(error))),
      400,
    )
  }
  const flip = (which: 'dual' | 'original') => {
    rememberAnchor()
    if (which === 'dual') setDual(!dual)
    else {
      stopReading()
      setOriginal(!original)
    }
  }
  const keys = useRef<(event: KeyboardEvent) => void>()
  keys.current = (event) => {
    if (event.key === 'Escape' && panel) return setPanel(false)
    if (
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      typingIn(event.target) ||
      document.querySelector('.dialog')
    )
      return
    const act = {
      ArrowLeft: () => position > 0 && goto(position - 1),
      ArrowRight: () => position < lesson.paragraphs.length - 1 && goto(position + 1),
      p: play,
      o: () => flip('original'),
      d: () => !original && flip('dual'),
      n: () => {
        setTab('notes')
        requestAnimationFrame(() =>
          document.querySelector<HTMLElement>('.reader-aside textarea')?.focus({ preventScroll: true }),
        )
      },
    }[event.key.length === 1 ? event.key.toLowerCase() : event.key]
    if (!act) return
    event.preventDefault()
    act()
  }
  useEffect(() => {
    const press = (event: KeyboardEvent) => keys.current!(event)
    const outside = (event: PointerEvent) => {
      if (!(event.target as Element).closest('.reader-tools')) setPanel(false)
    }
    window.addEventListener('keydown', press)
    window.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('keydown', press)
      window.removeEventListener('pointerdown', outside)
    }
  }, [])
  useEffect(() => {
    if (original) return
    const start = Math.max(0, position - 1)
    const ids = lesson.paragraphs
      .slice(start, start + 8)
      .map((_, offset) => offset + start)
      .filter((index) => !requested.current.has(index))
    if (!ids.length) return
    ids.forEach((index) => requested.current.add(index))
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
        ids.forEach((index, offset) => queued.current.set(index, items[offset]))
        applyQueued()
        setStatus(items.find((item) => item.notice)?.notice || '')
      })
      .catch((error) => {
        ids.forEach((index) => requested.current.delete(index))
        if (mounted.current) setStatus(speakableError(error))
      })
  }, [position, original])
  useEffect(() => {
    if (snap.info.privacy) return
    const timer = setTimeout(() => void progress(position).catch(() => {}), 450)
    return () => clearTimeout(timer)
  }, [position, notes, snap.info.privacy])
  function stopReading() {
    follow.current = false
    speaker.stop()
    setPlaying(false)
    setSpeaking(-1)
  }
  function inspect(index: number, term = '') {
    const text = textAt(index),
      context = {
        text,
        original: text === lesson.paragraphs[index] ? undefined : lesson.paragraphs[index],
        site: lesson.site,
      }
    setClip(context)
    setWord(term)
    stopReading()
    setCurrent(index)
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
        <span
          role="button"
          tabIndex={0}
          class="word-mark"
          title={mark.why}
          onClick={(event) => {
            event.stopPropagation()
            inspect(index, target)
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return
            event.preventDefault()
            inspect(index, target)
          }}
          style={{ '--strength': 0.45 + mark.power * 0.55 }}
        >
          {target}
        </span>,
      )
      cursor = mark.end
    }
    parts.push(text.slice(cursor))
    return parts
  }
  const copies = useMemo(
    () => lesson.paragraphs.map((_, index) => content(index)),
    [lesson.paragraphs, lines, original],
  )
  function play() {
    if (playing) return stopReading()
    follow.current = true
    let previous = -1
    setPlaying(true)
    void speaker.play(
      lesson.paragraphs.slice(position).map((_, offset) => textAt(position + offset)),
      profile.voice,
      profile.level,
      (index) => {
        if (previous === index) return
        previous = index
        setSpeaking(position + index)
        if (follow.current) goto(position + index, true)
      },
      (error) => {
        follow.current = false
        setPlaying(false)
        setSpeaking(-1)
        if (error) notice(error)
      },
      true,
    )
  }
  const found = useMemo(() => {
    const all = new Map<string, { term: string; index: number }>()
    for (const [index, line] of Object.entries(lines))
      for (const mark of line.marks)
        if (!all.has(mark.id))
          all.set(mark.id, { term: line.text.slice(mark.start, mark.end), index: Number(index) })
    return [...all]
  }, [lines])
  const size = useMemo(() => counts(lesson.paragraphs.join(' ')), [lesson.id])
  const last = position >= lesson.paragraphs.length - 1
  async function save() {
    if (
      !saved &&
      !(await confirm({
        title: '收藏这篇文章？',
        body: '全文、来源网站和段落笔记会保存在本机，之后没有网也能读。',
        action: '收藏',
      }))
    )
      return
    await run(request('article', { lesson: { ...lesson, position, notes } }), '已收藏')
  }
  return (
    <>
      <div
        class="spread reader-tools"
        ref={toolbar}
        style={{ '--read': percent((position + 1) / lesson.paragraphs.length) }}
      >
        <div class="row gap-s reader-position">
          <button class="link" onClick={leave}>
            <ArrowLeft size={16} />
            书架
          </button>
          <small>
            {position + 1} / {lesson.paragraphs.length} 段
          </small>
        </div>
        <div class="row gap-s">
          <button
            class="icon"
            aria-label="缩小字号"
            disabled={look.size <= 16}
            onClick={() => restyle({ size: Math.max(16, look.size - 2) })}
          >
            A−
          </button>
          <button
            class="icon"
            aria-label="放大字号"
            disabled={look.size >= 30}
            onClick={() => restyle({ size: Math.min(30, look.size + 2) })}
          >
            A+
          </button>
          <button class="outline" aria-expanded={panel} onClick={() => setPanel(!panel)}>
            版式
          </button>
          <button
            class={'outline' + (dual ? ' selected' : '')}
            aria-pressed={dual}
            disabled={original}
            onClick={() => flip('dual')}
          >
            <Languages size={15} />
            对照
          </button>
          <button
            class={'outline' + (original ? ' selected' : '')}
            aria-pressed={original}
            onClick={() => flip('original')}
          >
            {original ? '显示改写' : '只看原文'}
          </button>
          <button class="outline" onClick={play}>
            {playing ? <Pause size={15} /> : <Volume2 size={15} />}
            {playing ? '停止' : '伴读'}
          </button>
          <button class="primary" onClick={save}>
            {saved ? <BookmarkCheck size={15} /> : <Bookmark size={15} />}
            {saved ? '已收藏' : '收藏全文'}
          </button>
        </div>
        {panel && (
          <div class="popover">
            <div class="segments" role="group" aria-label="背景">
              {(
                [
                  ['auto', '默认'],
                  ['paper', '纸张'],
                  ['night', '夜间'],
                ] as const
              ).map(([tone, label]) => (
                <button
                  aria-pressed={look.tone === tone}
                  class={look.tone === tone ? 'selected' : ''}
                  onClick={() => restyle({ tone })}
                >
                  {label}
                </button>
              ))}
            </div>
            <div class="segments" role="group" aria-label="字体">
              {(
                [
                  ['serif', '衬线'],
                  ['sans', '无衬线'],
                ] as const
              ).map(([face, label]) => (
                <button
                  aria-pressed={look.face === face}
                  class={look.face === face ? 'selected' : ''}
                  onClick={() => restyle({ face })}
                >
                  {label}
                </button>
              ))}
            </div>
            {(
              [
                ['size', '字号', 16, 30, 1],
                ['leading', '行距', 1.5, 2.4, 0.1],
                ['width', '栏宽', 520, 900, 20],
              ] as const
            ).map(([key, label, min, max, step]) => (
              <label>
                <span class="spread">
                  {label}
                  <small class="num">{look[key]}</small>
                </span>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={look[key]}
                  onInput={(event) => restyle({ [key]: Number(event.currentTarget.value) })}
                />
              </label>
            ))}
            <button
              class="link"
              onClick={() => saveFile(lessonMarkdown({ ...lesson, notes }), lesson.title, 'md')}
            >
              <Download size={14} />
              导出为 Markdown
            </button>
          </div>
        )}
      </div>
      <div class="reader-grid">
        <div
          class={`paper mark-${profile.markStyle} face-${look.face}`}
          ref={article}
          style={{ '--measure': look.width + 'px', '--leading': look.leading }}
        >
          <small>
            {lesson.site} · 约 {fmt(size.words)} 词，{Math.max(1, Math.round(size.words / 180))} 分钟
          </small>
          <h1>{lesson.title}</h1>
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
                <span class="num" aria-hidden="true">
                  {index + 1}
                </span>
                <p
                  class={'reading-copy ' + (changed ? 'changed' : '')}
                  style={{ fontSize: look.size }}
                  onClick={() => {
                    const selected = getSelection()?.toString().trim()
                    if (selected) {
                      stopReading()
                      setCurrent(index)
                      setClip({ text: selected, original: changed ? source : undefined })
                      setWord(selected.split(/\s+/).length <= 3 && phrase.test(selected) ? selected : '')
                    } else inspect(index)
                  }}
                >
                  {copies[index]}
                </p>
                {changed && (
                  <div class={'original-copy ' + (dual ? 'always' : '')}>
                    <small>{line?.reason}</small>
                    {source}
                  </div>
                )}
                {notes[index] && <p class="margin-note pre">{notes[index]}</p>}
              </div>
            )
          })}
          <div class="reader-end stack-tight">
            <div class="row">
              <button class="primary" onClick={() => setCompose(true)}>
                <PenLine size={16} /> 用英语复述
              </button>
              {lesson.sourceTab && (
                <button
                  class="outline"
                  onClick={async () => {
                    try {
                      await progress(position, { jump: true })
                      await chrome.tabs.update(lesson.sourceTab!, { active: true })
                    } catch {
                      notice('原来的标签页已经关了')
                    }
                  }}
                >
                  回到原网页 <ExternalLink size={15} />
                </button>
              )}
            </div>
            <div class="row gap-s">
              <small>这篇读起来：</small>
              {[
                ['easy', '太容易'],
                ['difficult', '有点难'],
              ].map(([reason, label]) => (
                <button
                  class="choice"
                  onClick={() => run(request('feedback', { reason }), '记下了，后面的内容会跟着调整')}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <aside class="reader-aside stack">
          <div class="spread">
            <button
              class="icon"
              aria-label="上一段"
              disabled={position <= 0}
              onClick={() => goto(position - 1)}
            >
              <ChevronLeft size={18} />
            </button>
            <b>第 {position + 1} 段</b>
            <button class="icon" aria-label="下一段" disabled={last} onClick={() => goto(position + 1)}>
              <ChevronRight size={18} />
            </button>
          </div>
          <div class="segments">
            {(
              [
                ['notes', '笔记'],
                ['words', `生词 ${found.length || ''}`],
              ] as const
            ).map(([key, label]) => (
              <button
                aria-pressed={tab === key}
                class={tab === key ? 'selected' : ''}
                onClick={() => setTab(key)}
              >
                {label}
              </button>
            ))}
          </div>
          {status && (
            <p class="warn" role="status">
              {status}
            </p>
          )}
          {tab === 'notes' ? (
            <>
              <textarea
                aria-label="段落笔记"
                rows={5}
                value={notes[position] || ''}
                placeholder="这一段里想记住什么？"
                maxLength={3000}
                disabled={snap.info.privacy}
                onFocus={() => {
                  follow.current = false
                }}
                onInput={(event) => {
                  const next = { ...notes, [position]: event.currentTarget.value }
                  notesRef.current = next
                  setNotes(next)
                }}
              />
              <small>
                {snap.info.privacy
                  ? '隐私模式下不记笔记'
                  : saved
                    ? '自动保存'
                    : '收藏全文后，笔记才会一直保留'}
              </small>
              <div class="row gap-s">
                <button class="subtle" onClick={() => inspect(position)}>
                  精读这段
                </button>
                {!playing && <Play text={textAt(position)} />}
              </div>
            </>
          ) : found.length ? (
            <div class="word-list">
              {found.map(([id, item]) => (
                <button onClick={() => inspect(item.index, item.term)}>
                  <span>{item.term}</span>
                  {snap.data.cards[id]?.saved ? (
                    <Check size={15} aria-label="已收藏" />
                  ) : (
                    <small class="num">{item.index + 1}</small>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <p class="muted">往下读，值得学的表达会列在这里。</p>
          )}
        </aside>
      </div>
      {clip && (
        <Dialog title={word ? '查词' : '句子精读'} onClose={() => setClip(undefined)}>
          {word ? <Lookup initial={word} context={clip} /> : <SentencePanel context={clip} />}
        </Dialog>
      )}
      {compose && (
        <Dialog title="用英语复述" onClose={() => setCompose(false)}>
          <p class="muted">不看原文，用三五句话说说它讲了什么。</p>
          <textarea
            aria-label="你的复述"
            class="reply-field"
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
            请 AI 批改（会附上原文节选）
          </RemoteAnswer>
        </Dialog>
      )}
    </>
  )
}
