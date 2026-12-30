import { useEffect, useRef, useState } from 'preact/hooks'
import { Dialog, speaker, useStore, useSuggestions } from './ui.tsx'

const pages = [
  ['今天', 'home', '首页 home'],
  ['阅读书架', 'reader/shelf', '文章 阅读 reader'],
  ['粘贴或导入文章', 'reader/paste', '新建 paste import'],
  ['我的表达', 'study', '词库 单词 收藏 words'],
  ['开始复习', 'review', '记忆 review'],
  ['听说', 'listen', '听写 跟读 listen'],
  ['英语老师', 'coach', '提问 对话 coach'],
  ['成长', 'growth', '统计 记录 growth'],
  ['测一下阅读起点', 'assessment', '水平 测试 level'],
  ['阅读与目标', 'settings/reading', '设置 settings'],
  ['词典', 'settings/dictionaries', '导入 mdx stardict 柯林斯 牛津 朗文 dictionary'],
  ['外观', 'settings/look', '深色 主题 字体 dark theme'],
  ['语音', 'settings/voice', '设置 发音 voice'],
  ['远程模型', 'settings/models', '设置 接口 密钥 api'],
  ['隐私与网站', 'settings/privacy', '设置 权限 privacy'],
  ['数据与备份', 'settings/data', '导入 导出 备份 export'],
  ['使用指南', 'guide', '帮助 快捷键 help'],
]
type Item = { group: string; title: string; detail: string; run: () => void }
export function Palette({ close }: { close: () => void }) {
  const { snap, go, openLookup } = useStore()
  const [query, setQuery] = useState(''),
    [picked, setPicked] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const term = query.trim().toLowerCase()
  const words = useSuggestions(query)
  const has = (...fields: string[]) => fields.some((field) => field.toLowerCase().includes(term))
  const items: Item[] = [
    ...pages
      .filter(([title, , keywords]) => !term || has(title, keywords))
      .slice(0, term ? 5 : 8)
      .map(([title, route]) => ({ group: '前往', title, detail: '', run: () => go(route) })),
    ...(term
      ? [
          ...Object.values(snap.data.cards)
            .filter((card) => card.saved && has(card.word, card.meaning, card.note))
            .sort((first, second) => first.word.length - second.word.length)
            .slice(0, 5)
            .map((card) => ({
              group: '我的表达',
              title: card.word,
              detail: card.meaning.split('\n')[0],
              run: () => go('study/' + encodeURIComponent(card.id)),
            })),
          ...Object.values(snap.data.articles)
            .filter((article) => has(article.title, article.site))
            .slice(0, 4)
            .map((article) => ({
              group: '文章',
              title: article.title,
              detail: article.site,
              run: () => go('reader/' + article.id),
            })),
          ...words
            .slice(0, 5)
            .map((word) => ({
              group: word.close ? '词典里拼写相近的' : '词典',
              title: word.word,
              detail: word.meaning,
              run: () => openLookup(word.word),
            })),
        ]
      : []),
  ]
  const current = Math.min(picked, items.length - 1)
  useEffect(() => {
    list.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' })
  }, [current])
  function choose(item?: Item) {
    if (!item) return
    speaker.stop()
    close()
    item.run()
  }
  return (
    <Dialog bare title="搜索" onClose={close}>
      <input
        role="combobox"
        aria-expanded="true"
        aria-controls="palette-list"
        aria-activedescendant={items.length ? `palette-${current}` : undefined}
        aria-label="搜索页面、表达、文章和词典"
        placeholder="搜索页面、表达、文章，或查一个词"
        value={query}
        onInput={(event) => {
          setQuery(event.currentTarget.value)
          setPicked(0)
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            if (items.length)
              setPicked((current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length)
          } else if (event.key === 'Enter' && !event.isComposing) {
            event.preventDefault()
            choose(items[current])
          }
        }}
      />
      <div class="suggestions" role="listbox" id="palette-list" ref={list}>
        {items.map((item, index) => (
          <>
            {item.group !== items[index - 1]?.group && <div class="group">{item.group}</div>}
            <button
              role="option"
              id={`palette-${index}`}
              aria-selected={index === current}
              tabIndex={-1}
              class={index === current ? 'on' : ''}
              onMouseMove={() => setPicked(index)}
              onClick={() => choose(item)}
            >
              <b>{item.title}</b>
              <small>{item.detail}</small>
            </button>
          </>
        ))}
        {!items.length && <p class="group">没有找到「{query.trim()}」。换个拼写，或直接输入中文意思。</p>}
      </div>
    </Dialog>
  )
}
