import { useEffect, useRef, useState } from 'preact/hooks'
import { ArrowDown, ArrowRight, ArrowUp, Check, Download, Plus, Trash2, Upload } from 'lucide-preact'
import { request, requestOrigins, speakableError } from './bridge.ts'
import {
  goals,
  levelDefaults,
  levels,
  modes,
  shareOf,
  type Config,
  type Data,
  type MarkStyle,
  type Profile,
  type Provider,
  type Task,
  type Theme,
  type Voice,
} from './model.ts'
import { modelConsent, serverOrigin, storageConsent } from './remote.ts'
import { voices } from './speech.ts'
import { restore } from './backup.ts'
import {
  addDictionary,
  builtIn,
  ownDictionaries,
  removeDictionary,
  webDictionaries,
  type OwnDictionary,
} from './dictionaries.ts'
import { readDictionary } from './dictfile.ts'
import { shapeOf } from './tongue.ts'
import { exportData, readFile } from './exchange.ts'
import {
  Dialog,
  LevelPicker,
  Meter,
  PageTitle,
  percent,
  Play,
  Section,
  Toggle,
  useStore,
  Engine,
  Packs,
  useEverywhere,
} from './ui.tsx'

const panels = [
  ['reading', '阅读与目标'],
  ['dictionaries', '词典'],
  ['look', '外观'],
  ['voice', '语音'],
  ['models', '远程模型'],
  ['privacy', '隐私与网站'],
  ['data', '数据与备份'],
]
export function Settings({ part = 'reading' }: { part?: string }) {
  const { go } = useStore()
  const tabs = useRef<HTMLDivElement>(null)
  useEffect(() => {
    tabs.current?.querySelector('.selected')?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [part])
  return (
    <>
      <PageTitle title="设置" />
      <div class="settings-tabs" ref={tabs}>
        {panels.map(([key, label]) => (
          <button
            aria-current={part === key ? 'page' : undefined}
            class={part === key ? 'selected' : ''}
            onClick={() => go('settings/' + key)}
          >
            {label}
          </button>
        ))}
      </div>
      <div class="settings-wrap stack">
        {part === 'reading' ? (
          <ReadingPrefs />
        ) : part === 'dictionaries' ? (
          <Dictionaries />
        ) : part === 'look' ? (
          <Look />
        ) : part === 'voice' ? (
          <VoicePrefs />
        ) : part === 'models' ? (
          <Models />
        ) : part === 'privacy' ? (
          <Privacy />
        ) : (
          <Migration />
        )}
      </div>
    </>
  )
}
function Dictionaries() {
  const { snap, profile, notice, confirm } = useStore(),
    prefs = snap.data.profile
  const [own, setOwn] = useState<OwnDictionary[]>([]),
    [busy, setBusy] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  const load = () =>
    ownDictionaries().then(setOwn, (error) => {
      notice(speakableError(error))
    })
  useEffect(() => void load(), [])
  const all = [
    ...builtIn,
    ...own.map(({ id, name, entries }) => ({
      id,
      name,
      note: `${entries.toLocaleString()} 个词条，自己导入`,
    })),
  ]
  const used = prefs.dicts.filter((id) => all.some((item) => item.id === id))
  const list = [
    ...used.map((id) => all.find((item) => item.id === id)!),
    ...all.filter((item) => !used.includes(item.id)),
  ]
  function move(index: number, delta: number) {
    const next = [...used]
    ;[next[index], next[index + delta]] = [next[index + delta], next[index]]
    void profile({ dicts: next })
  }
  async function add(files: File[]) {
    if (!files.length || busy) return
    setBusy('正在读取…')
    try {
      // Lets the page show the message before a large file keeps it busy.
      await new Promise((resolve) => setTimeout(resolve, 60))
      const { name, words } = await readDictionary(files)
      const added = await addDictionary(name, words, (share) =>
        setBusy(`正在保存 ${Math.round(share * 100)}%`),
      )
      await load()
      await profile({ dicts: [added.id, ...prefs.dicts] })
      notice(`已加入「${added.name}」，${added.entries.toLocaleString()} 个词条，排在最前面`)
    } catch (error) {
      notice(speakableError(error))
    } finally {
      setBusy('')
      if (picker.current) picker.current.value = ''
    }
  }
  async function remove(id: string, name: string) {
    if (
      !(await confirm({
        title: `删除「${name}」？`,
        body: '只删除织读里的这份，原来的文件不动。',
        action: '删除',
      }))
    )
      return
    await removeDictionary(id)
    const rest = prefs.dicts.filter((item) => item !== id)
    await profile({ dicts: rest.length ? rest : ['zh'] })
    await load()
  }
  return (
    <>
      <Section title="用哪些词典" description="鼠标指上去先看第一本，点「完整释义」看其余的。">
        <div class="dictionaries">
          {list.map(({ id, name, note }) => {
            const index = used.indexOf(id)
            return (
              <div class="spread">
                <label>
                  <input
                    type="checkbox"
                    checked={index >= 0}
                    disabled={index >= 0 && used.length === 1}
                    onChange={() =>
                      profile({ dicts: index >= 0 ? used.filter((item) => item !== id) : [...used, id] })
                    }
                  />
                  <span>
                    <strong>{name}</strong>
                    <small>{note}</small>
                  </span>
                </label>
                <div>
                  <button
                    class="icon"
                    title="往前排"
                    aria-label={`${name}往前排`}
                    disabled={index < 1}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp size={15} />
                  </button>
                  <button
                    class="icon"
                    title="往后排"
                    aria-label={`${name}往后排`}
                    disabled={index < 0 || index === used.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown size={15} />
                  </button>
                  {id.startsWith('own-') && (
                    <button
                      class="icon"
                      title="删除"
                      aria-label={`删除${name}`}
                      onClick={() => remove(id, name)}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
        <Toggle
          label="快学会的词先看英英"
          sub="生词先看中文，熟一点以后先看英语解释。"
          value={prefs.dictAuto}
          onChange={(dictAuto) => profile({ dictAuto })}
        />
      </Section>
      <Section
        title="导入自己的词典"
        description="支持 MDict（.mdx）、StarDict、CSV、TSV 和 TXT。文件只存在这台电脑上，不进备份。"
      >
        <input
          ref={picker}
          type="file"
          hidden
          multiple
          aria-label="选择词典文件"
          accept=".mdx,.ifo,.idx,.dict,.dz,.gz,.zip,.csv,.tsv,.txt"
          onChange={(event) => void add(Array.from(event.currentTarget.files || []))}
        />
        <div>
          <button class="outline" disabled={!!busy} onClick={() => picker.current?.click()}>
            <Upload size={15} />
            {busy || '选择文件'}
          </button>
        </div>
        <p class="muted">
          StarDict 要同时选中 .ifo、.idx、.dict 三个文件，或选它们的 zip。发音和图片（.mdd）不会导入。
        </p>
      </Section>
      <Section title="网上词典" description="出现在完整释义下面。点了才会打开网站，并把这个词带过去。">
        <div class="row gap-s">
          {Object.entries(webDictionaries).map(([id, [name]]) => {
            const on = prefs.webDicts.includes(id)
            return (
              <button
                class={on ? 'choice selected' : 'choice'}
                aria-pressed={on}
                onClick={() =>
                  profile({
                    webDicts: on ? prefs.webDicts.filter((item) => item !== id) : [...prefs.webDicts, id],
                  })
                }
              >
                {name}
              </button>
            )
          })}
        </div>
      </Section>
    </>
  )
}
function Look() {
  const { snap, profile } = useStore(),
    prefs = snap.data.profile
  return (
    <>
      <Section title="颜色" description="学习中心、弹窗、侧栏和网页上的浮窗一起变。">
        <div class="segments" role="group" aria-label="颜色">
          {(
            [
              ['auto', '跟随系统'],
              ['light', '浅色'],
              ['dark', '深色'],
            ] as [Theme, string][]
          ).map(([theme, label]) => (
            <button
              aria-pressed={prefs.theme === theme}
              class={prefs.theme === theme ? 'selected' : ''}
              onClick={() => profile({ theme })}
            >
              {label}
            </button>
          ))}
        </div>
      </Section>
      <Section title="标注样式" description="网页和阅读器里怎么标出值得学的表达。">
        <div class="swatches">
          {(
            [
              ['thread', '细实线', '默认'],
              ['dot', '点线', '更轻'],
              ['marker', '荧光笔', '最显眼'],
            ] as [MarkStyle, string, string][]
          ).map(([style, label, note]) => (
            <button
              aria-pressed={prefs.markStyle === style}
              class={prefs.markStyle === style ? 'selected' : ''}
              onClick={() => profile({ markStyle: style })}
            >
              <p class={'mark-' + style}>
                Read a{' '}
                <span class="word-mark" style={{ '--strength': 0.9 }}>
                  little more
                </span>{' '}
                each day.
              </p>
              <span>
                <b>{label}</b> <small>{note}</small>
              </span>
            </button>
          ))}
        </div>
      </Section>
      <Section title="改动的地方" description="让你一眼看出网页哪里被改写了。指上去能看到原来的中文。">
        <div class="swatches">
          {(
            [
              ['line', '细线', '默认'],
              ['off', '不显示', '像普通网页'],
              ['tint', '底色', '最清楚'],
            ] as [typeof prefs.changeStyle, string, string][]
          ).map(([style, label, note]) => (
            <button
              aria-pressed={prefs.changeStyle === style}
              class={prefs.changeStyle === style ? 'selected' : ''}
              onClick={() => profile({ changeStyle: style })}
            >
              <p>
                他们<span class={'change-' + style}>no longer spend time</span>在商场里。
              </p>
              <span>
                <b>{label}</b> <small>{note}</small>
              </span>
            </button>
          ))}
        </div>
      </Section>
      <Section title="网页上的开关和工具条" description="挡住网页自己的按钮时，换到另一边。">
        <Toggle
          label="在网页角落显示"
          sub="关掉后，用织读图标或 Alt+Shift+E 开关。"
          value={prefs.dockOn}
          onChange={(dockOn) => profile({ dockOn })}
        />
        <div class="segments" role="group" aria-label="网页工具条的位置">
          {(
            [
              ['left', '左下角'],
              ['right', '右下角'],
            ] as const
          ).map(([dock, label]) => (
            <button
              aria-pressed={prefs.dock === dock}
              class={prefs.dock === dock ? 'selected' : ''}
              onClick={() => profile({ dock })}
            >
              {label}
            </button>
          ))}
        </div>
      </Section>
    </>
  )
}
function ReadingPrefs() {
  const { snap, go, profile, run } = useStore(),
    prefs = snap.data.profile
  const [selected, setSelected] = useState(prefs.goals),
    [aim, setAim] = useState(prefs.aim),
    [interests, setInterests] = useState(prefs.interests.join('、'))
  const [start, setStart] = useState(prefs.level),
    [goal, setGoal] = useState(prefs.recallGoal)
  function move(index: number, delta: number) {
    const next = [...selected]
    ;[next[index], next[index + delta]] = [next[index + delta], next[index]]
    setSelected(next)
  }
  const everywhere = useEverywhere()
  return (
    <>
      <Section title="网页怎么变" description="照常上网，中文网页会自动变成中英混排。">
        <Toggle
          label="所有网页自动变"
          sub="浏览器会问一次是否允许访问所有网站。"
          disabled={everywhere.busy}
          value={everywhere.on}
          onChange={(on) => everywhere.set(on)}
        />
        <div class="segments" role="group" aria-label="模式">
          {modes.map(([mode, label, note]) => (
            <button
              aria-pressed={prefs.mode === mode}
              class={prefs.mode === mode ? 'selected' : ''}
              onClick={() => run(request('mode', { mode }))}
            >
              {label} · {note}
            </button>
          ))}
        </div>
        <Engine />
        <Toggle
          label="按钮和菜单也变"
          sub="付款、删除这类按钮会保留中文。输入框和代码始终不动。"
          value={prefs.interfaceText}
          onChange={(interfaceText) => profile({ interfaceText })}
        />
        <Toggle
          label="难的英文网页变简单"
          sub="只换太难的词，指上去能看到原句。"
          value={prefs.simplifyEnglish}
          onChange={(simplifyEnglish) => profile({ simplifyEnglish })}
        />
        <Toggle
          label="只标注，不改动正文"
          sub="网页保持原样，值得学的地方标成绿色。"
          value={prefs.originalOnly}
          onChange={(originalOnly) => profile({ originalOnly })}
        />
        <Toggle
          label="悬浮提示"
          sub="鼠标停留时弹出释义。关掉后，点击仍然可以查词。"
          value={prefs.hoverHints}
          onChange={(hoverHints) => profile({ hoverHints })}
        />
      </Section>
      <Tuning />
      <Section
        title="其他语言的网页"
        description="日语、法语这类网页会先译成英语。水平还不够时，再换成中文，只留一部分英语。"
      >
        <div class="segments wrap" role="group" aria-label="其他语言的网页">
          {(
            [
              ['auto', '跟着水平'],
              ['english', '英语'],
              ['mixed', '中英混排'],
              ['pair', '英语加中文'],
              ['off', '不处理'],
            ] as const
          ).map(([choice, label]) => (
            <button
              aria-pressed={prefs.foreignPages === choice}
              class={prefs.foreignPages === choice ? 'selected' : ''}
              onClick={() => profile({ foreignPages: choice })}
            >
              {label}
            </button>
          ))}
        </div>
        {prefs.foreignPages === 'auto' && (
          <p class="muted">
            按你现在的水平和模式：
            {prefs.mode === 'full' || shapeOf('auto', shareOf(prefs)) === 'english' ? '全部英语' : '中英混排'}
            。
          </p>
        )}
        {prefs.foreignPages !== 'off' && <Packs />}
      </Section>
      <Section title="翻译和写作" description="看不懂、写不出来的时候用。默认在这台电脑上翻译。">
        <Toggle
          label="选中一句就翻译"
          sub="中文译成英语，英语译成中文，可以一键复制。"
          value={prefs.selectTranslate}
          onChange={(selectTranslate) => profile({ selectTranslate })}
        />
        <Toggle
          label="英文网页自动配中文"
          sub="打开英文网页时，每段下面自动加一行中文。平时也可以按 Alt+Shift+A。"
          value={prefs.pairEnglish}
          onChange={(pairEnglish) => profile({ pairEnglish })}
        />
        <Toggle
          label="对照译文先模糊"
          sub="先自己读，鼠标指上去再看清。"
          value={prefs.pairBlur}
          onChange={(pairBlur) => profile({ pairBlur })}
        />
        <Toggle
          label="输入框旁显示「译成英语」"
          sub="写评论、邮件时用。点了才会读取输入框，只在本机翻译，密码框不会出现。"
          value={prefs.writeHelp}
          onChange={(writeHelp) => profile({ writeHelp })}
        />
        <Toggle
          label="视频双语字幕"
          sub="视频有字幕时，自动加上另一种语言。只在本机翻译。"
          value={prefs.subtitles}
          onChange={(subtitles) => profile({ subtitles })}
        />
      </Section>
      <Section title="怎么记住" description="三种方式各自独立，可以单独关掉。">
        <Toggle
          label="自然重现"
          sub="快忘的表达，优先出现在你读的网页里。"
          value={prefs.autoReview}
          onChange={(autoReview) => profile({ autoReview })}
        />
        <Toggle
          label="网页里的小测试"
          sub="到期的词偶尔会变成一个空格，每页最多两个。指上去回想，再看答案。"
          value={prefs.checks}
          onChange={(checks) => profile({ checks })}
        />
        <Toggle
          label="每天三分钟"
          sub="用你最近读过的句子做几道题。句子只存在本机，三天后自动删除。"
          value={prefs.dailyDrill}
          onChange={(dailyDrill) => profile({ dailyDrill })}
        />
        <Toggle
          label="查过的词自动收藏"
          sub="点开完整释义就会排进复习。"
          value={prefs.autoCollect}
          onChange={(autoCollect) => profile({ autoCollect })}
        />
      </Section>
      <Section
        title="阅读起点"
        description="重新选择会把自动调整过的难度重置。收藏和复习记录不变。"
        action={
          <button class="link" onClick={() => go('assessment')}>
            做八道短题 <ArrowRight size={15} />
          </button>
        }
      >
        <LevelPicker value={start} onPick={setStart} />
        <button class="outline" onClick={() => profile({ ...levelDefaults(start), initialized: true })}>
          从 {levels[start].replace(' · ', ' ')} 重新开始
        </button>
        <div class="preference-grid">
          {[
            ['日常占比', prefs.languageShare],
            ['学习占比', prefs.studyShare],
            ['选词范围', prefs.lexical / 50000],
            ['句子难度', prefs.syntax],
            ['改写长度', prefs.span],
            ['提示多少', prefs.aid],
          ].map(([label, value]) => (
            <div>
              <div class="spread">
                <span>{label}</span>
                <b>{label === '选词范围' ? `前 ${prefs.lexical} 词` : percent(Number(value))}</b>
              </div>
              <Meter value={Number(value)} />
            </div>
          ))}
        </div>
        <p class="footnote">
          {prefs.autoTune ? '这几项会随你的阅读和复习自动微调。' : '自动微调已关闭，这几项保持你设的值。'}
          它们控制难度，不代表词汇量或考试水平。
        </p>
      </Section>
      <Section title="学习目标" description="可以多选，排在前面的更优先。用远程模型时，也会告诉它这些目标。">
        <div class="row gap-s">
          {goals.map((goal) => (
            <button
              aria-pressed={selected.includes(goal)}
              class={'choice ' + (selected.includes(goal) ? 'selected' : '')}
              onClick={() =>
                setSelected(
                  selected.includes(goal) ? selected.filter((value) => value !== goal) : [...selected, goal],
                )
              }
            >
              {selected.includes(goal) && <Check size={13} />}
              {goal}
            </button>
          ))}
        </div>
        {selected.length > 1 &&
          selected.map((goal, index) => (
            <div class="spread ordering">
              <span>
                {index + 1}. {goal}
              </span>
              <div>
                <button class="icon" title="提高优先级" disabled={!index} onClick={() => move(index, -1)}>
                  <ArrowUp size={15} />
                </button>
                <button
                  class="icon"
                  title="降低优先级"
                  disabled={index === selected.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown size={15} />
                </button>
              </div>
            </div>
          ))}
        <label>
          具体目标
          <input
            maxLength={400}
            value={aim}
            placeholder="例如：独立阅读英文经济学论文，雅思阅读 7 分"
            onInput={(event) => setAim(event.currentTarget.value)}
          />
        </label>
        <label>
          感兴趣的领域
          <input
            maxLength={400}
            value={interests}
            placeholder="城市规划、旅行、摄影"
            onInput={(event) => setInterests(event.currentTarget.value)}
          />
        </label>
        <button
          class="primary"
          onClick={() =>
            profile({
              goals: selected,
              aim,
              interests: interests
                .split(/[,，、;；]/)
                .map((value) => value.trim())
                .filter(Boolean),
            })
          }
        >
          保存目标
        </button>
      </Section>
      <Section title="复习" description="目标越高，复习越勤，忘得越少。">
        <label>
          <span class="spread">
            希望记住的比例 <b class="num">{percent(goal)}</b>
          </span>
          <input
            type="range"
            min="0.8"
            max="0.97"
            step="0.01"
            value={goal}
            onInput={(event) => setGoal(Number(event.currentTarget.value))}
            onChange={(event) => profile({ recallGoal: Number(event.currentTarget.value) })}
          />
        </label>
        <p class="footnote">90% 适合大多数人。从下一次复习开始生效。</p>
        <Toggle label="显示里程碑" value={prefs.rewards} onChange={(rewards) => profile({ rewards })} />
      </Section>
    </>
  )
}
/** The reader's own hand on the amount, the difficulty and the form of the English. */
function Tuning() {
  const { snap, profile } = useStore(),
    prefs = snap.data.profile
  const choose = (level: number) => {
    // The amount of English is set apart from its difficulty.
    const { lexical, syntax, span, aid } = levelDefaults(level)
    const { languageShare, studyShare } = prefs
    return profile({ level, lexical, syntax, span, aid, languageShare, studyShare, autoTune: false })
  }
  return (
    <Section
      title="调节"
      description="想要多少英语、多难、怎么换，都可以自己定。改完，打开的网页马上跟着变。"
    >
      <ShareSlider label="日常的英语占比" field="languageShare" />
      <ShareSlider label="学习的英语占比" field="studyShare" />
      <p class="footnote">这是目标。合适的词和句子不够时，实际会低一些。全英文不受这两项影响。</p>
      <div class="tune">
        <strong>英语难度</strong>
        <LevelPicker value={prefs.level} onPick={choose} />
        <p class="footnote">
          全英文时，本机翻译不能指定难度，只会把一部分难词换简单，其余标出来，点开看意思。用自己的 AI
          服务时，会按这个难度来写。
        </p>
      </div>
      <div class="tune">
        <strong>怎么换</strong>
        <Choices
          label="怎么换"
          value={prefs.rewriteUnit}
          options={[
            ['auto', '自动搭配'],
            ['words', '只换词和短语'],
            ['sentences', '尽量换整句'],
          ]}
          onPick={(rewriteUnit) => profile({ rewriteUnit })}
        />
      </div>
      <div class="tune">
        <strong>全英文时，中文放哪里</strong>
        <Choices
          label="全英文时，中文放哪里"
          value={prefs.fullChinese}
          options={[
            ['hover', '指上去才看到'],
            ['below', '每段下面'],
            ['blur', '每段下面，先模糊'],
          ]}
          onPick={(fullChinese) => profile({ fullChinese })}
        />
      </div>
      <Toggle
        label="随阅读自动微调"
        sub="根据复习和测试，慢慢调整占比和难度。你自己调过之后会关掉。"
        value={prefs.autoTune}
        onChange={(autoTune) => profile({ autoTune })}
      />
    </Section>
  )
}
function Choices<Value extends string>({
  label,
  value,
  options,
  onPick,
}: {
  label: string
  value: Value
  options: [Value, string][]
  onPick: (value: Value) => void
}) {
  return (
    <div class="segments wrap" role="group" aria-label={label}>
      {options.map(([id, name]) => (
        <button aria-pressed={value === id} class={value === id ? 'selected' : ''} onClick={() => onPick(id)}>
          {name}
        </button>
      ))}
    </div>
  )
}
function ShareSlider({ label, field }: { label: string; field: 'languageShare' | 'studyShare' }) {
  const { snap, profile } = useStore(),
    saved = snap.data.profile[field]
  const [value, setValue] = useState(saved)
  useEffect(() => setValue(saved), [saved])
  return (
    <label>
      <span class="spread">
        {label} <b class="num">{percent(value)}</b>
      </span>
      <input
        type="range"
        min="0.05"
        max="1"
        step="0.05"
        value={value}
        onInput={(event) => setValue(Number(event.currentTarget.value))}
        onChange={(event) =>
          profile({ [field]: Number(event.currentTarget.value), autoTune: false } as Partial<Profile>)
        }
      />
    </label>
  )
}
function VoicePrefs() {
  const { snap, profile } = useStore(),
    voice = snap.data.profile.voice
  const [available, setAvailable] = useState(() => voices(voice.remote)),
    [draft, setDraft] = useState(voice)
  useEffect(() => {
    const update = () => setAvailable(voices(draft.remote))
    update()
    window.speechSynthesis?.addEventListener('voiceschanged', update)
    return () => window.speechSynthesis?.removeEventListener('voiceschanged', update)
  }, [draft.remote])
  const latest = useRef(voice),
    unsaved = useRef(0)
  const flush = () => {
    if (!unsaved.current) return
    clearTimeout(unsaved.current)
    unsaved.current = 0
    void profile({ voice: latest.current })
  }
  // Saved shortly after the last change, so dragging a slider stores one value. Leaving the page stores it at once.
  const patch = (values: Partial<Voice>) => {
    setDraft((latest.current = { ...latest.current, ...values }))
    clearTimeout(unsaved.current)
    unsaved.current = window.setTimeout(flush, 350)
  }
  useEffect(() => flush, [])
  return (
    <>
      <Section title="发音" description="默认不会自己出声。小喇叭随时可以点。">
        <Toggle label="点击查词时发音" value={draft.lookup} onChange={(lookup) => patch({ lookup })} />
        <Toggle
          label="悬浮停留时发音"
          sub={
            snap.data.profile.hoverHints
              ? '停留约三分之一秒后播放。'
              : '需要先在「阅读与目标」里打开悬浮提示。'
          }
          disabled={!snap.data.profile.hoverHints}
          value={draft.hover}
          onChange={(hover) => patch({ hover })}
        />
        <Toggle
          label="开启阅读时自动伴读"
          sub="有些浏览器要求先点一下网页才能出声。"
          value={draft.autoRead}
          onChange={(autoRead) => patch({ autoRead })}
        />
        <Toggle
          label="按水平调整"
          sub="伴读时自动调整语速、遍数和停顿。"
          value={draft.adaptive}
          onChange={(adaptive) => patch({ adaptive })}
        />
        <Toggle
          label="影子跟读"
          sub="每句后面留出跟读的时间。"
          value={draft.shadow}
          onChange={(shadow) => patch({ shadow })}
        />
        <Toggle
          label="包含系统在线音色"
          sub="音质更好，但朗读的文字可能会发给系统的语音服务。"
          value={draft.remote}
          onChange={(remote) => patch({ remote, voice: '' })}
        />
        <div class="form-grid">
          <label>
            口音
            <select
              value={draft.accent}
              onChange={(event) => patch({ accent: event.currentTarget.value, voice: '' })}
            >
              <option value="en-US">美式英语</option>
              <option value="en-GB">英式英语</option>
              <option value="en-AU">澳式英语</option>
            </select>
          </label>
          <label>
            系统音色
            <select value={draft.voice} onChange={(event) => patch({ voice: event.currentTarget.value })}>
              <option value="">按口音匹配</option>
              {available.map((voice) => (
                <option value={voice.voiceURI}>
                  {voice.name} · {voice.lang}
                  {voice.localService ? '' : ' · 在线'}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!available.length && (
          <p class="warn">
            没有找到英语音色，会先用中文音色代替，口音可能不准。可以在 Windows「设置 → 时间和语言 →
            语音」里添加英语音色。
          </p>
        )}
        {(
          [
            ['rate', '语速', 0.5, 1.6, 0.05, '×'],
            ['pause', '句间停顿', 0, 5, 0.25, ' 秒'],
            ['repeat', '重复次数', 1, 5, 1, ' 遍'],
          ] as const
        ).map(([key, label, min, max, step, unit]) => (
          <label>
            {label} · {draft[key]}
            {unit}
            <input
              type="range"
              min={min}
              max={max}
              step={step}
              value={draft[key]}
              onInput={(event) => patch({ [key]: Number(event.currentTarget.value) })}
            />
          </label>
        ))}
        <div class="row">
          <Play text="Read a little more each day." voice={draft} label="试听" />
        </div>
      </Section>
    </>
  )
}
const taskLabels: Record<Exclude<Task, 'translate'>, string> = {
  rewrite: '网页改写',
  explain: '查词查句',
  coach: '英语老师',
  practice: '补充材料',
  speech: '发音评估',
}
const services: [string, Provider['dialect'], string][] = [
  ['DeepSeek', 'openai', 'https://api.deepseek.com/v1'],
  ['通义千问', 'openai', 'https://dashscope.aliyuncs.com/compatible-mode/v1'],
  ['智谱 GLM', 'openai', 'https://open.bigmodel.cn/api/paas/v4'],
  ['Moonshot', 'openai', 'https://api.moonshot.cn/v1'],
  ['硅基流动', 'openai', 'https://api.siliconflow.cn/v1'],
  ['OpenAI', 'openai', 'https://api.openai.com/v1'],
  ['Anthropic', 'anthropic', 'https://api.anthropic.com/v1'],
  ['Gemini', 'gemini', 'https://generativelanguage.googleapis.com/v1beta'],
  ['OpenRouter', 'openai', 'https://openrouter.ai/api/v1'],
]
const protocols = [
  ['openai', 'OpenAI 兼容'],
  ['anthropic', 'Anthropic'],
  ['gemini', 'Gemini'],
  ['readweave', '织读服务'],
]
// Filled in at build time once somebody runs the service in server/. Empty means there is none yet.
declare const READWEAVE_SERVICE: string
function Models() {
  const { snap, notice, profile, refresh, confirm } = useStore()
  const [draft, setDraft] = useState<Config>(() => structuredClone(snap.config)),
    [busy, setBusy] = useState(false),
    [testing, setTesting] = useState('')
  const providers = draft.providers
  const setProviders = (providers: Provider[]) => setDraft({ ...draft, providers })
  const add = ([name, dialect, url]: (typeof services)[number]) =>
    setProviders([
      ...providers,
      {
        id: crypto.randomUUID(),
        name,
        url,
        model: dialect === 'readweave' ? 'readweave' : '',
        key: dialect === 'readweave' ? crypto.randomUUID() : '',
        tasks: ['rewrite', 'coach', 'explain', 'practice'],
        dialect,
        enabled: true,
        maxTokens: 8000,
        temperature: 0.3,
        timeout: 40,
      },
    ])
  function patch(index: number, values: Partial<Provider>) {
    setProviders(
      providers.map((provider, number) => (number === index ? { ...provider, ...values } : provider)),
    )
  }
  async function save(testId?: string) {
    if (busy) return
    setBusy(true)
    setTesting(testId || '')
    try {
      const origins = providers.map((provider) => {
        if (!provider.name.trim() || !provider.model.trim() || !provider.key.trim())
          throw Error('请填写服务名称、模型 ID 和 API Key')
        return serverOrigin(provider.url)
      })
      await requestOrigins(
        origins,
        providers.some((provider) => provider.tasks.includes('speech'))
          ? [...modelConsent, 'personallyIdentifyingInfo']
          : modelConsent,
      )
      await request('config', { config: { ...draft, webdav: snap.config.webdav } })
      if (testId) {
        const result = await request('test', { id: testId })
        notice(`${result.provider} 连接成功`)
      } else notice('已保存')
    } catch (error) {
      notice(speakableError(error))
    } finally {
      setBusy(false)
      setTesting('')
      await refresh()
    }
  }
  const hosted = providers.find((provider) => provider.dialect === 'readweave')
  return (
    <>
      {READWEAVE_SERVICE && !hosted && (
        <Section
          title="内置 AI 服务"
          description="不用注册，也不用填密钥。每天有免费额度，用完自动换回本机改写。"
        >
          <button class="primary" onClick={() => add(['织读服务', 'readweave', READWEAVE_SERVICE])}>
            使用内置服务
          </button>
          <p class="footnote">点了之后请在下面保存。只有打开「让 AI 改写网页」以后，网页文字才会发出去。</p>
        </Section>
      )}
      <Section
        title="模型服务"
        description="不连接也能自动改写、查词和复习。连接以后，改写更自然，还能讲解和批改。只支持 HTTPS。"
      >
        <div class="stack-tight">
          <p>{providers.length ? '再加一个' : '选择你有账号的服务'}</p>
          <div class="row gap-s">
            {services.map((service) => (
              <button class="choice" onClick={() => add(service)}>
                {service[0]}
              </button>
            ))}
            <button class="choice" onClick={() => add(['织读服务', 'readweave', 'https://'])}>
              自己部署的织读服务
            </button>
            <button class="choice" onClick={() => add(['自定义服务', 'openai', 'https://'])}>
              <Plus size={13} /> 其他兼容接口
            </button>
          </div>
        </div>
        <p class="footnote">
          密钥只存在这台设备的浏览器里，不会进入备份，但也没有加密。请用单独的、设了额度上限的密钥。有多个服务时，前一个失败会自动换下一个。
        </p>
        {providers.map((provider, index) => {
          const usage = snap.config.usage[provider.id]
          return (
            <div class="provider stack" key={provider.id}>
              <div class="spread">
                <h3>{provider.name}</h3>
                <button
                  class="icon"
                  title="移除这个服务"
                  aria-label={`移除 ${provider.name}`}
                  onClick={() => setProviders(providers.filter((item) => item.id !== provider.id))}
                >
                  <Trash2 size={16} />
                </button>
              </div>
              <Toggle
                label="启用"
                value={provider.enabled}
                onChange={(enabled) => patch(index, { enabled })}
              />
              <div class="form-grid">
                <label>
                  服务名称
                  <input
                    maxLength={70}
                    value={provider.name}
                    onInput={(event) => patch(index, { name: event.currentTarget.value })}
                  />
                </label>
                <label>
                  接口协议
                  <select
                    value={provider.dialect}
                    onChange={(event) => {
                      const dialect = event.currentTarget.value as Provider['dialect']
                      patch(
                        index,
                        dialect === 'readweave'
                          ? { dialect, model: 'readweave', key: crypto.randomUUID() }
                          : { dialect, key: provider.dialect === 'readweave' ? '' : provider.key },
                      )
                    }}
                  >
                    {protocols.map(([id, label]) => (
                      <option value={id}>{label}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                接口地址
                <input
                  type="url"
                  spellcheck={false}
                  value={provider.url}
                  onInput={(event) => {
                    const url = event.currentTarget.value.trim()
                    patch(index, {
                      url,
                      ...(url !== provider.url && provider.dialect !== 'readweave' ? { key: '' } : {}),
                    })
                  }}
                />
              </label>
              <div class="form-grid" hidden={provider.dialect === 'readweave'}>
                <label>
                  模型 ID
                  <input
                    value={provider.model}
                    placeholder="从服务商的模型列表里复制"
                    onInput={(event) => patch(index, { model: event.currentTarget.value.trim() })}
                  />
                </label>
                <label>
                  API Key
                  <input
                    type="password"
                    autoComplete="off"
                    spellcheck={false}
                    value={provider.key}
                    onInput={(event) => patch(index, { key: event.currentTarget.value.trim() })}
                  />
                </label>
              </div>
              <div class="row gap-s" role="group" aria-label="用来做什么">
                {Object.entries(taskLabels).map(([key, label]) => {
                  const task = key as Task
                  return (
                    <button
                      aria-pressed={provider.tasks.includes(task)}
                      class={'choice ' + (provider.tasks.includes(task) ? 'selected' : '')}
                      onClick={() =>
                        patch(index, {
                          tasks: provider.tasks.includes(task)
                            ? provider.tasks.filter((value) => value !== task)
                            : [...provider.tasks, task],
                        })
                      }
                    >
                      {provider.tasks.includes(task) && <Check size={13} />}
                      {label}
                    </button>
                  )
                })}
              </div>
              <details>
                <summary>参数和用量</summary>
                <div class="form-grid">
                  {(
                    [
                      ['temperature', '随机度', 0, 1, 0.1],
                      ['timeout', '超时（秒）', 5, 60, 1],
                      ['maxTokens', '输出上限（token）', 256, 16000, 1],
                    ] as const
                  ).map(([key, label, min, max, step]) => (
                    <label>
                      {label}
                      <input
                        type="number"
                        min={min}
                        max={max}
                        step={step}
                        value={provider[key]}
                        onChange={(event) =>
                          patch(index, {
                            [key]: Math.min(max, Math.max(min, Number(event.currentTarget.value))),
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
                <small>
                  请求过 {usage?.requests || 0} 次，失败 {usage?.failed || 0} 次，共用 {usage?.tokens || 0}{' '}
                  token
                </small>
              </details>
              <button class="subtle" disabled={busy} onClick={() => save(provider.id)}>
                {testing === provider.id ? '正在测试…' : '保存并测试连接'}
              </button>
            </div>
          )
        })}
        {providers.length > 0 && (
          <>
            <h3>优先用哪个</h3>
            <div class="form-grid">
              {Object.entries(taskLabels).map(([key, label]) => (
                <label>
                  {label}
                  <select
                    value={draft.routes[key as Task] || ''}
                    onChange={(event) =>
                      setDraft({ ...draft, routes: { ...draft.routes, [key]: event.currentTarget.value } })
                    }
                  >
                    <option value="">按列表顺序</option>
                    {providers
                      .filter((provider) => provider.enabled && provider.tasks.includes(key as Task))
                      .map((provider) => (
                        <option value={provider.id}>{provider.name}</option>
                      ))}
                  </select>
                </label>
              ))}
            </div>
          </>
        )}
        {(providers.length > 0 || snap.config.providers.length > 0) && (
          <button class="primary" disabled={busy} onClick={() => save()}>
            保存
          </button>
        )}
      </Section>
      <Section title="什么时候发送">
        <Toggle
          label="自动改写正文"
          sub="在开启了织读的网页和阅读器里，把合适的段落、学习偏好和待复习的词发给改写服务。「原文高亮」打开时，网页不会发送。"
          value={snap.data.profile.remotePages}
          onChange={async (remotePages) => {
            if (
              !remotePages ||
              (await confirm({
                title: '允许自动发送正文？',
                body: '你开启织读的网页，正文段落会发给已启用的改写服务。疑似含个人信息的段落会跳过，但不能保证全部识别出来。',
                action: '允许',
              }))
            )
              void profile({ remotePages })
            else void refresh()
          }}
        />
        <Toggle
          label="老师记住对话"
          sub="在本机保留最近 80 条，提问时带上最近 8 条和容易错的词。"
          value={snap.data.profile.coachMemory}
          onChange={(coachMemory) => profile({ coachMemory })}
        />
      </Section>
    </>
  )
}
function Privacy() {
  const { snap, profile, run, notice, confirm } = useStore(),
    prefs = snap.data.profile
  const [sites, setSites] = useState(prefs.excluded.join('\n')),
    [local, setLocal] = useState(prefs.localOnly.join('\n'))
  const [grants, setGrants] = useState<string[]>([])
  async function getGrants() {
    setGrants((await chrome.permissions.getAll()).origins || [])
  }
  useEffect(() => {
    void getGrants()
  }, [])
  function save(field: 'excluded' | 'localOnly', text: string) {
    try {
      const domains = text
        .split(/[\s,，]+/)
        .filter(Boolean)
        .map((value) => new URL(/^https?:/.test(value) ? value : 'https://' + value).hostname)
      void profile({ [field]: [...new Set(domains)] })
    } catch {
      notice('请检查域名，每行填写一个，例如 example.com')
    }
  }
  return (
    <>
      <Section
        title="记录什么"
        description="平时只记查过的词、它所在的句子、网站名和每日总量。整篇文章只有点了收藏才会保存。无痕窗口里不记录。"
      >
        <Toggle
          label="隐私模式"
          sub="不记录学习，也不联网。已有的记录会保留，查词照常可用。"
          value={prefs.privateMode}
          onChange={(privateMode) => profile({ privateMode })}
        />
        <label>
          这些网站永远不处理（包括子域名）
          <textarea
            rows={5}
            placeholder={'bank.example\nmail.example'}
            value={sites}
            onInput={(event) => setSites(event.currentTarget.value)}
          />
        </label>
        <button class="subtle" onClick={() => save('excluded', sites)}>
          保存
        </button>
        <label>
          这些网站照样变，但文字只留在本机
          <textarea
            rows={3}
            placeholder={'oa.company.example'}
            value={local}
            onInput={(event) => setLocal(event.currentTarget.value)}
          />
        </label>
        <p class="footnote">常见的邮箱、聊天、银行、支付和医疗网站已经自动这样处理，不用再填。</p>
        <button class="subtle" onClick={() => save('localOnly', local)}>
          保存
        </button>
      </Section>
      <Section title="网站权限" description="浏览器授予的访问权限，可以逐个收回。">
        {!grants.length && <p class="muted">目前没有长期权限，只在你点开时处理当前页面。</p>}
        {grants.map((origin) => (
          <div class="spread stat-row">
            <span class="break">{origin}</span>
            <button
              class="link"
              onClick={async () => {
                try {
                  await chrome.permissions.remove({ origins: [origin] })
                  await getGrants()
                  notice('已收回')
                } catch (error) {
                  notice(speakableError(error))
                }
              }}
            >
              收回
            </button>
          </div>
        ))}
        <button class="outline" onClick={() => run(request('disableAll'), '所有网页都已关闭并还原')}>
          关闭所有网页上的织读
        </button>
      </Section>
      <Section title="区域和纠正" description="你排除过的区域、手动加入的区域和改过的译文。">
        <p>
          区域{' '}
          {Object.values(snap.data.included).flat().length + Object.values(snap.data.blocked).flat().length}{' '}
          条，纠正 {Object.keys(snap.data.corrections).length} 条
        </p>
        <button
          class="outline"
          onClick={async () => {
            if (
              await confirm({
                title: '清空区域和纠正？',
                body: '选过的区域和改过的译文会全部删除。收藏和复习记录不变。',
                action: '清空',
                danger: true,
              })
            )
              void run(request('clearRules'), '已清空')
          }}
        >
          清空
        </button>
      </Section>
      <Section
        title="删除全部数据"
        description="学习记录、文章、对话、密钥、同步设置和网站权限都会删除。远端的备份文件不受影响。"
      >
        <button
          class="danger"
          onClick={async () => {
            if (
              await confirm({
                title: '删除全部数据？',
                body: '删除后不能恢复。需要保留的话，请先到「数据与备份」导出一份。',
                action: '全部删除',
                danger: true,
                typed: '删除',
              })
            ) {
              await run(request('reset'), '已全部删除')
              location.reload()
            }
          }}
        >
          删除全部数据
        </button>
      </Section>
    </>
  )
}
function Migration() {
  const { snap, run, notice, refresh, confirm } = useStore(),
    [backup, setBackup] = useState<Data>(),
    [rows, setRows] = useState<string[][]>(),
    [dav, setDav] = useState(snap.config.webdav),
    [busy, setBusy] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  async function load(file: File) {
    try {
      const incoming = await readFile(file)
      if (incoming.backup) setBackup(restore(incoming.backup))
      else if (incoming.rows && incoming.rows.length <= 60000) setRows(incoming.rows)
      else throw Error('最多一次导入 60000 行')
    } catch (error) {
      notice(speakableError(error))
    }
  }
  async function sync(mode: 'push' | 'pull' | 'save') {
    if (
      mode === 'push' &&
      !(await confirm({
        title: '上传备份？',
        body: '会覆盖远端的同名文件。备份里没有密钥。',
        action: '上传',
      }))
    )
      return
    setBusy(true)
    try {
      if (dav.url) await requestOrigins([serverOrigin(dav.url)], storageConsent)
      if (!dav.url && mode !== 'save') throw Error('请填写 HTTPS WebDAV 文件地址')
      await request('config', { config: { ...snap.config, webdav: dav } })
      if (mode !== 'save') {
        const result = await request('sync', { mode })
        if (mode === 'pull') setBackup(result)
        else notice('备份已上传')
      } else notice('已保存')
      await refresh()
    } catch (error) {
      notice(speakableError(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Section title="导出" description="完整备份包含全部记录。其他格式只有收藏的表达，方便放进表格或 Anki。">
        <div class="row">
          {[
            ['json', '完整备份'],
            ['csv', 'CSV'],
            ['xlsx', 'Excel'],
            ['tsv', 'Anki'],
          ].map(([format, label]) => (
            <button class="outline" onClick={() => exportData(snap.data, format)}>
              <Download size={15} />
              {label}
            </button>
          ))}
        </div>
        <p class="footnote">
          Anki 导入时，把前两列对应到卡片的正面和背面。备份里会有你读过的句子，请妥善保管。
        </p>
      </Section>
      <Section
        title="导入"
        description="词表支持 XLSX、CSV、TSV、TXT，按「表达、释义、例句、笔记、类型、词义」的顺序读取，不会覆盖已有的。完整备份也从这里恢复。"
      >
        <input
          hidden
          ref={picker}
          type="file"
          accept=".json,.csv,.tsv,.txt,.xlsx"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            if (file) void load(file)
            event.currentTarget.value = ''
          }}
        />
        <button class="primary" onClick={() => picker.current?.click()}>
          <Upload size={15} />
          选择文件
        </button>
        {snap.rescue && (
          <div class="hint">
            <p>
              {new Date(snap.rescue).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })}{' '}
              恢复过一次备份，恢复前的记录还留着。
            </p>
            <button
              class="link"
              onClick={async () => {
                if (
                  await confirm({
                    title: '换回恢复前的记录？',
                    body: '现在的记录会和它对调，之后还能再换回来。',
                    action: '换回来',
                  })
                )
                  void run(request('restore', { rescue: true }), '已换回')
              }}
            >
              换回恢复前的记录
            </button>
          </div>
        )}
      </Section>
      <Section
        title="在别的设备上用"
        description="把备份放到自己的 WebDAV 网盘，另一台设备填同样的地址就能拉取。只在你点的时候传，文件本身没有加密。"
      >
        <label>
          文件地址
          <input
            type="url"
            placeholder="https://cloud.example.com/dav/readweave.json"
            value={dav.url}
            onInput={(event) => setDav({ ...dav, url: event.currentTarget.value.trim(), password: '' })}
          />
        </label>
        <div class="form-grid">
          <label>
            账号
            <input
              autoComplete="off"
              value={dav.user}
              onInput={(event) => setDav({ ...dav, user: event.currentTarget.value })}
            />
          </label>
          <label>
            应用密码
            <input
              type="password"
              autoComplete="off"
              value={dav.password}
              onInput={(event) => setDav({ ...dav, password: event.currentTarget.value })}
            />
          </label>
        </div>
        <div class="row">
          <button class="outline" disabled={busy} onClick={() => sync('save')}>
            保存
          </button>
          <button class="subtle" disabled={busy} onClick={() => sync('push')}>
            上传备份
          </button>
          <button class="subtle" disabled={busy} onClick={() => sync('pull')}>
            拉取备份
          </button>
        </div>
        {snap.lastSync && <small>上次上传：{new Date(snap.lastSync).toLocaleString()}</small>}
      </Section>
      {backup && (
        <Dialog title="恢复这份备份？" onClose={() => setBackup(undefined)}>
          <p>
            里面有 {Object.keys(backup.cards).length} 个词、{Object.keys(backup.articles).length} 篇文章和{' '}
            {Object.keys(backup.days).length} 天的记录。
          </p>
          <p class="warn">会替换现在的全部学习记录。现在的记录会留一份底，之后可以换回来。</p>
          <div class="row">
            <button class="outline" onClick={() => exportData(snap.data, 'json')}>
              先导出现在的
            </button>
            <button
              class="danger"
              onClick={async () => {
                if (await run(request('restore', { data: backup }), '已恢复备份')) setBackup(undefined)
              }}
            >
              恢复
            </button>
          </div>
        </Dialog>
      )}
      {rows && (
        <Dialog title="导入词表" onClose={() => setRows(undefined)}>
          <p>共 {rows.length} 行。空行和已有的表达会跳过。</p>
          {rows.slice(0, 4).map((row) => (
            <p class="quote">{row.slice(0, 3).join(' · ').slice(0, 200)}</p>
          ))}
          <button
            class="primary"
            onClick={async () => {
              const result = await run(request('import', { rows }))
              if (result) {
                setRows(undefined)
                notice(`新增 ${result.added} 条，跳过 ${result.skipped} 行`)
              }
            }}
          >
            导入
          </button>
        </Dialog>
      )}
    </>
  )
}
