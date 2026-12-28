import { useEffect, useState } from 'preact/hooks'
import {
  ArrowRight,
  BookOpen,
  ChevronRight,
  Globe2,
  MousePointer2,
  PanelRight,
  Power,
  Settings2,
  Volume2,
} from 'lucide-preact'
import { request, requestOrigins, speakableError } from './bridge.ts'
import { dueCards, levels, type Scope } from './model.ts'
import { Brand, LevelPicker, Toggle, useStore } from './ui.tsx'

const options: Record<Scope, [string, string]> = {
  page: ['仅当前页面', '刷新或跳转后停止'],
  tab: ['当前标签页', '换网站也继续，关闭标签页后停止'],
  site: ['始终在此网站', '后续访问同一主机时自动开启'],
  global: ['所有普通网页', '持续生效，排除列表除外'],
}
export function Popup() {
  const { snap, notice, refresh, go, profile } = useStore()
  const { info, data, tabId } = snap
  const [choice, setChoice] = useState<Scope>(info.active ? info.scope : 'page'),
    [busy, setBusy] = useState(false),
    [level, setLevel] = useState(data.profile.level)
  const enabled = info.active
  const remote =
    data.profile.remotePages &&
    snap.config.providers.some((provider) => provider.enabled && provider.tasks.includes('rewrite')) &&
    !info.privacy
  const due = dueCards(data).length
  useEffect(() => {
    if (enabled) {
      const timer = setInterval(() => void refresh(), 1500)
      return () => clearInterval(timer)
    }
  }, [enabled])
  async function toggle() {
    if (busy) return
    setBusy(true)
    try {
      if (!enabled) {
        if (choice === 'site') await requestOrigins([`https://${info.site}/*`, `http://${info.site}/*`])
        if (choice === 'global' || choice === 'tab') await requestOrigins(['https://*/*', 'http://*/*'])
        if (!data.profile.initialized || level !== data.profile.level)
          await request('profile', { patch: { initialized: true, level } })
      }
      await request('scope', { tabId, site: info.site, scope: enabled ? 'off' : choice })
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
        <div class="spread">
          <div class="site">
            <Globe2 size={15} />
            {info.site || '浏览器页面'}
          </div>
          <span class="pill">{info.privacy ? '隐私模式' : remote ? '云端辅助' : '离线优先'}</span>
        </div>
        <h2>
          {info.excluded
            ? '已排除此网站'
            : !info.allowed
              ? '请切换到普通网页'
              : enabled
                ? '正在辅助阅读'
                : '在这页读一点英语'}
        </h2>
        <p>
          {!info.allowed
            ? info.excluded
              ? '可以在「阅读偏好 → 隐私与网站」移除此域名。'
              : '浏览器内部页、商店和部分特殊页面不允许扩展修改。'
            : enabled
              ? `${options[info.scope][0]} · ${info.count} 段 · ${info.markers} 处提示`
              : '先选起点。后续会根据查词和练习表现调整。'}
        </p>
        {enabled && info.status && !['就绪', '正在处理'].includes(info.status) && (
          <small>{info.status}</small>
        )}
        {enabled && (
          <div class="row tools">
            {[
              [BookOpen, '精读', 'reader'],
              [Volume2, '朗读', 'read'],
              [MousePointer2, '选区', 'include'],
              [PanelRight, '侧栏', 'side'],
            ].map(([Icon, label, action]: any) => (
              <button onClick={() => (action === 'side' ? side() : operate(action))}>
                <Icon size={17} />
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      {!enabled && (
        <>
          <div class="spread">
            <b>起始水平</b>
            <button class="link" onClick={() => go('assessment')}>
              不确定？测一测 <ChevronRight size={14} />
            </button>
          </div>
          <LevelPicker value={level} onPick={setLevel} />
          <label class="popup-scope">
            生效范围
            <select value={choice} onChange={(event) => setChoice(event.currentTarget.value as Scope)}>
              {Object.entries(options).map(([key, [label]]) => (
                <option value={key}>{label}</option>
              ))}
            </select>
          </label>
          <small>
            {options[choice][1]}
            {choice === 'tab' ? '。浏览器需授予跨网站访问权限，扩展仅在此标签页运行。' : ''}
          </small>
        </>
      )}
      {enabled && (
        <>
          <div class="spread">
            <b>{levels[data.profile.level]} 起点</b>
            <button class="link" onClick={() => go('settings')}>
              阅读偏好 <ChevronRight size={14} />
            </button>
          </div>
          <Toggle
            label="查词自动发音"
            value={data.profile.voice.lookup}
            onChange={(lookup) => profile({ voice: { ...data.profile.voice, lookup } })}
          />
          <Toggle
            label="隐私模式"
            sub="暂停记录、上传与自动检测"
            value={data.profile.privateMode}
            onChange={(privateMode) => profile({ privateMode })}
          />
        </>
      )}
      <button
        class={enabled ? 'outline wide' : 'primary wide'}
        disabled={busy || !info.allowed}
        onClick={toggle}
      >
        <Power size={17} />
        {busy ? '正在处理…' : enabled ? '关闭并还原原文' : '开启英语阅读'}
      </button>
      <div class="spread footer">
        <button class="link" onClick={() => go('home')}>
          学习中心 <ArrowRight size={15} />
        </button>
        <button class="link" onClick={() => go(due ? 'review' : 'study')}>
          {due ? `待复习 ${due}` : '我的词库'} <ChevronRight size={14} />
        </button>
      </div>
    </div>
  )
}
