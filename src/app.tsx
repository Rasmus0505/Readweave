import { render } from 'preact'
import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  ChartNoAxesCombined,
  ChevronRight,
  CircleHelp,
  Headphones,
  Home,
  Layers3,
  Leaf,
  LockKeyhole,
  Menu,
  MessageSquareText,
  Settings2,
  X,
} from 'lucide-preact'
import { getSnapshot, request, speakableError, type Snapshot } from './bridge.ts'
import { Brand, PageTitle, Section, speaker, Store, useStore, type Actions } from './ui.tsx'
import { Home as Dashboard, Growth } from './dashboard.tsx'
import { Assessment, Library, Listen, Review } from './learning.tsx'
import { Coach, Reader, Side } from './reading.tsx'
import { Settings } from './settings.tsx'
import { Popup } from './popup.tsx'
import { dueCards, levels, type Profile } from './model.ts'

const view = document.body.dataset.view
const navigation = [
  ['home', '今日阅读', Home],
  ['reader', '沉浸阅读', BookOpen],
  ['study', '我的表达', BookMarked],
  ['review', '间隔复习', Layers3],
  ['listen', '听说训练', Headphones],
  ['coach', '英语老师', MessageSquareText],
  ['growth', '成长记录', ChartNoAxesCombined],
] as const
const utility = [
  ['settings', '阅读偏好', Settings2],
  ['guide', '使用指南', CircleHelp],
] as const
const currentRoute = () => location.hash.slice(1) || 'home'
function Guide() {
  const { go } = useStore()
  return (
    <>
      <PageTitle caption="START HERE / 使用指南" title="从一个网页开始" />
      <div class="narrow stack">
        <Section title="01　手动开启，不改你的浏览习惯">
          <p>
            先在「阅读偏好」选择自己的水平，或完成八道自适应阅读题。打开普通的中英文网页，点击浏览器工具栏里的织读图标，选择生效范围，再点「开启英语阅读」。快捷键为
            Alt + Shift + R，浏览器或系统冲突时可在扩展快捷键中修改。
          </p>
          <p>
            默认只在当前页面运行。标签页模式需要跨站权限，但只在指定标签页运行；网站模式持续对该主机生效；全局模式会处理所有允许的网页。关闭可还原当前页面。浏览器内置页、商店、受保护页面、输入框和代码不在范围内。
          </p>
          <button class="subtle" onClick={() => go('assessment')}>
            校准阅读起点 <ArrowRight size={15} />
          </button>
        </Section>
        <Section title="02　读、查、听">
          <p>
            浅绿色下划标出值得学的表达。停留可看简短释义；点击展开双解词典和收藏；划选句子进入精读。改写内容有点状下划线，悬浮查看原句。点网页右下角的书本打开纯净阅读器，更多菜单可增加或排除区域。按
            Esc 收起浮窗或停止朗读。
          </p>
          <p>
            如果只是查看原文，我们不会判定你不认识这个词。主动选「没看懂」会改变后续难度；「改写有误」只作为质量反馈。发现错误请以原文为准。
          </p>
          <button class="subtle" onClick={() => go('reader/sample')}>
            阅读原创示例 <ArrowRight size={15} />
          </button>
        </Section>
        <Section title="03　复习与能力证据">
          <p>
            收藏后可在原句中做填空、听辨、听写或造句。回忆越稳定，复习间隔越长。未验证的行为不会直接变成能力成绩。成长页中英语接触量根据可见片段统计，不等于真正读懂，也不是考试成绩。
          </p>
        </Section>
        <Section title="04　离线与远程的区别">
          <p>
            无需账号或本地模型。内置 ECDICT
            词典、词频高亮、有限的双语短语和同义表达规则。开放式改写、完整句法解释、写作批改、语音评估需要你自己的远程服务。语音使用系统提供的音色，默认不自动出声。录音只有再次确认才会发送。
          </p>
          <p>
            自动改写默认关闭，启用后会发送合适的正文片段、学习偏好及复习词。不要在私人邮件、支付或内部业务页面启用。排除列表优先于全局开关。
          </p>
          <button class="subtle" onClick={() => go('settings/models')}>
            了解远程模型 <ArrowRight size={15} />
          </button>
        </Section>
        <Section title="织读 Readweave · 0.1">
          <p>
            本地数据可导出、迁移和删除。内置词典为 ECDICT
            的筛选与索引版本，部分语境解释来自人工规则。第三方许可随扩展安装包提供。
          </p>
          <a href="THIRD-PARTY-NOTICES.txt" target="_blank" rel="noreferrer">
            第三方许可说明
          </a>
        </Section>
      </div>
    </>
  )
}
function Center({ route }: { route: string }) {
  const { snap, go } = useStore()
  const [page, part] = route.split('/')
  const { data } = snap
  const [menu, setMenu] = useState(false)
  const due = dueCards(data).length
  const remote =
    data.profile.remotePages &&
    snap.config.providers.some((provider) => provider.enabled && provider.tasks.includes('rewrite')) &&
    !data.profile.privateMode
  const label = [...navigation, ...utility].find(([key]) => key === page)?.[1] || '校准起点'
  function nav(items: readonly ((typeof navigation)[number] | (typeof utility)[number])[]) {
    return items.map(([key, name, Icon]) => (
      <button
        key={key}
        class={key === page ? 'selected' : ''}
        aria-current={key === page ? 'page' : undefined}
        onClick={() => {
          setMenu(false)
          go(key)
        }}
      >
        <Icon size={18} strokeWidth={1.8} />
        <span>{name}</span>
        {key === 'review' && due > 0 && <b>{due}</b>}
      </button>
    ))
  }
  return (
    <div class="shell">
      <button class="mobile-head" onClick={() => setMenu(!menu)}>
        <Menu size={20} />
        <Brand />
        <span>{label}</span>
      </button>
      {menu && <div class="menu-shade" onClick={() => setMenu(false)} />}
      <aside class={'sidebar ' + (menu ? 'open' : '')}>
        <button class="home-logo" onClick={() => go('home')}>
          <Brand />
        </button>
        <nav>{nav(navigation)}</nav>
        <div class="side-bottom">
          <nav>{nav(utility)}</nav>
          <button class="profile-card" onClick={() => go('settings')}>
            <div class="avatar">
              <Leaf size={19} />
            </div>
            <div>
              <b>{data.profile.initialized ? levels[data.profile.level] : '我的学习档案'}</b>
              <small>
                {data.profile.privateMode ? '隐私模式' : remote ? '已开启云端改写' : '本机存储 · 离线优先'}
              </small>
            </div>
            <ChevronRight size={14} />
          </button>
        </div>
      </aside>
      <main class="main">
        <div class="content" key={route}>
          {data.profile.privateMode && (
            <div class="privacy-banner">
              <LockKeyhole size={15} />
              隐私模式 · 学习记录和远程服务已暂停
              <button class="link" onClick={() => go('settings/privacy')}>
                管理
              </button>
            </div>
          )}
          {page === 'home' ? (
            <Dashboard />
          ) : page === 'reader' ? (
            <Reader detail={part} />
          ) : page === 'study' ? (
            <Library detail={part} />
          ) : page === 'review' ? (
            <Review detail={part} />
          ) : page === 'listen' ? (
            <Listen />
          ) : page === 'growth' ? (
            <Growth />
          ) : page === 'assessment' ? (
            <Assessment />
          ) : page === 'coach' ? (
            <Coach />
          ) : page === 'settings' ? (
            <Settings part={part} />
          ) : (
            <Guide />
          )}
        </div>
      </main>
    </div>
  )
}
function App() {
  const [snap, setSnap] = useState<Snapshot>(),
    [route, setRoute] = useState(currentRoute()),
    [toast, setToast] = useState(''),
    [error, setError] = useState('')
  const timer = useRef(0),
    generation = useRef(0)
  const tab = Number(new URLSearchParams(location.search).get('tab')) || undefined
  const notice = useCallback((text: string) => {
    setToast(text)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(''), 4900)
  }, [])
  const refresh = useCallback(async () => {
    const ticket = ++generation.current
    try {
      const next = await getSnapshot(tab)
      if (ticket === generation.current) {
        setSnap(next)
        setError('')
      }
    } catch (error) {
      setError(speakableError(error))
    }
  }, [tab])
  useEffect(() => {
    if (snap?.info.privacy) speaker.stop()
  }, [snap?.info.privacy])
  useEffect(() => {
    void refresh()
    const routeChange = () => {
      speaker.stop()
      setRoute(currentRoute())
      window.scrollTo(0, 0)
      void refresh()
    }
    let next = 0
    const updated = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (
        (area === 'local' && ('data' in changes || 'config' in changes)) ||
        (area === 'session' && view === 'side')
      ) {
        clearTimeout(next)
        next = window.setTimeout(() => void refresh(), 180)
      }
    }
    const focus = () => void refresh()
    window.addEventListener('hashchange', routeChange)
    window.addEventListener('focus', focus)
    chrome.storage.onChanged.addListener(updated)
    if (view === 'side') chrome.tabs.onActivated.addListener(focus)
    return () => {
      window.removeEventListener('hashchange', routeChange)
      window.removeEventListener('focus', focus)
      chrome.storage.onChanged.removeListener(updated)
      if (view === 'side') chrome.tabs.onActivated.removeListener(focus)
      clearTimeout(next)
    }
  }, [])
  if (!snap)
    return (
      <div class="loading">
        <Brand />
        {error ? (
          <>
            <p>{error}</p>
            <button class="outline" onClick={refresh}>
              重试
            </button>
          </>
        ) : (
          <p>正在打开本机学习库…</p>
        )}
      </div>
    )
  const run: Actions['run'] = async (action, message) => {
    try {
      const result = await action
      await refresh()
      if (message) notice(message)
      return result
    } catch (error) {
      notice(speakableError(error))
      return undefined
    }
  }
  const go = (target: string) => {
    if (view === 'center') location.hash = target
    else
      void request('open', { route: target, tabId: snap.tabId })
        .then(() => {
          if (view === 'popup') window.close()
        })
        .catch((error) => notice(speakableError(error)))
  }
  const profile = async (patch: Partial<Profile>) => {
    await run(request('profile', { patch }), '偏好已保存')
  }
  return (
    <Store.Provider value={{ snap, refresh, notice, go, run, profile }}>
      {view === 'popup' ? <Popup /> : view === 'side' ? <Side /> : <Center route={route} />}
      {toast && (
        <div class="toast" role="status">
          <span>{toast}</span>
          <button aria-label="关闭通知" onClick={() => setToast('')}>
            <X size={15} />
          </button>
        </div>
      )}
    </Store.Provider>
  )
}
render(<App />, document.querySelector('#root')!)
