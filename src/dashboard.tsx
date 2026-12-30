import { useState } from 'preact/hooks'
import { ArrowRight, Check, ChevronRight, Search } from 'lucide-preact'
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
  upcoming,
  type Skill,
} from './model.ts'
import { Empty, fmt, Meter, PageTitle, percent, Section, useEverywhere, useStore, when } from './ui.tsx'
import { DrillCard } from './drill.tsx'
import { Cloth } from './weave.tsx'

type Bar = { label: string; value: number }
function Bars({ bars, unit, now, name }: { bars: Bar[]; unit: string; now: number; name: string }) {
  const [hover, setHover] = useState<number>()
  const max = Math.max(1, ...bars.map((bar) => bar.value))
  const total = bars.reduce((sum, bar) => sum + bar.value, 0)
  const picked = hover === undefined ? undefined : bars[hover]
  return (
    <figure>
      <p class="chart-value">
        {picked
          ? `${picked.label} · ${fmt(picked.value)} ${unit}`
          : `合计 ${fmt(total)} ${unit}，最高一天 ${fmt(total ? max : 0)}`}
      </p>
      <div
        class="bars"
        role="img"
        aria-label={`${name}：${bars.map((bar) => `${bar.label} ${bar.value}`).join('，')}`}
        onMouseLeave={() => setHover(undefined)}
      >
        {bars.map((bar, index) => (
          <div class={index === now ? 'now' : ''} onMouseEnter={() => setHover(index)}>
            {bar.value > 0 && <i style={{ height: `${Math.max(3, (bar.value / max) * 100)}%` }} />}
          </div>
        ))}
      </div>
      <div class="bars-axis" aria-hidden="true">
        <small>{bars[0].label}</small>
        <small>{bars.at(-1)!.label}</small>
      </div>
    </figure>
  )
}
const dayLabel = (stamp: number) =>
  new Date(stamp).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' })
function Everywhere() {
  const everywhere = useEverywhere()
  if (everywhere.on) return null
  return (
    <div class="callout strong">
      <div>
        <strong>让每个网页自动变成英语材料</strong>
        <p>允许一次就好。之后打开中文网页，英语会自己出现。</p>
      </div>
      <button class="primary" disabled={everywhere.busy} onClick={() => everywhere.set(true)}>
        允许并开启
      </button>
    </div>
  )
}
export function Home() {
  const { snap, go, openLookup } = useStore(),
    { data } = snap
  const { due, totals, saved } = summary(data),
    today = data.days[dayKey()] || emptyDay(),
    plan = nextPractice(data)
  const first = !totals.english && !saved.length
  const articles = [
    ...(snap.lesson && !data.articles[snap.lesson.id] ? [{ ...snap.lesson, route: 'reader' }] : []),
    ...Object.values(data.articles)
      .sort((one, two) => two.savedAt - one.savedAt)
      .map((article) => ({ ...article, route: 'reader/' + article.id })),
  ].slice(0, 4)
  const expressions = due.length
    ? due.slice(0, 5)
    : [...saved].sort((one, two) => two.updated - one.updated).slice(0, 5)
  const left = Math.max(0, plan.quota - today.english)
  const date = new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })
  return (
    <>
      <PageTitle
        title={
          first
            ? '从你本来就想读的东西开始'
            : due.length
              ? `有 ${due.length} 个表达等你回想`
              : left
                ? '今天读点什么？'
                : '今天的量读够了'
        }
        action={
          <div class="row">
            <button
              class="primary"
              onClick={() => go(due.length ? 'review' : first ? 'reader/sample' : 'reader/shelf')}
            >
              {due.length ? '开始复习' : first ? '试读一篇' : '去阅读'} <ArrowRight size={16} />
            </button>
            <button class="outline" onClick={() => openLookup()}>
              <Search size={16} />
              查词典
            </button>
          </div>
        }
      >
        {date}。
        {first
          ? '照常打开网页就好，也可以先读一篇示例。'
          : due.length
            ? '先想意思，再看答案，几分钟就好。'
            : left
              ? `再读约 ${fmt(left)} 个英语词，就到平时的量。`
              : '想继续也可以，记录会接着往上织。'}
      </PageTitle>
      <Everywhere />
      <DrillCard />
      <Cloth days={data.days} target={plan.quota} />
      <div class="figures">
        <div>
          <small>今天读到</small>
          <b>{fmt(today.english)}</b>
          <span>/ {fmt(plan.quota)} 词</span>
          <Meter value={Math.min(1, today.english / plan.quota)} />
        </div>
        <div>
          <small>阅读时间</small>
          <b>{fmt(Math.floor(today.seconds / 60))}</b>
          <span>分钟</span>
        </div>
        <div>
          <small>今天复习</small>
          <b>{today.reviews}</b>
          <span>{today.reviews ? `个，想起 ${today.right}` : '个'}</span>
        </div>
        <div>
          <small>收藏的表达</small>
          <b>{fmt(saved.length)}</b>
          <span>个</span>
        </div>
      </div>
      <div class="two">
        <Section
          title="接着读"
          action={
            <button class="link" onClick={() => go('reader/shelf')}>
              书架 <ChevronRight size={14} />
            </button>
          }
        >
          {articles.length ? (
            <div>
              {articles.map((article) => (
                <button class="list-row" onClick={() => go(article.route)}>
                  <div>
                    <strong>{article.title}</strong>
                    <small>{article.site}</small>
                  </div>
                  <span class="num">{percent((article.position + 1) / article.paragraphs.length)}</span>
                </button>
              ))}
            </div>
          ) : (
            <Empty
              title="书架还是空的"
              info="在网页上点「精读」，或者粘贴一篇文章，收藏后会出现在这里。"
              action={
                <div class="row">
                  <button class="outline" onClick={() => go('reader/sample')}>
                    读示例短文
                  </button>
                  <button class="link" onClick={() => go('reader/paste')}>
                    粘贴文章
                  </button>
                </div>
              }
            />
          )}
        </Section>
        <Section
          title={due.length ? '该回想了' : '最近收藏'}
          action={
            <button class="link" onClick={() => go('study')}>
              全部 <ChevronRight size={14} />
            </button>
          }
        >
          {expressions.length ? (
            <div>
              {expressions.map((card) => (
                <button class="list-row" onClick={() => go('study/' + encodeURIComponent(card.id))}>
                  <div>
                    <strong>{card.word}</strong>
                    {/* The meaning stays hidden while the word is waiting to be recalled. */}
                    <small>{due.length ? card.text || card.kind : card.meaning.split('\n')[0]}</small>
                  </div>
                  <span>{card.pinned === 'known' ? '已掌握' : when(card.due)}</span>
                </button>
              ))}
            </div>
          ) : (
            <Empty
              title="还没有收藏"
              info="读的时候点一下不熟的词，选「加入复习」。已有词表也可以直接导入。"
              action={
                <div class="row">
                  <button class="outline" onClick={() => go('settings/data')}>
                    导入词表
                  </button>
                  <button class="link" onClick={() => go('guide')}>
                    怎么在网页上用
                  </button>
                </div>
              }
            />
          )}
        </Section>
      </div>
    </>
  )
}
const metrics = {
  english: ['英语', '词'],
  seconds: ['时间', '分钟'],
  reviews: ['复习', '次'],
  lookups: ['查词', '次'],
} as const
export function Growth() {
  const { snap, go } = useStore(),
    { data } = snap
  const { days, totals, strong, saved, due } = summary(data)
  const [metric, setMetric] = useState<keyof typeof metrics>('english')
  const now = Date.now()
  const month = Array.from({ length: 30 }, (_, index) => {
    const stamp = now - (29 - index) * dayMs
    const value = data.days[dayKey(stamp)]?.[metric] || 0
    return {
      label: index === 29 ? '今天' : dayLabel(stamp),
      value: metric === 'seconds' ? Math.round(value / 60) : value,
    }
  })
  const ahead = upcoming(data).map((value, index) => ({
    label: index ? dayLabel(now + index * dayMs) : '今天',
    value,
  }))
  const skills = Object.entries(skillNames).map(([key, label]) => {
    const pairs = saved.map((card) => card.skills[key as Skill]).filter(Boolean) as [number, number][]
    return {
      label,
      right: pairs.reduce((sum, pair) => sum + pair[0], 0),
      all: pairs.reduce((sum, pair) => sum + pair[1], 0),
    }
  })
  const weakest = skills
    .filter((item) => item.all >= 3)
    .sort((first, second) => first.right / first.all - second.right / second.all)[0]
  const topics: Record<string, number> = {}
  for (const [, day] of days)
    for (const [key, value] of Object.entries(day.domains)) topics[key] = (topics[key] || 0) + value
  const profile = data.profile,
    baseline = levelDefaults(profile.level)
  const changes = [
    ['英语占比', percent(baseline.languageShare), percent(profile.languageShare)],
    ['选词范围', fmt(baseline.lexical), fmt(profile.lexical)],
    ['句子难度', percent(baseline.syntax), percent(profile.syntax)],
    ['改写长度', percent(baseline.span), percent(profile.span)],
    ['提示多少', percent(baseline.aid), percent(profile.aid)],
  ]
  const last = data.probes.at(-1),
    previous = data.probes.at(-2)
  const reliance = (series: (typeof days)[number][1][]) => {
    const english = series.reduce((sum, day) => sum + day.english, 0)
    return english >= 100 ? (series.reduce((sum, day) => sum + day.lookups, 0) * 100) / english : null
  }
  const nowRate = reliance(days.slice(-7).map(([, day]) => day)),
    priorRate = reliance(days.slice(-14, -7).map(([, day]) => day))
  const reviewed = saved.filter((card) => card.reviews)
  const memory = reviewed.length
    ? [0, 7, 30].map(
        (day) =>
          reviewed.reduce((sum, card) => sum + retention(card, now + day * dayMs), 0) / reviewed.length,
      )
    : undefined
  return (
    <>
      <PageTitle
        title="成长"
        action={
          <button class="outline" onClick={() => go('assessment')}>
            做一次阅读自测 <ArrowRight size={15} />
          </button>
        }
      >
        读了多少和学会多少分开记。前者看接触量，后者只看不带提示的作答。
      </PageTitle>
      <div class="figures">
        <div>
          <small>累计读到</small>
          <b>{fmt(totals.english)}</b>
          <span>词</span>
        </div>
        <div>
          <small>阅读时间</small>
          <b>{fmt(Math.floor(totals.seconds / 60))}</b>
          <span>分钟</span>
        </div>
        <div>
          <small>记得比较牢</small>
          <b>{strong.length}</b>
          <span>/ {saved.length} 个</span>
        </div>
        <div>
          <small>独立答对</small>
          <b>{totals.checks ? percent(totals.passed / totals.checks) : '—'}</b>
          <span>{totals.checks ? `共 ${totals.checks} 题` : '还没做过题'}</span>
        </div>
      </div>
      <Section
        title="最近三十天"
        action={
          <div class="segments" role="group" aria-label="看哪项记录">
            {Object.entries(metrics).map(([key, [label]]) => (
              <button
                class={key === metric ? 'selected' : ''}
                aria-pressed={key === metric}
                onClick={() => setMetric(key as typeof metric)}
              >
                {label}
              </button>
            ))}
          </div>
        }
      >
        <Bars bars={month} unit={metrics[metric][1]} now={29} name="最近三十天" />
        <p class="muted">
          {nowRate === null
            ? '读满 100 个英语词后，会算出每百词查几次词典。'
            : `最近一周每读 100 个词查 ${nowRate.toFixed(1)} 次${priorRate === null ? '' : `，再往前一周是 ${priorRate.toFixed(1)} 次`}。材料变难时也会升高。`}
        </p>
        {days.length > 0 && (
          <details>
            <summary>逐日数据</summary>
            <div class="table-scroll">
              <table>
                <thead>
                  <tr>
                    {['日期', '英语词', '分钟', '查词', '复习想起', '独立答对'].map((title) => (
                      <th>{title}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {days
                    .slice(-30)
                    .reverse()
                    .map(([date, day]) => (
                      <tr>
                        <td>{date}</td>
                        <td>{fmt(day.english)}</td>
                        <td>{Math.round(day.seconds / 60)}</td>
                        <td>{day.lookups}</td>
                        <td>{day.reviews ? `${day.right}/${day.reviews}` : '—'}</td>
                        <td>{day.checks ? `${day.passed}/${day.checks}` : '—'}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </Section>
      <div class="two">
        <Section title="接下来两周要复习的">
          {saved.length ? (
            <>
              <Bars bars={ahead} unit="个" now={0} name="接下来两周每天到期的表达" />
              <p class="muted">
                {memory
                  ? `如果从现在起不复习，平均还记得 ${percent(memory[0])}，一周后约 ${percent(memory[1])}，一个月后约 ${percent(memory[2])}。这是按记忆模型的估计。`
                  : '复习过一次之后，这里会估计你还记得多少。'}
              </p>
              {due.length > 0 && (
                <button class="link" onClick={() => go('review')}>
                  现在有 {due.length} 个可复习 <ArrowRight size={14} />
                </button>
              )}
            </>
          ) : (
            <p class="muted">收藏表达之后，这里会显示每天有多少到期。</p>
          )}
        </Section>
        <Section title="各类练习">
          {skills.map((item) => (
            <div class="skill">
              <div class="spread">
                <span>{item.label}</span>
                <small>{item.all ? `${item.right} / ${item.all}` : '还没练过'}</small>
              </div>
              <Meter value={item.all ? item.right / item.all : 0} />
            </div>
          ))}
          <p class="muted">
            {weakest ? `目前${weakest.label}最弱，可以先练它。` : '同一类练满 3 次后，会指出最该练哪项。'}
            包含你自己打的分。
          </p>
        </Section>
      </div>
      <div class="two">
        <Section
          title="难度怎么变了"
          action={
            <button class="link" onClick={() => go('settings')}>
              调整 <ChevronRight size={14} />
            </button>
          }
        >
          <p class="muted">
            从{levels[profile.level].slice(0, 2)} 起点算起，跟着你的反馈和作答一点点调。你说过{' '}
            {data.quality.easy} 次太容易、{data.quality.difficult} 次有点难。
          </p>
          <div>
            {changes.map(([label, from, to]) => (
              <div class="spread stat-row">
                <span>{label}</span>
                <span class="row gap-s">
                  {from !== to && (
                    <>
                      <small>{from}</small>
                      <ArrowRight size={13} />
                    </>
                  )}
                  <b>{to}</b>
                </span>
              </div>
            ))}
          </div>
        </Section>
        <div>
          <Section title="阅读自测">
            {last ? (
              <>
                <p>
                  <b>
                    {levels[last.band]}，答对 {last.right}/{last.total}
                  </b>{' '}
                  <small>{new Date(last.at).toLocaleDateString()}</small>
                </p>
                <p class="muted">
                  {previous
                    ? `上一次是 ${levels[previous.band].slice(0, 2)}，中间读了 ${fmt(Math.max(0, last.reading - previous.reading))} 个英语词。`
                    : '过一段时间再测一次，就能前后对比。'}
                  题库不大，只作参考。
                </p>
              </>
            ) : (
              <p class="muted">八道短题，不带提示。先测一次，以后才有得比。</p>
            )}
          </Section>
          {Object.keys(topics).length > 0 && (
            <Section title="读得最多的领域">
              <div>
                {Object.entries(topics)
                  .sort((first, second) => second[1] - first[1])
                  .map(([domain, value]) => (
                    <div class="spread stat-row">
                      <span>{domain}</span>
                      <b>{fmt(value)} 词</b>
                    </div>
                  ))}
              </div>
            </Section>
          )}
        </div>
      </div>
      {profile.rewards && (
        <div class="row">
          {[
            ['第一次独立答对', totals.passed > 0],
            ['记牢 10 个表达', strong.length >= 10],
            ['试过三类练习', skills.filter((item) => item.all).length >= 3],
            ['读过 10 天', days.filter(([, day]) => day.english).length >= 10],
          ].map(([label, done]) => (
            <span class={done ? 'tag earned' : 'tag'}>
              {done && <Check size={13} />}
              {label}
            </span>
          ))}
        </div>
      )}
    </>
  )
}
