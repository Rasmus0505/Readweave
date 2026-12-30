import { render } from 'preact'
import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  ChartNoAxesCombined,
  ChevronDown,
  CircleHelp,
  Headphones,
  Home,
  Layers3,
  LockKeyhole,
  Menu,
  MessageSquareText,
  Search,
  Settings2,
  X,
} from 'lucide-preact'
import { getSnapshot, request, speakableError, type Snapshot } from './bridge.ts'
import {
  applyTheme,
  Brand,
  Confirm,
  Dialog,
  Lookup,
  Pack,
  PageTitle,
  Section,
  speaker,
  Store,
  useStore,
  type Actions,
  type Question,
} from './ui.tsx'
import { Home as Dashboard, Growth } from './dashboard.tsx'
import { Assessment, Library, Listen, Review } from './learning.tsx'
import { Coach, Reader, Side } from './reading.tsx'
import { Drill } from './drill.tsx'
import { Settings } from './settings.tsx'
import { Popup } from './popup.tsx'
import { Palette } from './palette.tsx'
import { Welcome } from './welcome.tsx'
import { tongueName } from './tongue.ts'
import { dueCards, type Profile } from './model.ts'

applyTheme()
const view = document.body.dataset.view
const navigation = [
  ['home', '今天', Home],
  ['review', '复习', Layers3],
  ['settings', '设置', Settings2],
] as const
// Still here for whoever wants them, but the web page is where the reading happens.
const more = [
  ['reader', '阅读', BookOpen],
  ['study', '我的表达', BookMarked],
  ['listen', '听说', Headphones],
  ['coach', '英语老师', MessageSquareText],
  ['growth', '成长', ChartNoAxesCombined],
  ['guide', '使用指南', CircleHelp],
] as const
const currentRoute = () => location.hash.slice(1) || 'home'
function Guide() {
  const { go } = useStore()
  const [keys, setKeys] = useState<chrome.commands.Command[]>([])
  useEffect(() => {
    void chrome.commands
      ?.getAll()
      .then(setKeys)
      .catch(() => {})
  }, [])
  return (
    <>
      <PageTitle title="使用指南">先在一个网页上试试，其余的用到再看。</PageTitle>
      <div class="stack guide">
        <Section
          title="网页怎么变"
          action={
            <button class="link" onClick={() => go('settings')}>
              调整 <ArrowRight size={15} />
            </button>
          }
        >
          <p>
            允许访问所有网站以后，你打开的中文网页会自动变成中英混排，不用再点。按钮和菜单也会变，付款、删除这类按钮会保留中文。
          </p>
          <p>
            网页右下角的小条可以切换「日常」「学习」「全英文」。日常约两成英语，学习约三成，全英文是整页英语，指上去看中文。占比和难度可以在设置的「调节」里自己定。
          </p>
          <p>
            不想变的网站，关掉网页右下角的开关，再点「这个网站以后都关」。邮箱、聊天、银行、医疗类网站只在本机改写，文字不会发出去。
          </p>
          <p class="muted">浏览器内置页、扩展商店、你输入的内容、密码和代码不会被读取或修改。</p>
        </Section>
        <Section
          title="读、查、听"
          action={
            <button class="link" onClick={() => go('reader/sample')}>
              打开示例短文 <ArrowRight size={15} />
            </button>
          }
        >
          <p>
            青色细线是织读改写过的地方，绿色粗一点的线是其中值得学的表达。指上去看简短释义，点一下看完整释义和收藏。划选一句话，可以精读整句。
          </p>
          <p>指在任何英语上，都能看到「这里的中文」和整句原文。原文永远是准的，改写只是帮你读。</p>
          <p>
            不想让正文变化，就在插件弹窗里打开「只标注，不改动正文」。不想被打扰，就关掉「悬浮提示」，需要时再点。
          </p>
          <p class="muted">
            查看原文不会被当成「不认识」。选「没看懂」会让后面的内容变简单；「改写有误」只记录质量，不影响难度。
          </p>
        </Section>
        <Section title="更多用法">
          <p>
            <b>开关：</b>网页右下角一直有一个。关掉马上看到原网页，还可以选「这个网站以后都关」。
          </p>
          <p>
            <b>改了哪里：</b>点「改了 N 处」逐个跳过去看。细线可以在「设置 → 外观」换成底色或关掉。
          </p>
          <p>
            <b>双语对照：</b>每段下面加另一种语言，英文网页配中文，中文网页配英语。
          </p>
          <p>
            <b>翻译一句：</b>在网页上选中它。<b>写英语：</b>在输入框里写中文，点旁边的「译成英语」。
          </p>
          <p>
            <b>看视频：</b>视频带字幕时，会自动多一行另一种语言。
          </p>
          <p>
            <b>读文件：</b>PDF、EPUB 电子书和字幕文件，在「阅读书架 → 添加文章」里打开。
          </p>
        </Section>
        <Section title="快捷键">
          <div class="shortcuts">
            {keys
              .filter((command) => command.shortcut)
              .map((command) => (
                <p>
                  <kbd>{command.shortcut}</kbd> {command.description || '打开织读'}
                </p>
              ))}
            <p>
              <kbd>Ctrl</kbd> <kbd>K</kbd> 在学习中心里搜索页面、表达、文章和词典
            </p>
            <p>
              <kbd>Alt</kbd> <kbd>Shift</kbd> <kbd>W</kbd> 在输入框里，把中文译成英语
            </p>
            <p>
              <kbd>Esc</kbd> 收起网页上的浮窗，停止朗读
            </p>
            <p>
              阅读器：<kbd>←</kbd> <kbd>→</kbd> 换段，<kbd>P</kbd> 伴读，<kbd>O</kbd> 原文，<kbd>D</kbd>{' '}
              对照，
              <kbd>N</kbd> 记笔记
            </p>
            <p>
              复习：<kbd>空格</kbd> 看答案，<kbd>1</kbd>–<kbd>4</kbd> 评分，<kbd>Z</kbd> 撤销，<kbd>S</kbd>{' '}
              稍后，
              <kbd>P</kbd> 发音
            </p>
          </div>
          <p class="muted">全局快捷键和别的软件冲突时，可在浏览器的「扩展程序 → 键盘快捷键」里修改。</p>
        </Section>
        <Section title="复习怎么安排">
          <p>
            收藏的表达会按 FSRS 记忆模型安排下次出现：记得越牢，间隔越长。评分按钮上写着各自会隔多久再见。
          </p>
          <p class="muted">成长页里的「读到多少词」按屏幕上出现过的内容统计，不等于读懂，也不是考试成绩。</p>
        </Section>
        <Section
          title="离线和联网"
          action={
            <button class="link" onClick={() => go('settings/models')}>
              连接远程模型 <ArrowRight size={15} />
            </button>
          }
        >
          <p>
            词组改写、整句翻译引擎、查词和复习都在本机完成，不用注册。更自然的整段改写、讲解和批改需要连接 AI
            服务。
          </p>
          <p>
            自动发送正文默认关闭。打开后，会把合适的段落、学习偏好和待复习的词发给你配置的服务。邮箱、聊天、银行和医疗类网站始终不发送。公司内部网站请自己加到「只在本机改写」名单里。
          </p>
        </Section>
        <Section title={`关于织读 ${chrome.runtime.getManifest().version}`}>
          <p>词典来自 ECDICT，正文字体为 Literata 和思源宋体。学习记录存在本机，可以随时导出或删除。</p>
          <a href="THIRD-PARTY-NOTICES.txt" target="_blank" rel="noreferrer">
            第三方许可
          </a>
        </Section>
      </div>
    </>
  )
}
/** Opened from a page in another language. Browsers only start this download from a click on our own page. */
function PackPage({ from }: { from: string }) {
  const { snap, go } = useStore()
  const name = tongueName(from)
  return (
    <main class="pack-page stack">
      <PageTitle title={`让${name}网页变成英语`} />
      <p>翻译由 Chrome 自带的引擎完成，文字不会发出去。每种语言只需要下载一次。</p>
      <Pack from={from} title={name + '翻译'} />
      {snap.engine !== 'available' && snap.engine !== 'unavailable' && (
        <Pack from="zh" title="中文和英语互译" about="看中文释义和中英混排要用到，约 100 MB。" />
      )}
      <p class="muted">下载好以后，回到刚才的网页就行。</p>
      <div>
        <button class="link" onClick={() => go('settings/reading')}>
          其他语言怎么显示 <ArrowRight size={15} />
        </button>
      </div>
    </main>
  )
}
function Center({ route, search }: { route: string; search: () => void }) {
  const { snap, go } = useStore()
  const [page, part] = route.split('/')
  const { data } = snap
  const [menu, setMenu] = useState(false),
    [wide, setWide] = useState(localStorage.getItem('more') === 'open')
  const inside = more.some(([key]) => key === page)
  const due = dueCards(data).length
  if (page === 'welcome') return <Welcome key={route} start={Number(part) || 0} />
  if (page === 'pack') return <PackPage from={part || 'ja'} />
  const label =
    [...navigation, ...more].find(([key]) => key === page)?.[1] ||
    (page === 'drill' ? '每天三分钟' : '校准起点')
  function nav(items: readonly ((typeof navigation)[number] | (typeof more)[number])[]) {
    return items.map(([key, name, Icon]) => (
      <button
        key={key}
        class={key === page ? 'selected' : ''}
        aria-current={key === page ? 'page' : undefined}
        onClick={() => {
          setMenu(false)
          go(key === 'reader' ? 'reader/shelf' : key)
        }}
      >
        <Icon size={17} strokeWidth={1.8} />
        <span>{name}</span>
        {key === 'review' && due > 0 && <b>{due}</b>}
      </button>
    ))
  }
  return (
    <div class="shell">
      <button class="mobile-head" aria-label="打开菜单" onClick={() => setMenu(!menu)}>
        <Menu size={20} />
        <Brand />
        <span>{label}</span>
      </button>
      {menu && <div class="menu-shade" onClick={() => setMenu(false)} />}
      <aside class={'sidebar ' + (menu ? 'open' : '')}>
        <button class="home-logo" aria-label="回到今天" onClick={() => go('home')}>
          <Brand />
        </button>
        <button
          class="search-open"
          onClick={() => {
            setMenu(false)
            search()
          }}
        >
          <Search size={15} />
          搜索 <kbd>{/Mac/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd>
        </button>
        <nav>{nav(navigation)}</nav>
        <nav class="more-nav">
          <button
            aria-expanded={wide || inside}
            onClick={() => {
              localStorage.setItem('more', wide ? '' : 'open')
              setWide(!wide)
            }}
          >
            <ChevronDown size={17} strokeWidth={1.8} class={wide || inside ? 'turned' : ''} />
            <span>更多</span>
          </button>
          {(wide || inside) && nav(more)}
        </nav>
      </aside>
      <main class="main">
        <div class="content" key={page === 'settings' ? page : route}>
          {data.profile.privateMode && (
            <div class="privacy-banner">
              <LockKeyhole size={15} />
              隐私模式已打开：不记录学习，也不联网。
              <button class="link" onClick={() => go('settings/privacy')}>
                管理
              </button>
            </div>
          )}
          {page === 'home' ? (
            <Dashboard />
          ) : page === 'drill' ? (
            <Drill />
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
    [error, setError] = useState(''),
    [palette, setPalette] = useState(false),
    [word, setWord] = useState<string>(),
    [question, setQuestion] = useState<Question & { answer: (yes: boolean) => void }>()
  const timer = useRef(0),
    generation = useRef(0)
  const tab = Number(new URLSearchParams(location.search).get('tab')) || undefined
  const popupTab = useRef<number>()
  const notice = useCallback((text: string) => {
    setToast(text)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(''), 4900)
  }, [])
  const refresh = useCallback(async () => {
    const ticket = ++generation.current
    try {
      if (view === 'popup' && popupTab.current === undefined) {
        const [active] = await chrome.tabs.query({ currentWindow: true, active: true })
        if (active?.id === undefined) throw Error('没有找到当前标签页，请重新打开织读')
        popupTab.current = active.id
      }
      const next = await getSnapshot(popupTab.current ?? tab, view === 'popup')
      if (ticket === generation.current) {
        applyTheme(next.data.profile.theme)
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
      setRoute((previous) => {
        // Moving between settings panels keeps the page where it is.
        if (previous.split('/')[0] !== 'settings' || !currentRoute().startsWith('settings'))
          window.scrollTo(0, 0)
        return currentRoute()
      })
      void refresh()
    }
    let next = 0
    const updated = (_: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' || (area === 'session' && view === 'side')) {
        clearTimeout(next)
        next = window.setTimeout(() => void refresh(), 180)
      }
    }
    const focus = () => void refresh()
    const key = (event: KeyboardEvent) => {
      if (view === 'center' && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        if (!document.querySelector('.dialog')) setPalette(true)
      }
    }
    window.addEventListener('hashchange', routeChange)
    window.addEventListener('focus', focus)
    window.addEventListener('keydown', key)
    chrome.storage.onChanged.addListener(updated)
    if (view === 'side') chrome.tabs.onActivated.addListener(focus)
    return () => {
      window.removeEventListener('hashchange', routeChange)
      window.removeEventListener('focus', focus)
      window.removeEventListener('keydown', key)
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
          <p class="muted">正在打开…</p>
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
    await run(request('profile', { patch }), '已保存')
  }
  const confirm = (question: Question) =>
    new Promise<boolean>((resolve) =>
      setQuestion({
        ...question,
        answer: (yes) => {
          setQuestion(undefined)
          resolve(yes)
        },
      }),
    )
  return (
    <Store.Provider
      value={{ snap, refresh, notice, go, run, profile, confirm, openLookup: (word = '') => setWord(word) }}
    >
      {view === 'popup' ? (
        <Popup />
      ) : view === 'side' ? (
        <Side />
      ) : (
        <Center route={route} search={() => setPalette(true)} />
      )}
      {palette && <Palette close={() => setPalette(false)} />}
      {word !== undefined && (
        <Dialog title="词典" onClose={() => setWord(undefined)}>
          <Lookup initial={word} />
        </Dialog>
      )}
      {question && <Confirm question={question} answer={question.answer} />}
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
