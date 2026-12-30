import { createContext, type ComponentChildren } from 'preact'
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { ArrowRight, Check, Volume2, X } from 'lucide-preact'
import { request, requestOrigins, speakableError, stream, type Snapshot } from './bridge.ts'
import { webDictionaries } from './dictionaries.ts'
import { tongueName } from './tongue.ts'
import { engineState, openPack } from './translator.ts'
import { exams, levels, type Entry, type Context, type Profile, type Theme, type Voice } from './model.ts'
import { Speaker } from './speech.ts'

export type Actions = {
  snap: Snapshot
  refresh: () => Promise<void>
  notice: (message: string) => void
  go: (route: string) => void
  run: <Result = any>(action: Promise<Result>, message?: string) => Promise<Result | undefined>
  profile: (patch: Partial<Profile>) => Promise<void>
  confirm: (question: Question) => Promise<boolean>
  openLookup: (word?: string) => void
}
export type Question = { title: string; body: string; action: string; danger?: boolean; typed?: string }
export const Store = createContext<Actions>(null!)
export const useStore = () => useContext(Store)
export const speaker = new Speaker()
const night = window.matchMedia('(prefers-color-scheme: dark)')
export function applyTheme(theme = (localStorage.getItem('theme') as Theme) || 'auto') {
  // Kept outside the learning data so the first frame is already in the right colours.
  localStorage.setItem('theme', theme)
  document.documentElement.dataset.theme = theme === 'auto' ? (night.matches ? 'dark' : 'light') : theme
}
night.addEventListener('change', () => applyTheme())
export function typingIn(target: EventTarget | null) {
  return target instanceof HTMLElement && !!target.closest('input,textarea,select,[contenteditable]')
}
export const percent = (value: number) => `${Math.round(value * 100)}%`
export const fmt = (value: number) => value.toLocaleString('zh-CN')
export function when(stamp: number) {
  if (stamp <= Date.now()) return '可复习'
  const minutes = Math.ceil((stamp - Date.now()) / 60000)
  return minutes < 60
    ? `${minutes} 分钟后`
    : minutes < 1440
      ? `${Math.ceil(minutes / 60)} 小时后`
      : `${Math.ceil(minutes / 1440)} 天后`
}
export function Brand() {
  return (
    <div class="brand">
      <img src="icon128.png" width="30" height="30" alt="" />
      <b>织读</b>
    </div>
  )
}
export function PageTitle({
  title,
  children,
  action,
}: {
  title: string
  children?: ComponentChildren
  action?: ComponentChildren
}) {
  return (
    <div class="page-title spread">
      <div>
        {title && <h1>{title}</h1>}
        {children && <p>{children}</p>}
      </div>
      {action}
    </div>
  )
}
export function Toggle({
  label,
  sub,
  value,
  onChange,
  disabled = false,
}: {
  label: string
  sub?: string
  value: boolean
  onChange: (next: boolean) => void
  disabled?: boolean
}) {
  return (
    <label class="toggle-row">
      <span>
        <strong>{label}</strong>
        {sub && <small>{sub}</small>}
      </span>
      <input
        aria-label={label}
        type="checkbox"
        role="switch"
        checked={value}
        disabled={disabled}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
    </label>
  )
}
export function Empty({ title, info, action }: { title: string; info: string; action?: ComponentChildren }) {
  return (
    <div class="empty">
      <h3>{title}</h3>
      <p>{info}</p>
      {action}
    </div>
  )
}
export function Section({
  title,
  description,
  children,
  action,
}: {
  title: string
  description?: string
  children: ComponentChildren
  action?: ComponentChildren
}) {
  return (
    <section class="card">
      <div class="spread card-title">
        <div>
          <h2>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {action}
      </div>
      <div class="card-body">{children}</div>
    </section>
  )
}
export function Dialog({
  title,
  onClose,
  children,
  small = false,
  bare = false,
}: {
  title: string
  onClose: () => void
  children: ComponentChildren
  small?: boolean
  bare?: boolean
}) {
  const box = useRef<HTMLDivElement>(null),
    close = useRef(onClose)
  close.current = onClose
  useLayoutEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const reachable = () =>
      Array.from(
        box.current!.querySelectorAll<HTMLElement>(
          'button:not(:disabled),input:not(:disabled),select,textarea,a[href],summary,audio',
        ),
      ).filter((element) => element.getClientRects().length)
    ;(box.current!.querySelector<HTMLElement>('[data-autofocus],input,textarea') || box.current!).focus()
    function key(event: KeyboardEvent) {
      // Only the dialog on top answers the keyboard.
      if (Array.from(document.querySelectorAll('.dialog')).at(-1) !== box.current) return
      if (event.key === 'Escape') {
        event.preventDefault()
        close.current()
      }
      if (event.key !== 'Tab') return
      const items = reachable(),
        first = items[0],
        last = items.at(-1)
      if (!first || !last) return
      const inside = box.current!.contains(document.activeElement)
      if (
        event.shiftKey &&
        (document.activeElement === first || document.activeElement === box.current || !inside)
      ) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (document.activeElement === last || !inside)) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('keydown', key)
      previous?.focus?.()
    }
  }, [])
  return (
    <div
      class={bare ? 'scrim palette' : 'scrim'}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        class={'dialog' + (small ? ' small' : '')}
      >
        {!bare && (
          <div class="spread">
            <h2>{title}</h2>
            <button class="icon" onClick={onClose} aria-label="关闭">
              <X size={18} />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  )
}
export function Confirm({ question, answer }: { question: Question; answer: (yes: boolean) => void }) {
  const [typed, setTyped] = useState('')
  return (
    <Dialog small title={question.title} onClose={() => answer(false)}>
      <p>{question.body}</p>
      {question.typed && (
        <label>
          输入「{question.typed}」以确认
          <input value={typed} onInput={(event) => setTyped(event.currentTarget.value)} />
        </label>
      )}
      <div class="row">
        <button
          data-autofocus
          class={question.danger ? 'danger' : 'primary'}
          disabled={!!question.typed && typed.trim() !== question.typed}
          onClick={() => answer(true)}
        >
          {question.action}
        </button>
        <button class="outline" onClick={() => answer(false)}>
          取消
        </button>
      </div>
    </Dialog>
  )
}
export function LevelPicker({ value, onPick }: { value: number; onPick: (level: number) => void }) {
  return (
    <div class="level-picker" style={{ '--reach': `${(value / 6) * 100}%` }}>
      {levels.map((label, index) => (
        <button
          type="button"
          key={label}
          aria-pressed={index === value}
          aria-label={label}
          class={value === index ? 'selected' : index < value ? 'passed' : ''}
          onClick={() => onPick(index)}
        >
          <i />
          <b>{label.slice(0, 2)}</b>
          <span>{label.slice(5)}</span>
        </button>
      ))}
    </div>
  )
}
export function Meter({ value }: { value: number }) {
  return (
    <div class="meter">
      <div style={{ width: percent(value) }} />
    </div>
  )
}
export function Play({ text, label, voice }: { text: string; label?: string; voice?: Voice }) {
  const { snap, notice } = useStore()
  const settings = voice || snap.data.profile.voice
  return (
    <button
      title="朗读"
      aria-label={label || '朗读'}
      class={label ? 'subtle' : 'icon'}
      onClick={() =>
        void speaker.play(
          [text],
          snap.info.privacy ? { ...settings, remote: false } : settings,
          snap.data.profile.level,
          () => {},
          (error) => {
            if (error) notice(error)
          },
        )
      }
    >
      <Volume2 size={17} />
      {label}
    </button>
  )
}
export function RemoteAnswer({
  task,
  text,
  children,
}: {
  task: 'explain' | 'practice'
  text: string
  children: ComponentChildren
}) {
  const { go } = useStore(),
    [busy, setBusy] = useState(false),
    [answer, setAnswer] = useState(''),
    [error, setError] = useState('')
  useEffect(() => {
    setAnswer('')
    setError('')
  }, [text])
  async function send() {
    setBusy(true)
    setAnswer('')
    setError('')
    try {
      const result = await stream(task, { text }, setAnswer)
      setAnswer(result.text)
    } catch (error) {
      setError(speakableError(error))
    } finally {
      setBusy(false)
    }
  }
  const [main, solution] = answer.split(/\n\s*参考答案\s*[：:]?\s*\n?/)
  return (
    <div class="remote-action">
      <button class="subtle" disabled={busy || !text.trim()} onClick={send}>
        {busy ? '正在回答…' : children}
      </button>
      {!busy && !answer && !error && <small>点击后，会把这段内容和学习偏好发给你配置的服务。</small>}
      {error && (
        <p class="warn">
          {error}{' '}
          <button class="link" onClick={() => go('settings/models')}>
            查看配置
          </button>
        </p>
      )}
      {answer && (
        <div class={busy ? 'answer live' : 'answer'}>
          {main}
          {solution && !busy && (
            <details>
              <summary>参考答案</summary>
              <p>{solution}</p>
            </details>
          )}
        </div>
      )}
    </div>
  )
}
export function WordCard({
  entry,
  context,
  onSaved,
}: {
  entry: Entry
  context: Context
  onSaved?: () => void
}) {
  const { snap, run } = useStore()
  const card = snap.data.cards[entry.id]
  const [edit, setEdit] = useState(false),
    [meaning, setMeaning] = useState(card?.meaning || entry.meaning),
    [note, setNote] = useState(card?.note || '')
  const update = async (action: string, fields: Record<string, unknown> = {}) => {
    const result = await run(request('card', { entry, action, context, ...fields }), '已更新学习记录')
    if (result) {
      setEdit(false)
      onSaved?.()
    }
  }
  const forms: Record<string, string> = {
    p: '过去式',
    d: '过去分词',
    i: '现在分词',
    '3': '第三人称',
    s: '复数',
    r: '比较级',
    t: '最高级',
  }
  const saved = card?.saved
  return (
    <div class="word-card">
      <div class="spread">
        <h3 class="term">{entry.word}</h3>
        <Play text={entry.word} />
      </div>
      <div class="facts">
        {entry.phonetic && <span>/{entry.phonetic}/</span>}
        {entry.kind !== '单词' && <span>{entry.kind}</span>}
        {entry.sense && <span>{entry.sense}</span>}
        {entry.word.toLowerCase() !== entry.lemma && (
          <span>
            原形 <b>{entry.lemma}</b>
          </span>
        )}
        {entry.rank > 0 && <span>词频第 {fmt(entry.rank)}</span>}
        {entry.tags
          .split(' ')
          .filter(Boolean)
          .map((tag) => (
            <span>{exams[tag] || tag.toUpperCase()}</span>
          ))}
      </div>
      {entry.sources?.some((source) => source.text) ? (
        entry.sources.map(({ id, name, text }) => (
          <div class="gloss-source">
            {entry.sources!.length > 1 && <small>{name}</small>}
            <p class={id === 'en' ? 'pre english' : 'pre gloss'}>{text}</p>
          </div>
        ))
      ) : (
        <>
          <p class="pre gloss">
            {card?.meaning || entry.meaning || '本机词典没有收录这个意思，可以在「释义与笔记」里补上。'}
          </p>
          {entry.english && <p class="pre english muted">{entry.english}</p>}
        </>
      )}
      {entry.example && <p class="example">{entry.example}</p>}
      {(entry.roots || entry.collocations) && (
        <div class="muted">
          {entry.collocations && <p>{entry.collocations}</p>}
          {entry.roots && <p>{entry.roots}</p>}
        </div>
      )}
      {entry.forms && (
        <div class="facts">
          {entry.forms.split('/').map((item) => {
            const [kind, word] = item.split(':')
            return forms[kind] ? (
              <span>
                {forms[kind]} <b>{word}</b>
              </span>
            ) : null
          })}
        </div>
      )}
      {context.text && context.text !== entry.word && (
        <div class="quote">
          <div class="spread">
            <small>原句</small>
            <Play text={context.text} />
          </div>
          <p class="english">{context.text}</p>
          {context.original && context.original !== context.text && <p class="muted">{context.original}</p>}
        </div>
      )}
      <div class="row gap-s">
        <button class={saved ? 'outline' : 'primary'} disabled={saved} onClick={() => update('save')}>
          {saved ? (
            <>
              <Check size={15} />
              已加入复习
            </>
          ) : (
            '加入复习'
          )}
        </button>
        <button class="outline" aria-expanded={edit} onClick={() => setEdit(!edit)}>
          释义与笔记
        </button>
      </div>
      {edit && (
        <div class="stack-tight">
          <label>
            我的释义
            <textarea value={meaning} onInput={(event) => setMeaning(event.currentTarget.value)} />
          </label>
          <label>
            笔记
            <textarea value={note} onInput={(event) => setNote(event.currentTarget.value)} />
          </label>
          <button class="primary" onClick={() => update('edit', { meaning, note })}>
            保存
          </button>
        </div>
      )}
      <div class="spread">
        <div class="segments" role="group" aria-label="掌握情况">
          {[
            ['known', '已掌握'],
            ['', '自动判断'],
            ['learn', '重点学'],
          ].map(([pin, label]) => (
            <button
              aria-pressed={(card?.pinned || '') === pin}
              class={(card?.pinned || '') === pin ? 'selected' : ''}
              onClick={() => update('pin', { pin })}
            >
              {label}
            </button>
          ))}
        </div>
        <small>{card?.reviews ? `复习过 ${card.reviews} 次` : entry.origin}</small>
      </div>
      {snap.data.profile.webDicts.length > 0 && (
        <div class="facts">
          <span>网上词典</span>
          {snap.data.profile.webDicts.map((id) => {
            const [name, address] = webDictionaries[id]
            return (
              <a href={address(entry.lemma)} target="_blank" rel="noopener noreferrer">
                {name}
              </a>
            )
          })}
        </div>
      )}
      <RemoteAnswer task="explain" text={`词语：${entry.word}\n语境：${context.text}`}>
        请 AI 结合原句讲解 <ArrowRight size={15} />
      </RemoteAnswer>
    </div>
  )
}
export type Suggestion = { word: string; meaning: string; close: boolean }
export function useSuggestions(query: string) {
  const [list, setList] = useState<Suggestion[]>([])
  useEffect(() => {
    let live = true
    if (!query.trim()) {
      setList([])
      return
    }
    const timer = setTimeout(() => {
      void request<Suggestion[]>('suggest', { query })
        .then((found) => live && setList(found))
        .catch(() => {})
    }, 90)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [query])
  return list
}
export function Lookup({
  initial = '',
  context = { text: '' },
  preset,
}: {
  initial?: string
  context?: Context
  preset?: Entry
}) {
  const { snap, notice } = useStore(),
    [term, setTerm] = useState(initial),
    [entry, setEntry] = useState<Entry | undefined>(preset),
    [busy, setBusy] = useState(false)
  const generation = useRef(0)
  const [typing, setTyping] = useState(false)
  const options = useSuggestions(typing ? term : '')
  async function search(word: string) {
    setTyping(false)
    if (!word.trim() || busy) return
    const ticket = ++generation.current
    setBusy(true)
    try {
      const result = await request<Entry>('lookup', { word: word.trim(), text: context.text })
      if (ticket !== generation.current) return
      setEntry(result)
      const profile = snap.data.profile
      if (snap.privateTab || profile.privateMode) return
      if (profile.voice.lookup)
        void speaker.play(
          [result.word],
          profile.voice,
          profile.level,
          () => {},
          (error) => {
            if (error) notice(error)
          },
        )
      await request('card', { entry: result, context, action: 'lookup' })
    } catch (error) {
      if (ticket === generation.current) notice(speakableError(error))
    } finally {
      if (ticket === generation.current) setBusy(false)
    }
  }
  useEffect(() => {
    if (initial && !preset) void search(initial)
    return () => {
      generation.current++
    }
  }, [initial])
  return (
    <div class="stack">
      <form
        class="searchbar"
        onSubmit={(event) => {
          event.preventDefault()
          void search(term)
        }}
      >
        <input
          aria-label="查单词或短语"
          value={term}
          placeholder="英文或中文，如 call off、免费续杯"
          onInput={(event) => {
            setTerm(event.currentTarget.value)
            setTyping(true)
          }}
          maxLength={125}
        />
        <button class="primary" disabled={busy || !term.trim()}>
          查询
        </button>
      </form>
      {typing && options.length > 0 ? (
        <div class="suggestions">
          {options[0].close && <small>没有完全匹配，你要找的是不是：</small>}
          {options.map((option) => (
            <button
              type="button"
              onClick={() => {
                setTerm(option.word)
                void search(option.word)
              }}
            >
              <b>{option.word}</b>
              <small>{option.meaning}</small>
            </button>
          ))}
        </div>
      ) : entry ? (
        <WordCard key={entry.id} entry={entry} context={context} />
      ) : (
        <p class="muted">58 万词条都在本机，不联网也能查。</p>
      )}
    </div>
  )
}

/** Turns reading on for every page. Has to run from a click, because the browser asks for permission. */
export function useEverywhere() {
  const { snap, notice, refresh } = useStore()
  const [busy, setBusy] = useState(false)
  async function set(on: boolean) {
    if (busy) return false
    setBusy(true)
    try {
      if (on) await requestOrigins(['https://*/*', 'http://*/*'])
      await request('everywhere', { on })
      return true
    } catch (error) {
      notice(speakableError(error))
      return false
    } finally {
      setBusy(false)
      await refresh()
    }
  }
  return { on: snap.controls.global, busy, set }
}
/** One language of the browser's own translation model, which works without sending anything out. */
export function Pack({ from, title, about }: { from: string; title: string; about?: string }) {
  const { snap, notice, refresh } = useStore()
  const [share, setShare] = useState<number>(),
    [seen, setSeen] = useState(''),
    [tried, setTried] = useState('')
  const loading = share !== undefined
  const main = from === 'zh'
  const state = main ? snap.engine : seen
  useEffect(() => {
    if (!main) void engineState(from).then(setSeen)
  }, [from])
  async function download() {
    setShare(0)
    try {
      await openPack(from, 'en', setShare)
      await request('engine')
      notice(main ? '翻译引擎准备好了，网页会多出整句英语' : `${title}准备好了，回到网页就能看到`)
    } catch (error) {
      notice('没有下载成功：' + speakableError(error))
    } finally {
      setShare(undefined)
      if (!main) setSeen(await engineState(from))
      await refresh()
    }
  }
  /** Runs where web pages are translated, so it fails for the same reason a page would. */
  async function tryOut() {
    setTried('正在试译…')
    try {
      // The language's own name for itself is a text that exists in every language.
      const text = new Intl.DisplayNames([from], { type: 'language' }).of(from) || from
      const said = await request<string>('tryPack', { from, text })
      setTried(`能用：${text} → ${said}。回到网页就会继续翻译。`)
      await request('engine')
    } catch (error) {
      setTried(`不能用：${speakableError(error)}。完全退出浏览器再打开，然后再试一次。`)
    }
  }
  return (
    <div class="spread engine">
      <div>
        <strong>{title}</strong>
        <p class="muted">
          {state === 'available'
            ? '已就绪。在这台电脑上翻译，文字不会发出去。'
            : state === 'unavailable'
              ? main
                ? '这个浏览器没有自带翻译引擎，先用本机词组改写。电脑版 Chrome 138 以上才有。'
                : '这个浏览器不能在本机翻译这种语言。电脑版 Chrome 138 以上支持三十多种。'
              : loading
                ? `正在下载 ${Math.round(share * 100)}%，完成前请不要关掉这一页。`
                : about || '下载一次，之后在这台电脑上翻译，不联网。'}
        </p>
        {tried && <p role="status">{tried}</p>}
      </div>
      {state && state !== 'available' && state !== 'unavailable' && (
        <button class="outline" disabled={loading} onClick={download}>
          {loading ? '下载中…' : '下载'}
        </button>
      )}
      {!main && state === 'available' && (
        <button class="outline" onClick={tryOut}>
          试一下
        </button>
      )}
    </div>
  )
}
export const Engine = () => (
  <Pack from="zh" title="整句翻译引擎" about="下载一次，约 100 MB。之后能把整句换成英语，并且不联网。" />
)
const common = [
  'ja',
  'ko',
  'fr',
  'de',
  'es',
  'ru',
  'pt',
  'it',
  'ar',
  'vi',
  'th',
  'id',
  'nl',
  'pl',
  'tr',
  'uk',
]
/** Chooses any other language and downloads what it needs. */
export function Packs({ first = 'ja' }: { first?: string }) {
  const [from, setFrom] = useState(first)
  return (
    <>
      <label>
        网页的语言
        <select value={from} onChange={(event) => setFrom(event.currentTarget.value)}>
          {[...new Set([first, ...common])].map((code) => (
            <option value={code}>{tongueName(code)}</option>
          ))}
        </select>
      </label>
      <Pack key={from} from={from} title={tongueName(from) + '翻译'} />
    </>
  )
}
