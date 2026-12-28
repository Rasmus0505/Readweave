import { useState } from 'preact/hooks'
import {
  ArrowRight,
  ArrowUpRight,
  BookMarked,
  BookOpen,
  Check,
  ChevronRight,
  CircleCheck,
  Clock3,
  GraduationCap,
  Headphones,
  Highlighter,
  Languages,
  Leaf,
  NotebookPen,
} from 'lucide-preact'
import {
  dayKey,
  dayMs,
  emptyDay,
  levelDefaults,
  levels,
  nextPractice,
  retention,
  skillNames,
  summary,
  type Skill,
} from './model.ts'
import { Dialog, fmt, Lookup, Meter, PageTitle, percent, Section, useStore, when } from './ui.tsx'

function Landscape() {
  return (
    <svg class="landscape" aria-hidden="true" viewBox="0 0 430 270" fill="none">
      <defs>
        <linearGradient id="sky" x1="165" y1="0" x2="326" y2="262" gradientUnits="userSpaceOnUse">
          <stop stop-color="#CFE8D6" stop-opacity=".1" />
          <stop offset="1" stop-color="#BFDCC0" />
        </linearGradient>
        <linearGradient id="pagepaper" x1="0" y1="0" x2="0" y2="1">
          <stop stop-color="#fffef5" />
          <stop offset="1" stop-color="#ecefce" />
        </linearGradient>
      </defs>
      <circle cx="255" cy="135" r="124" fill="url(#sky)" />
      <circle cx="288" cy="74" r="37" fill="#FADB8F" />
      <path d="M85 177 Q121 125 161 132T235 118Q285 81 324 116T432 97V252H94Z" fill="#B5D4B7" />
      <path d="M64 217Q123 162 195 173T318 153Q369 127 436 163V268H64Z" fill="#709F82" />
      <path d="M54 242Q120 188 208 218Q283 243 360 184Q389 164 432 172V273H54Z" fill="#356F5C" />
      <g fill="#255746">
        <path d="M339 212l23-107 24 107Z" />
        <path d="M313 207l18-77 19 77Z" />
        <path d="M367 204l22-76 20 76Z" />
        <path d="M91 217l19-73 17 73Z" />
      </g>
      <path d="M47 244 190 181 347 213 213 277Z" fill="#143e35" />
      <path d="M54 215Q115 211 192 239L322 193 345 210 193 259 54 229Z" fill="#8C995C" />
      <path d="M53 210 184 177 330 197V209L191 251 53 223Z" fill="#F9F3CE" />
      <path d="M38 211Q104 189 155 206 170 210 191 236L205 155Q158 109 93 133Z" fill="url(#pagepaper)" />
      <path d="M191 236Q234 197 337 198L301 124Q251 123 205 155Z" fill="#FFFFF4" />
      <path
        d="M49 215Q130 195 191 240Q256 202 337 202M48 220Q128 202 191 245Q256 210 337 207"
        stroke="#C9C798"
        stroke-width="1.8"
      />
      <path d="M207 155 191 236" stroke="#A3B79B" stroke-width="2" />
      <path
        d="M97 148Q148 135 186 163M89 158Q139 146 177 171M78 179Q128 163 173 191M75 188Q116 175 163 198M221 163Q255 140 291 143M219 171Q255 150 294 152M215 188Q246 167 303 169M213 197Q249 175 309 178"
        stroke="#B5BEA2"
        stroke-linecap="round"
        stroke-width="3"
      />
      <path
        d="M84 169Q119 157 152 170M244 168Q256 161 281 161"
        stroke="#C8EA81"
        stroke-linecap="round"
        stroke-width="7"
      />
      <path d="M195 229 188 258 180 252 171 259 181 224Z" fill="#de7b57" />
      <path
        d="M165 128Q188 94 177 60M174 110Q140 111 142 77 171 81 174 110ZM179 91Q178 61 208 56 209 78 179 91ZM177 69Q152 63 157 35 182 41 177 69Z"
        fill="#2c765a"
        stroke="#2c765a"
        stroke-width="3"
      />
      <path
        d="M222 66Q228 60 236 67Q239 59 249 59M123 57Q133 56 137 64Q143 59 151 61M334 56q8-3 14 4 3-8 12-9"
        stroke="#225847"
        stroke-width="2.3"
        stroke-linecap="round"
      />
    </svg>
  )
}
function Week({ field = 'english' }: { field?: 'english' | 'checks' | 'lookups' }) {
  const { snap } = useStore()
  const days = Array.from({ length: 7 }, (_, index) => {
    const stamp = Date.now() - (6 - index) * dayMs
    const key = dayKey(stamp)
    return {
      key,
      label: index === 6 ? '今天' : new Date(stamp).toLocaleDateString('zh-CN', { weekday: 'short' }),
      value: snap.data.days[key]?.[field] || 0,
    }
  })
  const max = Math.max(1, ...days.map((day) => day.value))
  return (
    <div class="bars">
      {days.map((day, index) => (
        <div class={'bar ' + (index === 6 ? 'today' : '')} title={`${day.key} · ${day.value}`}>
          <span>{fmt(day.value)}</span>
          <div>
            <i style={{ height: `${Math.max(2, (day.value / max) * 100)}%` }} />
          </div>
          <small>{day.label}</small>
        </div>
      ))}
    </div>
  )
}
export function Home() {
  const { snap, go } = useStore(),
    { data } = snap
  const { due, totals, saved } = summary(data),
    today = data.days[dayKey()] || emptyDay()
  const [lookup, setLookup] = useState(false)
  const first = !data.profile.initialized && !totals.english && !saved.length
  const [metric, setMetric] = useState<'english' | 'checks' | 'lookups'>('english')
  const date = new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })
  return (
    <>
      <PageTitle
        caption={date}
        title="今天的阅读"
        action={
          <button class="outline" onClick={() => setLookup(true)}>
            <Languages size={17} />
            查词典
          </button>
        }
      />
      <div class="hero">
        <Landscape />
        <div class="hero-content">
          <div class="eyebrow">
            <Leaf size={14} /> READWEAVE · 每日阅读
          </div>
          <h2>
            {first
              ? '从你想读的内容开始'
              : due.length
                ? `还有 ${due.length} 个表达等你回想`
                : '读一点你感兴趣的英语'}
          </h2>
          <p>
            {first
              ? '用一篇短文试试高亮和原句对照，或打开任意普通网页，点击浏览器里的织读图标。'
              : due.length
                ? '先试着想起它在原句里的意思，再换个场景用一用。'
                : '打开网页手动开启织读。遇到新表达，悬浮看原句，点击查词，划选整句精读。'}
          </p>
          <div class="row">
            <button class="primary" onClick={() => go(due.length ? 'review' : 'reader/sample')}>
              {due.length ? '开始复习' : first ? '试读一篇' : '进入阅读器'} <ArrowRight size={17} />
            </button>
            <button class="link" onClick={() => go(first ? 'assessment' : 'reader')}>
              {first ? '测一下起点' : '我的文章'} <ChevronRight size={15} />
            </button>
          </div>
        </div>
      </div>
      <div class="metrics">
        {[
          [BookOpen, '今日英语接触', fmt(today.english), '词次', 'mint'],
          [Clock3, '活跃阅读', fmt(Math.floor(today.seconds / 60)), '分钟', 'blue'],
          [BookMarked, '已收藏表达', fmt(saved.length), '个', 'sand'],
          [
            CircleCheck,
            '独立检测',
            today.checks ? `${today.passed}/${today.checks}` : '—',
            today.checks ? '正确' : '暂无证据',
            'lilac',
          ],
        ].map(([Icon, title, value, unit, tone]: any) => (
          <div class="metric">
            <div class={'round ' + tone}>
              <Icon size={19} />
            </div>
            <div>
              <small>{title}</small>
              <div>
                <b>{value}</b>
                <small>{unit}</small>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div class="columns">
        <Section
          title="近七天"
          action={
            <select
              aria-label="趋势指标"
              class="tiny"
              value={metric}
              onChange={(event) => setMetric(event.currentTarget.value as typeof metric)}
            >
              <option value="english">英语词次</option>
              <option value="lookups">查词次数</option>
              <option value="checks">独立检测</option>
            </select>
          }
        >
          <Week field={metric} />
          <p class="footnote">按可见片段统计接触量，不等于已经理解或掌握。</p>
        </Section>
        <Section
          title="学习起点"
          action={
            <button class="link" onClick={() => go('settings')}>
              调整 <ChevronRight size={14} />
            </button>
          }
        >
          <div class="profile-summary">
            <div class="stamp">{data.profile.initialized ? levels[data.profile.level].slice(0, 2) : '?'}</div>
            <div>
              <b>{data.profile.initialized ? levels[data.profile.level].slice(5) : '还没选定水平'}</b>
              <small>{data.profile.goals.slice(0, 2).join(' · ') || '自由阅读'}</small>
            </div>
          </div>
          <div class="spread">
            <span>目标英语占比</span>
            <b>{percent(data.profile.languageShare)}</b>
          </div>
          <Meter value={data.profile.languageShare} />
          <p class="footnote">用于中文页面的改写偏好，不是能力分数。</p>
          <button class="subtle wide" onClick={() => go('assessment')}>
            <GraduationCap size={17} />
            {data.profile.initialized ? '重新校准' : '选择水平或快速自测'}
          </button>
        </Section>
      </div>
      <Section
        title="继续学习"
        action={
          <button class="link" onClick={() => go('study')}>
            全部表达 <ArrowUpRight size={15} />
          </button>
        }
      >
        {saved.length ? (
          <div class="list">
            {saved
              .sort((first, second) => second.updated - first.updated)
              .slice(0, 4)
              .map((card) => (
                <button class="list-row" onClick={() => go('study/' + encodeURIComponent(card.id))}>
                  <div>
                    <strong>{card.word}</strong>
                    <small>{card.meaning.split('\n')[0]}</small>
                  </div>
                  <span>
                    {when(card.due)} <ChevronRight size={14} />
                  </span>
                </button>
              ))}
          </div>
        ) : (
          <div class="quick-grid">
            {[
              [Highlighter, '认识网页工具', '了解查词、改写与还原', 'guide'],
              [Headphones, '开始听说训练', '选一句话听辨、跟读', 'listen'],
              [NotebookPen, '导入已有词库', '支持表格和记忆卡片', 'settings/data'],
            ].map(([Icon, title, desc, route]: any) => (
              <button onClick={() => go(route)}>
                <Icon size={21} />
                <div>
                  <b>{title}</b>
                  <small>{desc}</small>
                </div>
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
        )}
      </Section>
      {lookup && (
        <Dialog title="离线词典" onClose={() => setLookup(false)}>
          <Lookup />
        </Dialog>
      )}
    </>
  )
}
export function Growth() {
  const { snap, go } = useStore(),
    { data } = snap
  const { days, totals, strong, saved, due } = summary(data)
  const skillStats = Object.entries(skillNames).map(([key, label]) => {
    const pairs = saved.map((card) => card.skills[key as Skill]).filter(Boolean) as [number, number][]
    return {
      label,
      right: pairs.reduce((sum, pair) => sum + pair[0], 0),
      all: pairs.reduce((sum, pair) => sum + pair[1], 0),
    }
  })
  const topics: Record<string, number> = {}
  for (const [, day] of days)
    for (const [key, value] of Object.entries(day.domains)) topics[key] = (topics[key] || 0) + value
  const checks = totals.checks
  const skills = skillStats
    .filter((item) => item.all >= 3)
    .sort((first, second) => first.right / first.all - second.right / second.all)
  const today = Date.now()
  const plan = nextPractice(data)
  const profile = data.profile,
    baseline = levelDefaults(profile.level)
  const changes = [
    ['目标英语占比', percent(baseline.languageShare), percent(profile.languageShare)],
    ['词频范围', fmt(baseline.lexical), fmt(profile.lexical)],
    ['句法复杂度', percent(baseline.syntax), percent(profile.syntax)],
    ['表达完整性', percent(baseline.span), percent(profile.span)],
    ['辅助强度', percent(baseline.aid), percent(profile.aid)],
  ]
  const last = data.probes.at(-1),
    previous = data.probes.at(-2)
  const recent = days.slice(-7).map(([, day]) => day)
  const before = days.slice(-14, -7).map(([, day]) => day)
  const reliance = (series: typeof recent) => {
    const english = series.reduce((sum, day) => sum + day.english, 0)
    return english >= 100 ? (series.reduce((sum, day) => sum + day.lookups, 0) * 100) / english : null
  }
  const nowRate = reliance(recent),
    priorRate = reliance(before)
  return (
    <>
      <PageTitle
        caption="PROGRESS / 学习证据"
        title="成长记录"
        action={
          <button class="outline" onClick={() => go('assessment')}>
            独立检测 <ArrowRight size={15} />
          </button>
        }
      />
      <div class="metrics">
        {[
          ['累计英语接触', fmt(totals.english) + ' 词次'],
          ['活跃阅读', Math.floor(totals.seconds / 60) + ' 分钟'],
          ['回忆较稳定', strong.length + ' 个'],
          ['独立检测正确率', checks ? percent(totals.passed / checks) : '暂无证据'],
        ].map(([title, value]) => (
          <div class="metric">
            <div>
              <small>{title}</small>
              <b>{value}</b>
            </div>
          </div>
        ))}
      </div>
      <Section
        title="阅读是否越来越独立？"
        description="接触量和真实能力分开记录。独立检测仅计入无提示、可核对的题目，不能替代标准化英语测试。"
      >
        <Week />
        <div class="row gap-l">
          <p>查词 {totals.lookups} 次</p>
          <p>原文核对 {data.quality.verify} 次</p>
          <p>主动反馈没看懂 {data.quality.difficult} 次</p>
          <p>改写问题 {data.quality.wrong} 次</p>
          <p>英文占比 {totals.words ? percent(totals.english / totals.words) : '—'}</p>
        </div>
        <p class="hint">
          {checks
            ? `共 ${checks} 次独立作答，答对 ${totals.passed} 次。${checks < 12 ? '样本仍少，暂不判断进步趋势。' : '可在最近记录中对比不同日期的结果。'}`
            : '还没有独立作答记录。先做不带释义的阅读理解题，建立一个可以复测的起点。'}
        </p>
      </Section>
      <Section
        title="织读怎么为你调整？"
        description={`对比 ${levels[profile.level].slice(0, 2)} 起点和当前偏好。阅读时尽量保留眼前的文字，优先调整后续材料。`}
        action={
          <button class="link" onClick={() => go('settings')}>
            调整起点 <ArrowRight size={15} />
          </button>
        }
      >
        <div class="preference-grid">
          {changes.map(([label, from, to]) => (
            <div class="spread stat-row">
              <span>{label}</span>
              <div class="row gap-s">
                <small>{from}</small>
                <ArrowRight size={14} />
                <b>{to}</b>
              </div>
            </div>
          ))}
        </div>
        <p class="hint">
          你反馈了 {data.quality.easy} 次太容易、{data.quality.difficult}{' '}
          次有点难。读得顺利时会减少提示，反复查词时会多给线索，独立答对比自评更有分量。核对原文和报告错误不降低难度。词频范围是选词用的频率排名，不是词汇量。
        </p>
      </Section>
      <div class="two">
        <Section
          title="不看提示的短篇阅读"
          description="仅统计八题自测。题库有限，复测可能遇到旧题；不能据此认定真实水平或因果。"
        >
          {last ? (
            <>
              <div class="spread">
                <b>
                  {levels[last.band]} · {last.right}/{last.total}
                </b>
                <small>{new Date(last.at).toLocaleDateString()}</small>
              </div>
              <p>
                {previous
                  ? `上次建议起点 ${levels[previous.band].slice(0, 2)}，两次之间接触 ${fmt(Math.max(0, last.reading - previous.reading))} 英语词次。`
                  : '已建立第一次阅读基线，下一次检测后比较。'}
              </p>
            </>
          ) : (
            <p>尚无无提示阅读基线。</p>
          )}
          <p class="hint">
            {nowRate === null
              ? '积累至少 100 个英语词次后再估计查词依赖。'
              : `最近 7 个有记录的日子，每百词查词 ${nowRate.toFixed(1)} 次。${priorRate === null ? '前一个周期的样本还不够。' : `此前为 ${priorRate.toFixed(1)} 次。`} 也要考虑材料难度。`}
          </p>
        </Section>
        <Section
          title="下一次学习"
          description={`优先目标：${plan.topic}${data.profile.aim ? ' · ' + data.profile.aim : ''}`}
        >
          <p>
            按近期阅读量和今天的查词负荷，建议今天接触约 {fmt(plan.quota)} 英语词次。
            {plan.focus.length
              ? '先换语境回忆：' + plan.focus.join('、') + '。'
              : '先选一篇感兴趣的材料，读完再复述主旨。'}
          </p>
          <Meter value={Math.min(1, (data.days[dayKey()]?.english || 0) / plan.quota)} />
          <button
            class="link"
            onClick={() => go(plan.assessment ? 'assessment' : plan.focus.length ? 'review' : 'reader')}
          >
            {plan.assessment ? '做一次独立阅读自测' : plan.focus.length ? '回到复习队列' : '继续沉浸阅读'}{' '}
            <ArrowRight size={15} />
          </button>
        </Section>
      </div>
      <div class="two">
        <Section title="各项练习证据" description="含主动自评，不是客观能力分。">
          {skillStats.map((item) => (
            <div class="skill">
              <div class="spread">
                <span>{item.label}</span>
                <small>{item.all ? `${item.right} / ${item.all} 次通过` : '未检测'}</small>
              </div>
              <Meter value={item.all ? item.right / item.all : 0} />
            </div>
          ))}
          <p class="hint">
            {skills.length
              ? `建议先练${skills[0].label}，再用新语境验证。`
              : '至少完成同类练习 3 次，再判断优先练什么。'}
          </p>
        </Section>
        <div class="stack">
          <Section title="阅读领域" description="按可见片段中的主题词估计。">
            {Object.keys(topics).length ? (
              Object.entries(topics)
                .sort((first, second) => second[1] - first[1])
                .map(([domain, value]) => (
                  <div class="spread stat-row">
                    <span>{domain}</span>
                    <b>{fmt(value)} 词次</b>
                  </div>
                ))
            ) : (
              <p>阅读网页后，这里会显示领域分布。</p>
            )}
          </Section>
          <Section title="记忆保持预测" description="基于复习记录估计，不是实测正确率。">
            {[0, 1, 3, 7, 14].map((day) => {
              const entries = saved.filter((card) => card.reviews)
              const score =
                entries.reduce((sum, card) => sum + retention(card, today + day * dayMs), 0) / entries.length
              return (
                <div class="spread stat-row">
                  <span>{day ? `${day} 天后` : '当前'}</span>
                  <b>{entries.length ? percent(score) : '—'}</b>
                </div>
              )
            })}
            <button class="link" onClick={() => go('review')}>
              待复习 {due.length} 个 <ArrowRight size={15} />
            </button>
          </Section>
        </div>
      </div>
      {data.profile.rewards && (
        <Section title="小里程碑" description="只根据真实记录点亮，可在偏好中关闭。">
          <div class="row">
            {[
              ['第一次独立答对', totals.passed > 0],
              ['稳定回忆 10 个表达', strong.length >= 10],
              ['尝试三类练习', skillStats.filter((item) => item.all).length >= 3],
            ].map(([label, done]) => (
              <span class={done ? 'tag earned' : 'tag muted'}>
                <Check size={14} />
                {label}
              </span>
            ))}
          </div>
        </Section>
      )}
      {days.length > 0 && (
        <Section title="最近记录">
          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  {['日期', '英语接触', '查词 / 百词', '复习通过', '独立答对'].map((title) => (
                    <th>{title}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {days
                  .slice(-21)
                  .reverse()
                  .map(([date, day]) => (
                    <tr>
                      <td>{date}</td>
                      <td>{day.english}</td>
                      <td>{day.english ? ((day.lookups / day.english) * 100).toFixed(1) : '—'}</td>
                      <td>
                        {day.right}/{day.reviews}
                      </td>
                      <td>{day.checks ? `${day.passed}/${day.checks}` : '—'}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
    </>
  )
}
