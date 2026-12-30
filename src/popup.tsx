import { useEffect, useState } from 'preact/hooks'
import { ArrowRight, BookOpen, Languages, ChevronRight, PanelRight, Settings2, Volume2 } from 'lucide-preact'
import { request, requestOrigins, speakableError } from './bridge.ts'
import { dayKey, modes, type Scope } from './model.ts'
import { tongueName } from './tongue.ts'
import { Brand, fmt, Toggle, useEverywhere, useStore } from './ui.tsx'

const options: Record<Exclude<Scope, 'global'>, [string, string]> = {
  page: ['只变这一页', '刷新或跳转后停止'],
  site: ['这个网站以后都变', '打开这个网站时自动开始'],
  tab: ['这个标签页都变', '换网站也继续，关掉标签页后停止'],
}
export function Popup() {
  const { snap, notice, refresh, go, profile, run } = useStore()
  const { info, data, tabId, due } = snap
  const everywhere = useEverywhere()
  const [choice, setChoice] = useState<keyof typeof options>('page'),
    [busy, setBusy] = useState(false)
  const enabled = info.active
  const today = data.days[dayKey()]
  const ready = snap.engine === 'available' || snap.engine === 'unavailable'
  useEffect(() => {
    if (enabled) {
      const timer = setInterval(() => void refresh(), 1500)
      return () => clearInterval(timer)
    }
  }, [enabled])
  async function change(scope: Scope | 'off' | 'resume') {
    if (busy) return
    setBusy(true)
    try {
      if (scope === 'site') await requestOrigins([`https://${info.site}/*`, `http://${info.site}/*`])
      if (scope === 'tab') await requestOrigins(['https://*/*', 'http://*/*'])
      if (scope === 'resume') await request('resume', { tabId })
      else await request('scope', { tabId, site: info.site, scope })
      await refresh()
    } catch (error) {
      notice(speakableError(error))
    } finally {
      setBusy(false)
    }
  }
  async function operate(action: string) {
    try {
      await request('operate', { action, tabId })
      window.close()
    } catch (error) {
      notice(speakableError(error))
    }
  }
  async function side() {
    try {
      if (chrome.sidePanel && tabId) await chrome.sidePanel.open({ tabId })
      else if ((globalThis as any).browser?.sidebarAction)
        await (globalThis as any).browser.sidebarAction.open()
      else await request('open', { route: 'side', tabId })
      window.close()
    } catch {
      await request('open', { route: 'side', tabId })
    }
  }
  return (
    <div class="popup">
      <div class="spread">
        <Brand />
        <button class="icon" aria-label="设置" onClick={() => go('settings')}>
          <Settings2 size={18} />
        </button>
      </div>
      <div class={'popup-hero ' + (enabled ? 'active' : '')}>
        <div class={'site' + (enabled ? ' on' : '')}>
          <i />
          {info.site || '浏览器页面'}
          {info.privacy ? ' · 隐私模式' : snap.local && info.site ? ' · 只在本机改写' : ''}
        </div>
        <h1>
          {info.excluded
            ? '这个网站已排除'
            : !info.allowed
              ? '这个页面不能改'
              : enabled
                ? info.changed
                  ? `这一页改了 ${fmt(info.changed)} 处`
                  : '已打开'
                : everywhere.on
                  ? '这个网站保持原样'
                  : '让网页自己带你学英语'}
        </h1>
        <p>
          {!info.allowed
            ? info.excluded
              ? '想恢复，请到「设置 → 隐私与网站」里移除它。'
              : '浏览器内置页和扩展商店不允许修改。换一个普通网页就会自动变。'
            : enabled
              ? `今天读到 ${fmt(today?.english || 0)} 个英语词，读了 ${fmt(Math.floor((today?.seconds || 0) / 60))} 分钟。`
              : everywhere.on
                ? '其他网站照常自动变。'
                : '允许一次，以后打开中文网页，英语会自己出现。'}
        </p>
        {info.allowed && (
          <label class="main-switch">
            <span>
              <strong>{enabled ? '已打开' : '已关闭'}</strong>
              <small>
                {enabled
                  ? everywhere.on
                    ? '关掉后，这个网站以后都显示原样'
                    : '关掉后，马上还原成原网页'
                  : everywhere.on || info.resting
                    ? '打开后，这个网站继续变'
                    : `打开后：${options[choice][0]}`}
              </small>
            </span>
            <input
              type="checkbox"
              role="switch"
              aria-label="织读开关"
              checked={enabled}
              disabled={busy}
              onChange={() => change(enabled ? 'off' : everywhere.on || info.resting ? 'resume' : choice)}
            />
          </label>
        )}
        {enabled && info.tongue === 'zh' && (
          <p>
            <button class="link" onClick={() => go('welcome/3')}>
              全英文要先下载翻译引擎，现在先中英混排 <ChevronRight size={14} />
            </button>
          </p>
        )}
        {enabled && info.tongue && info.tongue !== 'zh' && (
          <p>
            {/^download/.test(info.missing || '') ? (
              <button class="link" onClick={() => go('pack/' + info.tongue)}>
                这是{tongueName(info.tongue)}网页，下载翻译后就能变 <ChevronRight size={14} />
              </button>
            ) : info.missing === 'unavailable' ? (
              `这是${tongueName(info.tongue)}网页，这个浏览器不能翻译这种语言。`
            ) : info.missing ? (
              <>
                {tongueName(info.tongue)}没有译成：{info.missing}。
                <button class="link" onClick={() => go('pack/' + info.tongue)}>
                  检查{tongueName(info.tongue)}翻译 <ChevronRight size={14} />
                </button>
              </>
            ) : info.busy && !info.changed ? (
              `正在翻译${tongueName(info.tongue)}，第一次要等引擎打开。`
            ) : (
              `这是${tongueName(info.tongue)}网页。`
            )}
          </p>
        )}
        {enabled && info.status && !['就绪', '正在处理'].includes(info.status) && (
          <p class="warn">{info.status}</p>
        )}
      </div>
      {info.allowed && !everywhere.on && (
        <button class="primary wide" disabled={everywhere.busy} onClick={() => everywhere.set(true)}>
          {everywhere.busy ? '请稍候…' : '让所有网页自动变'}
        </button>
      )}
      {(enabled || everywhere.on) && (
        <div class="segments" role="group" aria-label="模式">
          {modes.map(([mode, label, note]) => (
            <button
              title={note}
              aria-pressed={data.profile.mode === mode}
              class={data.profile.mode === mode ? 'selected' : ''}
              onClick={() => run(request('mode', { mode }))}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {(enabled || everywhere.on) && (
        <button class="link tune-link" onClick={() => go('settings')}>
          调节英语占比和难度 <ChevronRight size={14} />
        </button>
      )}
      {enabled && (
        <div class="tools">
          {[
            [Languages, '双语对照', 'pair'],
            [BookOpen, '精读', 'reader'],
            [Volume2, '朗读', 'read'],
            [PanelRight, '侧栏', 'side'],
          ].map(([Icon, label, action]: any) => (
            <button onClick={() => (action === 'side' ? side() : operate(action))}>
              <Icon size={18} strokeWidth={1.8} />
              {label}
            </button>
          ))}
        </div>
      )}
      <div class="switches">
        {!enabled && info.allowed && !everywhere.on && (
          <div>
            <label class="popup-scope">
              打开范围
              <select
                value={choice}
                onChange={(event) => setChoice(event.currentTarget.value as keyof typeof options)}
              >
                {Object.entries(options).map(([key, [label]]) => (
                  <option value={key}>{label}</option>
                ))}
              </select>
            </label>
            <small>{options[choice][1]}。</small>
          </div>
        )}
        {everywhere.on && (
          <Toggle
            label="所有网页自动变"
            sub="总开关。关掉后，所有网站都显示原样"
            disabled={everywhere.busy}
            value
            onChange={(on) => everywhere.set(on)}
          />
        )}
        <Toggle
          label="只标注，不改动正文"
          value={data.profile.originalOnly}
          onChange={(originalOnly) => profile({ originalOnly })}
        />
        <Toggle
          label="隐私模式"
          sub="不记录，也不联网"
          value={data.profile.privateMode}
          onChange={(privateMode) => profile({ privateMode })}
        />
        {!ready && (
          <button class="link" onClick={() => go('welcome/3')}>
            下载整句翻译引擎，英语会更自然 <ChevronRight size={14} />
          </button>
        )}
      </div>
      <div class="spread footer">
        <button class="link" onClick={() => go('home')}>
          今天 <ArrowRight size={14} />
        </button>
        <button class="link" onClick={() => go(due ? 'review' : 'drill')}>
          {due ? `${due} 个待复习` : '每天三分钟'} <ChevronRight size={14} />
        </button>
      </div>
    </div>
  )
}
