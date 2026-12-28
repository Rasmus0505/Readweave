import { useEffect, useRef, useState } from 'preact/hooks'
import { ArrowDown, ArrowRight, ArrowUp, Check, Download, Plus, Trash2, Upload } from 'lucide-preact'
import { request, requestOrigins, speakableError } from './bridge.ts'
import {
  goals,
  levelDefaults,
  levels,
  type Config,
  type Data,
  type Provider,
  type Task,
  type Voice,
} from './model.ts'
import { modelConsent, serverOrigin, storageConsent } from './remote.ts'
import { voices } from './speech.ts'
import { restore } from './backup.ts'
import { exportData, readFile } from './exchange.ts'
import {
  Dialog,
  Empty,
  LevelPicker,
  Meter,
  PageTitle,
  percent,
  Play,
  Section,
  Toggle,
  useStore,
} from './ui.tsx'

const panels = [
  ['reading', '阅读与目标'],
  ['voice', '语音与伴读'],
  ['models', '远程模型'],
  ['privacy', '隐私与网站'],
  ['data', '数据与迁移'],
]
export function Settings({ part = 'reading' }: { part?: string }) {
  const { go } = useStore()
  return (
    <>
      <PageTitle caption="PREFERENCES / 本机优先" title="阅读偏好" />
      <div class="settings-tabs">
        {panels.map(([key, label]) => (
          <button class={part === key ? 'selected' : ''} onClick={() => go('settings/' + key)}>
            {label}
          </button>
        ))}
      </div>
      <div class="settings-wrap stack">
        {part === 'reading' ? (
          <ReadingPrefs />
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
function ReadingPrefs() {
  const { snap, go, profile } = useStore(),
    prefs = snap.data.profile
  const [selected, setSelected] = useState(prefs.goals),
    [aim, setAim] = useState(prefs.aim),
    [interests, setInterests] = useState(prefs.interests.join('、'))
  const [start, setStart] = useState(prefs.level)
  function move(index: number, delta: number) {
    const next = [...selected]
    ;[next[index], next[index + delta]] = [next[index + delta], next[index]]
    setSelected(next)
  }
  return (
    <>
      <Section
        title="阅读起点"
        description="手动选择后，五项阅读偏好会从这个起点重新校准。不会清空已学表达。"
        action={
          <button class="link" onClick={() => go('assessment')}>
            快速自测 <ArrowRight size={15} />
          </button>
        }
      >
        <LevelPicker value={start} onPick={setStart} />
        <button class="subtle" onClick={() => profile({ ...levelDefaults(start), initialized: true })}>
          采用 {levels[start]} 起点
        </button>
        <div class="preference-grid">
          {[
            ['英文占比', prefs.languageShare],
            ['词频范围', prefs.lexical / 50000],
            ['句法复杂度', prefs.syntax],
            ['表达完整性', prefs.span],
            ['辅助强度', prefs.aid],
          ].map(([label, value]) => (
            <div>
              <div class="spread">
                <span>{label}</span>
                <b>{label === '词频范围' ? `~${prefs.lexical}` : percent(Number(value))}</b>
              </div>
              <Meter value={Number(value)} />
            </div>
          ))}
        </div>
        <p class="footnote">这些是自适应系统的内部偏好，不是标准化词汇量或语言能力分数。</p>
      </Section>
      <Section
        title="你为什么学英语？"
        description="可多选。排在前面的目标更优先，具体目标会用于远程教学上下文。"
      >
        <div class="row tags">
          {goals.map((goal) => (
            <button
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
        {selected.map((goal, index) => (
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
          保存学习目标
        </button>
      </Section>
      <Section title="阅读节奏">
        <Toggle
          label="自然复现"
          sub="优先使用到期表达，不为复习刻意改变事实。"
          value={prefs.autoReview}
          onChange={(autoReview) => profile({ autoReview })}
        />
        <Toggle
          label="可跳过的微型复习"
          sub="长时间阅读接近页面末尾时，偶尔提供一个复习机会。"
          value={prefs.checks}
          onChange={(checks) => profile({ checks })}
        />
        <Toggle
          label="处理菜单和界面文字"
          sub="只在已开启辅助的网页中运行；表单、输入区和代码始终排除。"
          value={prefs.interfaceText}
          onChange={(interfaceText) => profile({ interfaceText })}
        />
        <Toggle label="成长里程碑" value={prefs.rewards} onChange={(rewards) => profile({ rewards })} />
      </Section>
    </>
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
  const patch = (values: Partial<Voice>) => setDraft({ ...draft, ...values })
  return (
    <>
      <Section title="听见你正在读的英语" description="发音默认静音。点击扬声器始终可以手动朗读。">
        <Toggle label="点击查词时发音" value={draft.lookup} onChange={(lookup) => patch({ lookup })} />
        <Toggle
          label="悬浮停留时发音"
          sub="指向英语单词约三分之一秒后播放。"
          value={draft.hover}
          onChange={(hover) => patch({ hover })}
        />
        <Toggle
          label="开启阅读时自动伴读"
          sub="浏览器可能要求先与网页交互。"
          value={draft.autoRead}
          onChange={(autoRead) => patch({ autoRead })}
        />
        <Toggle
          label="自适应听力"
          sub="伴读时按水平调整语速、重复次数与停顿。"
          value={draft.adaptive}
          onChange={(adaptive) => patch({ adaptive })}
        />
        <Toggle
          label="影子跟读"
          sub="每句播放后额外预留复述时间。"
          value={draft.shadow}
          onChange={(shadow) => patch({ shadow })}
        />
        <Toggle
          label="包含系统在线音色"
          sub="这些声音可能把朗读内容交给系统语音服务。默认只用本机音色。"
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
            没有检测到专用英语音色。会尝试用系统中文音色朗读英语，口音可能不准确。建议在 Windows「设置 →
            时间和语言 → 语音」中添加英语音色。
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
          <button class="primary" onClick={() => profile({ voice: draft })}>
            保存语音偏好
          </button>
          <Play text="Read a little more each day." voice={draft} label="试听" />
        </div>
      </Section>
    </>
  )
}
const taskLabels: Record<Task, string> = {
  rewrite: '网页改写',
  explain: '查词查句',
  coach: '英语老师',
  practice: '补充材料',
  speech: '发音评估',
}
const protocols = [
  ['openai', 'OpenAI 兼容', 'https://api.openai.com/v1'],
  ['anthropic', 'Anthropic', 'https://api.anthropic.com/v1'],
  ['gemini', 'Gemini', 'https://generativelanguage.googleapis.com/v1beta'],
]
function Models() {
  const { snap, notice, profile, refresh } = useStore()
  const [draft, setDraft] = useState<Config>(() => structuredClone(snap.config)),
    [busy, setBusy] = useState(false),
    [testing, setTesting] = useState('')
  const providers = draft.providers
  const setProviders = (providers: Provider[]) => setDraft({ ...draft, providers })
  const add = () =>
    setProviders([
      ...providers,
      {
        id: crypto.randomUUID(),
        name: `远程服务 ${providers.length + 1}`,
        url: protocols[0][2],
        model: '',
        key: '',
        tasks: ['rewrite', 'coach', 'explain', 'practice'],
        dialect: 'openai',
        enabled: true,
        maxTokens: 2000,
        temperature: 0.3,
        timeout: 25,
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
        notice(`连接成功：${result.provider}`)
      } else notice('已保存远程服务与任务优先级')
    } catch (error) {
      notice(speakableError(error))
    } finally {
      setBusy(false)
      setTesting('')
      await refresh()
    }
  }
  return (
    <>
      <Section
        title="远程模型与用量"
        description="无需配置即可使用本地词典与规则。仅接受 HTTPS 远程服务，不安装或调用本地模型。统一服务可填写自己的兼容网关。"
        action={
          <button class="primary" onClick={add}>
            <Plus size={15} />
            添加服务
          </button>
        }
      >
        <div class="hint">
          密钥仅保存在这台设备的扩展存储中，不进入学习备份。并非加密保险箱。请使用有限额的专用密钥。服务失败会按顺序尝试其他已启用且勾选该任务的服务。
        </div>
        {!providers.length && (
          <Empty
            title="目前只使用离线能力"
            info="本地支持查词、词频高亮、有限的短语替换、复习和基础评估。开放式改写与个人老师需要远程模型。"
          />
        )}
        {providers.map((provider, index) => {
          const usage = snap.config.usage[provider.id]
          return (
            <div class="provider stack" key={provider.id}>
              <div class="spread">
                <h3>
                  {index + 1} · {provider.name}
                </h3>
                <button
                  class="icon"
                  title="删除此服务"
                  onClick={() => setProviders(providers.filter((item) => item.id !== provider.id))}
                >
                  <Trash2 size={16} />
                </button>
              </div>
              <Toggle
                label="启用此服务"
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
                      patch(index, {
                        dialect,
                        url: protocols.find((protocol) => protocol[0] === dialect)![2],
                        key: '',
                      })
                    }}
                  >
                    {protocols.map(([id, label]) => (
                      <option value={id}>{label}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                接口基础地址
                <input
                  type="url"
                  spellcheck={false}
                  value={provider.url}
                  onInput={(event) => {
                    const url = event.currentTarget.value.trim()
                    patch(index, { url, ...(url !== provider.url ? { key: '' } : {}) })
                  }}
                />
              </label>
              <div class="form-grid">
                <label>
                  模型 ID
                  <input
                    value={provider.model}
                    placeholder="按服务商提供的名称填写"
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
              <div class="row tags">
                {Object.entries(taskLabels).map(([key, label]) => {
                  const task = key as Task
                  return (
                    <button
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
                <summary>高级参数与请求统计</summary>
                <div class="form-grid">
                  {(
                    [
                      ['temperature', '随机度', 0, 1, 0.1],
                      ['timeout', '超时（秒）', 5, 60, 1],
                      ['maxTokens', '输出上限（token）', 256, 8192, 1],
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
                  已尝试 {usage?.requests || 0} 次 · 失败 {usage?.failed || 0} 次 · 服务报告{' '}
                  {usage?.tokens || 0} tokens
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
            <h3>各任务首选服务</h3>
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
            授权并保存模型设置
          </button>
        )}
      </Section>
      <Section title="页面内容发送规则">
        <Toggle
          label="自动发送可阅读片段以改写"
          sub="仅在手动开启的普通页面和阅读器中发送有资格的片段、学习偏好和待复习表达。不开启时，只有明确点击 AI 功能才会请求服务。"
          value={snap.data.profile.remotePages}
          onChange={(remotePages) => {
            if (
              !remotePages ||
              confirm('允许向已启用的改写服务及其候补服务发送正文片段？网页识别无法保证过滤所有个人信息。')
            )
              void profile({ remotePages })
          }}
        />
        <Toggle
          label="老师记住近期学习"
          sub="在本机保留最近 80 条对话，提问时附带最近 8 条与薄弱表达。"
          value={snap.data.profile.coachMemory}
          onChange={(coachMemory) => profile({ coachMemory })}
        />
      </Section>
    </>
  )
}
function Privacy() {
  const { snap, profile, run, notice } = useStore(),
    prefs = snap.data.profile
  const [sites, setSites] = useState(prefs.excluded.join('\n'))
  const [grants, setGrants] = useState<string[]>([])
  async function getGrants() {
    setGrants((await chrome.permissions.getAll()).origins || [])
  }
  useEffect(() => {
    void getGrants()
  }, [])
  function save() {
    try {
      const domains = sites
        .split(/[\s,，]+/)
        .filter(Boolean)
        .map((value) => new URL(/^https?:/.test(value) ? value : 'https://' + value).hostname)
      void profile({ excluded: [...new Set(domains)] })
    } catch {
      notice('请检查域名，每行填写一个，例如 example.com')
    }
  }
  return (
    <>
      <Section
        title="控制留下的内容"
        description="默认只记录查词和学习所需的短上下文、来源主机和汇总。完整文章只在点击收藏时长期保存。浏览器无痕标签自动限制记录。"
      >
        <Toggle
          label="隐私模式"
          sub="暂停学习写入、网页上传和远程教学。保留原有记录，词典仍可用。"
          value={prefs.privateMode}
          onChange={(privateMode) => profile({ privateMode })}
        />
        <label>
          始终排除这些网站及其子域名
          <textarea
            rows={5}
            placeholder={'bank.example\nmail.example'}
            value={sites}
            onInput={(event) => setSites(event.currentTarget.value)}
          />
        </label>
        <button class="subtle" onClick={save}>
          保存排除列表
        </button>
        <p class="footnote">站点范围与浏览器授权是两件事。关闭辅助会还原页面；浏览器授权可在下方单独撤回。</p>
      </Section>
      <Section title="授权和区域记忆">
        <button class="outline" onClick={() => run(request('disableAll'), '已关闭所有页面并取消持续开启')}>
          关闭全部网页辅助并取消持续开启
        </button>
        {grants.map((origin) => (
          <div class="spread stat-row">
            <span class="break">{origin}</span>
            <button
              class="link"
              onClick={async () => {
                try {
                  await chrome.permissions.remove({ origins: [origin] })
                  await getGrants()
                  notice('已撤销浏览器授权')
                } catch (error) {
                  notice(speakableError(error))
                }
              }}
            >
              撤销
            </button>
          </div>
        ))}
        <p>
          区域规则{' '}
          {Object.values(snap.data.included).flat().length + Object.values(snap.data.blocked).flat().length}{' '}
          条 · 个人纠正 {Object.keys(snap.data.corrections).length} 条
        </p>
        <button
          class="outline"
          onClick={() => {
            if (confirm('清空区域选择和个人纠正？收藏和练习记录仍保留。'))
              void run(request('clearRules'), '已清除规则，新页面使用默认处理方式')
          }}
        >
          清除区域与纠错规则
        </button>
      </Section>
      <Section title="删除本机数据">
        <p>包括学习历史、文章、老师对话、接口密钥、同步配置及网站权限，不会操作远端备份。</p>
        <button
          class="danger"
          onClick={async () => {
            if (prompt('不可撤销。请输入「删除」确认彻底清空本机织读数据。') === '删除') {
              await run(request('reset'), '本地数据已删除')
              location.reload()
            }
          }}
        >
          彻底清空本机织读数据
        </button>
      </Section>
    </>
  )
}
function Migration() {
  const { snap, run, notice, refresh } = useStore(),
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
    if (mode === 'push' && !confirm('将学习备份上传到你填写的地址并覆盖同名远端文件？不包含密钥。')) return
    setBusy(true)
    try {
      if (dav.url) await requestOrigins([serverOrigin(dav.url)], storageConsent)
      if (!dav.url && mode !== 'save') throw Error('请填写 HTTPS WebDAV 文件地址')
      await request('config', { config: { ...snap.config, webdav: dav } })
      if (mode !== 'save') {
        const result = await request('sync', { mode })
        if (mode === 'pull') setBackup(result)
        else notice('备份已上传')
      } else notice('同步设置已保存在本机')
      await refresh()
    } catch (error) {
      notice(speakableError(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Section
        title="带走你的学习记录"
        description="JSON 是全量备份；其他格式只导出收藏的表达、释义、原句、笔记、类型和词义标签。文件可能包含阅读上下文，请妥善保管。"
      >
        <div class="row">
          {[
            ['json', '完整 JSON'],
            ['csv', 'CSV'],
            ['xlsx', 'Excel'],
            ['tsv', 'Anki 文本'],
          ].map(([format, label]) => (
            <button class="outline" onClick={() => exportData(snap.data, format)}>
              <Download size={15} />
              {label}
            </button>
          ))}
        </div>
        <p class="footnote">
          Anki 使用 UTF-8 制表符文本。导入时把前两列映射为正面和背面，其他列可绑定自定义字段。不读取 APKG。
        </p>
        <h3>导入词表或恢复备份</h3>
        <p>
          表格按列顺序读取：表达、释义、例句、笔记、类型、词义。支持首张 XLSX 表、CSV、TSV、TXT 和
          JSON。普通词表仅合并，不覆盖已有卡片。
        </p>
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
          选择导入文件
        </button>
      </Section>
      <Section
        title="跨设备 · 自托管 WebDAV"
        description="在另一台设备填写相同文件地址即可手动拉取。不会自动上传、静默合并或清除远程内容。请使用受信任的 HTTPS 私有存储；文件不是端到端加密的。"
      >
        <label>
          远端 JSON 文件地址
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
            专用密码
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
            保存配置
          </button>
          <button class="subtle" disabled={busy} onClick={() => sync('push')}>
            上传备份
          </button>
          <button class="subtle" disabled={busy} onClick={() => sync('pull')}>
            拉取并预览
          </button>
        </div>
        {snap.lastSync && <small>上次上传 {new Date(snap.lastSync).toLocaleString()}</small>}
      </Section>
      {backup && (
        <Dialog title="确认恢复完整备份" onClose={() => setBackup(undefined)}>
          <p>
            将恢复 {Object.keys(backup.cards).length} 条词条记录、{Object.keys(backup.articles).length}{' '}
            篇文章和 {Object.keys(backup.days).length} 天统计。
          </p>
          <p class="warn">替换当前学习数据。不会导入密钥或自动开启网页上传。建议先下载现有备份。</p>
          <div class="row">
            <button class="outline" onClick={() => exportData(snap.data, 'json')}>
              先备份当前数据
            </button>
            <button
              class="danger"
              onClick={async () => {
                if (await run(request('restore', { data: backup }), '已恢复备份')) setBackup(undefined)
              }}
            >
              确认替换
            </button>
          </div>
        </Dialog>
      )}
      {rows && (
        <Dialog title="合并词表" onClose={() => setRows(undefined)}>
          <p>共读取 {rows.length} 行（包含表头）。将跳过空行和重复表达。</p>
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
            确认合并
          </button>
        </Dialog>
      )}
    </>
  )
}
