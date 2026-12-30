import { useEffect, useState } from 'preact/hooks'
import { ArrowRight, Check } from 'lucide-preact'
import { request } from './bridge.ts'
import { goals, levelDefaults, type Line } from './model.ts'

import { Brand, Engine, LevelPicker, Lookup, useEverywhere, useStore } from './ui.tsx'
import { demo, levelNotes, levelSamples } from './sample.ts'

const sample =
  '周末去了一家藏在巷子里的面馆，老板是个很有意思的人。他每天早上五点就开始准备，而且只用新鲜的食材。我们聊了半个小时，他说最重要的是坚持。'
export function Welcome({ start = 0 }: { start?: number }) {
  const { snap, run, go } = useStore()
  const everywhere = useEverywhere()
  const [step, setStep] = useState(Math.min(3, start)),
    [level, setLevel] = useState(snap.data.profile.level),
    [picked, setPicked] = useState(snap.data.profile.goals),
    [line, setLine] = useState<Line>(),
    [word, setWord] = useState('')
  async function next() {
    if (step === 0) await run(request('profile', { patch: { ...levelDefaults(level), initialized: true } }))
    if (step === 1) await run(request('profile', { patch: { goals: picked } }))
    if (step === 2 && !everywhere.on && !(await everywhere.set(true))) return
    setStep(step + 1)
  }
  useEffect(() => {
    if (step !== 3) return
    void request<Line[]>('lines', { lessonSite: demo.site, lines: [sample] }).then(
      async (lines) => {
        setLine(lines[0])
        if (!lines[0]?.better) return
        const [better] = await request<Line[]>('lines', {
          lessonSite: demo.site,
          lines: [sample],
          stage: 'better',
        })
        if (better) setLine(better)
      },
      () => {},
    )
  }, [step, snap.engine])
  const text = line?.text || sample
  const parts: { text: string; mark?: boolean }[] = []
  let cursor = 0
  for (const mark of line?.marks || []) {
    parts.push(
      { text: text.slice(cursor, mark.start) },
      { text: text.slice(mark.start, mark.end), mark: true },
    )
    cursor = mark.end
  }
  parts.push({ text: text.slice(cursor) })
  return (
    <div class="welcome">
      <div class="spread">
        <Brand />
        <div class="steps" role="img" aria-label={`第 ${step + 1} 步，共 4 步`}>
          {[0, 1, 2, 3].map((index) => (
            <i class={index <= step ? 'done' : ''} />
          ))}
        </div>
      </div>
      {step === 0 ? (
        <>
          <div>
            <h1>让你每天打开的网页，变成读得懂的英语材料</h1>
            <p class="lead">先选一个接近你的水平。读不读得懂下面这句话，就是最好的参照。</p>
          </div>
          <LevelPicker value={level} onPick={setLevel} />
          <div>
            <p class="passage">{levelSamples[level]}</p>
          </div>
          <p class="muted">{levelNotes[level]}。之后会随你的阅读自动调整，随时可以改。</p>
        </>
      ) : step === 1 ? (
        <>
          <div>
            <h1>你想用英语做什么？</h1>
            <p class="lead">可以多选。选词时会优先照顾这些方向。</p>
          </div>
          <div class="row">
            {goals.map((goal) => (
              <button
                aria-pressed={picked.includes(goal)}
                class={'choice ' + (picked.includes(goal) ? 'selected' : '')}
                onClick={() =>
                  setPicked(
                    picked.includes(goal) ? picked.filter((value) => value !== goal) : [...picked, goal],
                  )
                }
              >
                {picked.includes(goal) && <Check size={13} />}
                {goal}
              </button>
            ))}
          </div>
        </>
      ) : step === 2 ? (
        <>
          <div>
            <h1>允许一次，以后自动变</h1>
            <p class="lead">
              照常上网就好。打开中文网页时，一部分中文会自动换成你读得懂的英语，按钮和菜单也会变。
            </p>
          </div>
          <ul class="promises">
            <li>改写在这台电脑上完成，默认不联网。</li>
            <li>邮箱、聊天、银行、医疗类网站的文字，任何时候都不会发出去。</li>
            <li>密码和你输入的内容不会被读取，付款、删除这类按钮会保留中文。</li>
            <li>任何网站都可以单独关掉，原文随时能看。</li>
          </ul>
        </>
      ) : (
        <>
          <div>
            <h1>以后的网页，读起来是这样</h1>
            <p class="lead">指在英语上看中文，点一下看释义。绿色是值得学的，点过就会排进复习。</p>
          </div>
          <p class="passage mark-thread">
            {parts.map((part) =>
              part.mark ? (
                <span
                  role="button"
                  tabIndex={0}
                  class="word-mark"
                  style={{ '--strength': 0.9 }}
                  onClick={() => setWord(part.text)}
                  onKeyDown={(event) => event.key === 'Enter' && setWord(part.text)}
                >
                  {part.text}
                </span>
              ) : (
                part.text
              ),
            )}
          </p>
          {word && <Lookup key={word} initial={word} context={{ text }} />}
          <Engine />
        </>
      )}
      <div class="row">
        <button class="primary" disabled={everywhere.busy} onClick={() => (step === 3 ? go('home') : next())}>
          {step === 3 ? '完成，去上网' : step === 2 && !everywhere.on ? '允许并开启' : '继续'}{' '}
          <ArrowRight size={16} />
        </button>
        {step === 2 && !everywhere.on && (
          <button class="link" onClick={() => setStep(3)}>
            先不允许，每次手动开
          </button>
        )}
        {step === 0 && (
          <button class="link" onClick={() => go('assessment')}>
            拿不准，花两分钟测一下
          </button>
        )}
        {step > 0 && (
          <button class="link" onClick={() => setStep(step - 1)}>
            上一步
          </button>
        )}
      </div>
    </div>
  )
}
