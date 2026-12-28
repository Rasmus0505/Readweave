import { createContext, type ComponentChildren } from 'preact'
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { ArrowRight, Check, Volume2, X } from 'lucide-preact'
import { request, speakableError, type Snapshot } from './bridge.ts'
import { levels, type Entry, type Context, type Profile, type Voice } from './model.ts'
import { Speaker } from './speech.ts'

export type Actions = {
  snap: Snapshot
  refresh: () => Promise<void>
  notice: (message: string) => void
  go: (route: string) => void
  run: <Result = any>(action: Promise<Result>, message?: string) => Promise<Result | undefined>
  profile: (patch: Partial<Profile>) => Promise<void>
}
export const Store = createContext<Actions>(null!)
export const useStore = () => useContext(Store)
export const speaker = new Speaker()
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
export function Brand({ mini = false }: { mini?: boolean }) {
  return (
    <div class="brand">
      <img src="icon128.png" width="35" height="35" alt="" />
      {!mini && (
        <div>
          <b>织读</b>
          <span>Readweave</span>
        </div>
      )}
    </div>
  )
}
export function PageTitle({
  caption,
  title,
  action,
}: {
  caption: string
  title: string
  action?: ComponentChildren
}) {
  return (
    <div class="page-title spread">
      <div>
        <div class="eyebrow">{caption}</div>
        <h1>{title}</h1>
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
      <div class="empty-mark">
        <img width="36" height="36" src="icon128.png" alt="" />
      </div>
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
  className = '',
}: {
  title: string
  description?: string
  children: ComponentChildren
  action?: ComponentChildren
  className?: string
}) {
  return (
    <section class={'card ' + className}>
      <div class="spread card-title">
        <div>
          <h2>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ComponentChildren
}) {
  useLayoutEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onClose])
  return (
    <div
      class="scrim"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div role="dialog" aria-modal="true" aria-label={title} class="dialog">
        <div class="spread">
          <h2>{title}</h2>
          <button class="icon" onClick={onClose} aria-label="关闭">
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
export function LevelPicker({ value, onPick }: { value: number; onPick: (level: number) => void }) {
  return (
    <div class="level-picker">
      {levels.map((label, index) => (
        <button
          key={label}
          aria-pressed={index === value}
          title={label}
          class={value === index ? 'selected' : ''}
          onClick={() => onPick(index)}
        >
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
      const result = await request(task, { text })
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
        {busy ? '正在请求远程模型…' : children}
      </button>
      {!busy && !answer && !error && <small>点击将发送所选内容与学习偏好至已配置的服务。</small>}
      {error && (
        <p class="warn">
          {error}{' '}
          <button class="link" onClick={() => go('settings/models')}>
            查看配置
          </button>
        </p>
      )}
      {answer && (
        <div class="answer">
          <p>{main}</p>
          {solution && (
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
  return (
    <div class="word-card">
      <div class="spread">
        <div>
          <div class="eyebrow">
            {entry.kind} {entry.sense ? ' · ' + entry.sense : ''}
          </div>
          <h2 class="term">{entry.word}</h2>
        </div>
        <Play text={entry.word} />
      </div>
      <div class="row small-text">
        {entry.phonetic && <span>/{entry.phonetic}/</span>}
        {entry.word.toLowerCase() !== entry.lemma && <span>原形 {entry.lemma}</span>}
        {entry.rank > 0 && <span>词频 #{entry.rank}</span>}
      </div>
      <div class="row tags">
        {entry.tags
          .split(' ')
          .filter(Boolean)
          .map((tag) => (
            <span class="tag">{tag.toUpperCase()}</span>
          ))}
      </div>
      <p class="pre gloss">{card?.meaning || entry.meaning || '本地词库没有收录此义。可在下方补充释义。'}</p>
      {entry.english && <p class="pre english">{entry.english}</p>}
      {entry.forms && (
        <div class="forms">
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
      {entry.roots && <p>{entry.roots}</p>}
      {entry.collocations && <p>{entry.collocations}</p>}
      {entry.example && <p class="example">{entry.example}</p>}
      {context.text && (
        <div class="quote">
          <div class="spread">
            <small>所在语境</small>
            <Play text={context.text} />
          </div>
          <p>{context.text}</p>
          {context.original && context.original !== context.text && <p class="muted">{context.original}</p>}
        </div>
      )}
      <div class="row gap-s actions">
        <button class="primary" onClick={() => update('save')}>
          {card?.saved ? (
            <>
              <Check size={15} />
              已收藏
            </>
          ) : (
            '加入复习'
          )}
        </button>
        <button class="subtle" onClick={() => setEdit(!edit)}>
          释义与笔记
        </button>
      </div>
      {edit && (
        <div class="stack-tight">
          <label>
            个人释义
            <textarea value={meaning} onInput={(event) => setMeaning(event.currentTarget.value)} />
          </label>
          <label>
            记忆提示与笔记
            <textarea value={note} onInput={(event) => setNote(event.currentTarget.value)} />
          </label>
          <button class="primary" onClick={() => update('edit', { meaning, note })}>
            保存纠正
          </button>
        </div>
      )}
      <div class="row gap-s">
        {[
          ['known', '已掌握'],
          ['learn', '重点学'],
          ['', '自动判断'],
        ].map(([pin, label]) => (
          <button
            class={'choice ' + ((card?.pinned || '') === pin ? 'selected' : '')}
            onClick={() => update('pin', { pin })}
          >
            {label}
          </button>
        ))}
      </div>
      <small>
        {entry.origin} · {card?.reviews ? `${card.reviews} 次回忆记录` : '尚无回忆证据'}
      </small>
      <RemoteAnswer task="explain" text={`词语：${entry.word}\n语境：${context.text}`}>
        语境讲解、搭配与词源 <ArrowRight size={15} />
      </RemoteAnswer>
    </div>
  )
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
  async function search(word: string) {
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
          placeholder="查单词或短语，如 call off"
          onInput={(event) => setTerm(event.currentTarget.value)}
          maxLength={125}
        />
        <button class="primary" disabled={busy || !term.trim()}>
          查询
        </button>
      </form>
      {entry ? (
        <WordCard key={entry.id} entry={entry} context={context} />
      ) : (
        <p class="muted">本地双解词典 · 支持常用词形还原、音标和搭配。</p>
      )}
    </div>
  )
}
