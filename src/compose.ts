import {
  article,
  interfaceLabels,
  lexicon,
  longestTerm,
  past,
  plural,
  simplified,
  type Kind,
  type Term,
} from './lexicon.ts'

/** A stretch of Chinese that has one natural English counterpart in this sentence. */
export type Unit = { start: number; end: number; english: string; weight: number; noun?: boolean }
export type Phrases = { get(source: string): string | undefined; longest: number }
type Token = {
  start: number
  end: number
  text: string
  terms?: Partial<Record<Kind, Term>>
  phrase?: string
}
type Noun = { end: number; english: string; size: number; bare: boolean; group?: boolean }

const segmenter =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh-CN', { granularity: 'word' }) : undefined
const measures =
  '个款家种位项部本篇张条台件座辆场所支只份名类首间套片段则枚颗处门期届批组道块杯瓶碗架艘栋幅封代层排根双'
const digits: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
}
const spelled = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ')
const months = 'January February March April May June July August September October November December'.split(
  ' ',
)
const numeral = '(?:\\d+(?:,\\d{3})*(?:\\.\\d+)?|[零一二两三四五六七八九十百千]+)[万亿]?'
const determiners: [RegExp, string, 'one' | 'many' | 'any'][] = [
  [new RegExp(`^这(?:一)?[${measures}次]`), 'this', 'one'],
  [new RegExp(`^那(?:一)?[${measures}次]`), 'that', 'one'],
  [/^这些/, 'these', 'many'],
  [/^那些/, 'those', 'many'],
  [new RegExp(`^这几[${measures}]`), 'these', 'many'],
  [new RegExp(`^每(?:一)?[${measures}]`), 'every', 'one'],
  [new RegExp(`^另一[${measures}]`), 'another', 'one'],
  [new RegExp(`^某(?:一)?[${measures}]`), 'a certain', 'one'],
  [new RegExp(`^第一[${measures}]`), 'the first', 'one'],
  [new RegExp(`^第二[${measures}]`), 'the second', 'one'],
  [new RegExp(`^第三[${measures}]`), 'the third', 'one'],
  [new RegExp(`^(?:好)?几[${measures}]`), 'several', 'many'],
  [new RegExp(`^多[${measures}]`), 'several', 'many'],
  [/^(?:很多|许多|不少)/, 'many', 'many'],
  [/^大量的?/, 'a large number of', 'many'],
  [/^一些/, 'some', 'any'],
  [/^有些/, 'some', 'any'],
  [/^所有的?/, 'all', 'any'],
  [/^其他的?/, 'other', 'many'],
  [/^各种/, 'all kinds of', 'many'],
  [/^任何/, 'any', 'any'],
  [new RegExp(`^一[${measures}]`), 'a', 'one'],
  [/^我们的/, 'our', 'any'],
  [/^他们的|^她们的|^它们的/, 'their', 'any'],
  [/^你们的|^你的|^您的/, 'your', 'any'],
  [/^我的/, 'my', 'any'],
  [/^他的/, 'his', 'any'],
  [/^她的/, 'her', 'any'],
  [/^它的/, 'its', 'any'],
]
const nationality: Record<string, string> = {
  China: 'Chinese',
  'the United States': 'American',
  'the UK': 'British',
  France: 'French',
  Germany: 'German',
  Japan: 'Japanese',
  'South Korea': 'South Korean',
  Russia: 'Russian',
  India: 'Indian',
  Canada: 'Canadian',
  Australia: 'Australian',
  Italy: 'Italian',
  Spain: 'Spanish',
  Europe: 'European',
  Asia: 'Asian',
  Africa: 'African',
  Mexico: 'Mexican',
  Brazil: 'Brazilian',
  Turkey: 'Turkish',
}
// A bare noun naming a group of people is general in Chinese, so English needs the plural.
const groups = /(?:者|员|师|家|友|民|客|众|生|迷|人|用户|客户|粉丝|伙伴|厂商|商|朋友|孩子|儿童)$/
// "管理系统" is a compound, "管理城市" is a verb with an object. These heads make the first reading safe.
const heads =
  /^(?:系统|方法|人员|中心|时间|经验|能力|质量|计划|工具|过程|流程|环境|团队|部门|机构|平台|成本|数据|结果|报告|项目|技术|方式|目标|问题|压力|效率|机会|模式|领域|标准|内容|软件|设备|记录|需求|水平|习惯|技巧|策略|方案|公司|行业|市场|费用|活动|课程|教程|材料|资料|程序|功能|阶段|基础|基地|范围|速度|体系|框架|模型|中文|地点|场景|任务|社区|网站|政策|规则|制度|机制|实验|论文|比赛|节目|作品|人群|对象|空间|价格|报道|商品)$/
const doings =
  /^(?:攻击|管理|开发|设计|测试|维护|建设|改造|升级|控制|检测|分析|监控|运营|销售|采购|招聘|培训|采访|打击|保护|处理|安装|配置)$/
// Words that can stand right before or after an English phrase. Any other neighbour may be the rest of a compound.
const frame = new Set(
  `的 了 是 在 和 与 及 或 把 被 对 从 向 给 让 为 到 用 以 有 没 无 不 也 都 就 还 又 再 很 最 更 将 由 等 会 能 要 可 应 该 需 想 说 看 做 买 卖 吃 喝 去 来 上 里 中 内 外 后 前 时 已 正 才 却 仍 便 则 均 只 太 真 并 而 但 所 使 令 跟 同 于 比 如 按 靠 像 叫 带 送 选 换 修 建 造 搞 玩 打 放 收 写 读 听 学 找 拿 过 着 得 我 你 他 她 它 您 这 那 每 请 至 自 经 随 因 且 故 之 其 此 吗 吧 呢 啊 曾 未 必 可 即 是否 能否 如何 怎么 怎样 为何 为什么 什么 哪些 哪个 谁
  成为 变成 作为 属于 位于 来自 用于 基于 关于 对于 由于 至于 等于 高于 低于 大于 小于 有关 没有 还有 具有 含有 带有 只有 都有 也有 就有 存在 出现 发生 进行 展开 开展 进入 走进 来到 前往 回到 走向 面向 针对 围绕 有着 有人 认为 觉得 感到 觉得 以为 表示 指出 强调 透露 称 称为 叫做 看到 听到 见到 遇到 碰到 感觉 看来 看起来 听说 希望 喜欢 讨厌 需要 应该 应当 必须 可以 能够 可能 不能 不会 不可 不得 无法 不用 不要 不再 不是 不同于 就是 也是 还是 都是 而是 正是 便是 即是 只是 但是 或是 可是 于是 要是 是否 而不是 我们 你们 他们 她们 它们 自己 咱们 本人 对方 双方 有些 某些 这些 那些 这个 那个 这样 那样 这种 那种 如此 这里 那里 哪里 其中 其他 其它 其余 之间 之中 之内 之外 之后 之前 以来 以后 以前 以上 以下 以内 以外 上面 下面 里面 外面 前面 后面 当中 期间 方面 同时 时候 之一 等等 起来 下来 出来 下去 过来 过去 出去 上去 进去 所有 一切 任何 各种 各类 各个 多种 多个 不仅 不但 不只 而且 并且 以及 或者 还是 因为 所以 因此 如果 虽然 但是 不过 然而 尽管 即使 只要 只有 除了 除非 无论 不论 不管 为了 以便 随着 根据 按照 通过 经过 依靠 借助 凭借 利用 围绕 带来 带动 引发 引起 导致 造成 产生 形成 构成 组成 促使 使得 迫使 取得 赢得 获得 得到 受到 遭到 遭遇 遇上 迎来 失去 缺少 缺乏 充满 占据 占 拥有 涉及 包括 包含 涵盖 覆盖 超过 达到 达成 接近 相当于 意味着 代表 体现 反映 显示 表明 证明 说明 揭示 展现 呈现 突出 介绍 提到 提出 提供 给出 发出 作出 做出 推出 列出 指 即 正在 已经 曾经 一直 仍然 依然 仍旧 始终 永远 经常 常常 往往 通常 总是 有时 偶尔 突然 忽然 逐渐 逐步 慢慢 不断 持续 继续 开始 停止 终于 最终 最后 首先 其次 然后 接着 随后 立即 马上 立刻 赶紧 尽快 及时 随时 几乎 完全 非常 十分 特别 尤其 极其 相当 比较 更加 越来越 稍微 有点 有一点 确实 其实 当然 显然 似乎 好像 大概 大约 或许 也许 恐怕 究竟 到底 居然 竟然 甚至 反而 至少 至多 仅仅 主要 基本 一般 直接 间接 自动 主动 被动 重新 再次 一起 共同 分别 各自 互相 相互 彼此 单独 独自 亲自 正式 公开 全面 深入 进一步 大幅 显著 明显 快速 迅速 也会 就会 都会 还会 也能 都能 就能 才能 只能 可能会 将会 正被 已被 也被 知道 相信 发现 了解 理解 记得 忘记 明白 决定 选择 打算 准备 尝试 试图 努力 负责 参与 参加 加入 离开 支持 反对 帮助 允许 禁止 要求 建议 鼓励 阻止 避免 防止 解决 处理 应对 面对 面临 改变 影响 提高 提升 增加 减少 降低 扩大 缩小 加强 减弱 保持 维持 保护 保障 促进 推动 推进 实现 完成 建立 创建 创造 制造 生产 开发 研发 设计 制定 实施 执行 采取 采用 使用 应用 运用 适用 适用于 用来 寻找 查找 搜索 查看 观察 观看 阅读 学习 教 研究 分析 讨论 交流 分享 传播 发布 公布 宣布 发表 上线 升级 更新 修复 优化 调整 修改 删除 添加 安装 下载 打开 关闭 启动 运行 连接 购买 出售 销售 投资 投入 支付 花费 消费 享受 体验 感受 欣赏 参观 访问 游览 旅行 出发 到达 抵达 返回 居住 生活 工作 上班 下班 休息 睡觉 吃饭 需 须 便于 有助于 致力于 取决于 不如 比如 例如 诸如 譬如 包 括 而言 来说 来看 来讲 而已 罢了 如下 多少 几乎 全部 大部分 部分 许多 很多 不少 大量 少量 足够 一个 一种 一些 一下 一样 一定 不一定 一点 一次 有的 是的 似的 真的 别的 新的 大的 小的 好的 吃 等到 直到 直至 截至 自从 自 从而 进而 然而 并 并非 并不 并没有 从未 从来 从来没有 尚未 还没 还没有 没 没人 没什么 也没有 都没有 也不 都不 就不 才 刚 刚刚 刚才 正好 恰好 恰恰 尽量 尽可能 干脆 只好 不得不 难以 易于 容易 值得 愿意 敢 肯 必将 即将 将要 快要 有望 预计 预期 估计 计算 位居 高达 多达 仅 共 共有 总共 一共 平均 每 约 逾 近 超 达 增长 下降 上涨 下跌 上升 减 增 降至 升至 增至`.split(
    /\s+/,
  ),
)
// Two-character verbs taken from the glosses of the bundled ECDICT data.
for (const word of `放弃 折磨 激怒 包围 平息 引起 认为 弄脏 展开 产生 改变 覆盖 忍受 提出 预示 禁止 注视 胜过 利用 整理 淹没 加强 伸出 减弱 促进 玷污 隐藏 达到 符合 打扮 表明 抓住 缠绕 想象 引诱 表示 招致 恐吓 修补 削弱 掠过 压制 迷住 曲解 裂开 培养 解开 放松 安置 强调 参加 掩饰 遮蔽 规定 散发 延伸 闲荡 发表 公布 打算 宣布 任命 确定 交换 围绕 擦亮 脱落 引导 哄骗 丢弃 克服 花费 剥夺 猛冲 描绘 了解 运用 推翻 搜索 提供 出租 刺穿 通过 修改 鼓励 安排 唤起 告发 贬低 渗出 犯错 叫喊 迫使 构成 挤进 排斥 击败 避开 驾驶 打开 发出 从事 超越 消磨 忽略 践踏 怂恿 杀死 推迟 容许 授予 纠缠 照亮 怀有 乞讨 掩盖 榨取 支付 催促 喜欢 搅拌 环绕 澄清 弄乱 弄皱 起皱 溺爱 垄断 腐烂 退缩 挥霍 松开 尾随 教育 喷射 招待 点燃 实践 反映 假设 体现 点缀 发动 偷懒 分享 资助 刷新 邻接 重读 勾引 给予 面对 唤醒 醒来 呈现 作证 防止 抵消 错过 变成 鼓起 建立 蹦跳 感染 兑换 逃脱 珍爱 愿意 盘旋 凝结 倒塌 折叠 图谋 包括 带领 收割 越过 衰落 吞没 透露 替换 滴下 躲避 飞跑 遗漏 节省 放射 诱捕 变平 赞扬 展现 飘动 敬畏 供给 得到 开动 压榨 寻找 取笑 乱砍 料想 涉及 激发 发亮 穿过 知道 依赖 告密 翻倒 认出 高耸 回报 替代 遵守 承担 容纳 陪伴 导致 校准 猜想 埋伏 总计 附加 声称 骚扰 答应 中和 质问 照顾 削减 打包 打败 安装 凝固 穿透 漂白 乘船 钻孔 糟蹋 镶边 闲聊 压倒 磨光 埋葬 爱抚 运送 切开 挖空 赋予 捣碎 收藏 显露 传达 创作 压紧 视为 仿造 掩护 退却 种植 损坏 拨弄 开除 防护 预定 熄灭 吐出 散开 跟踪 捐赠 驱使 铭记 列举 根除 擦掉 试图 挖出 张开 加快 支吾 设想 触摸 以为 弥漫 供应 精炼 剥落 飘扬 扫视 游荡 朝向 作呕 提到 垂下 升起 拥有 行走 跃过 钉住 指出 侵袭 篡改 编织 敲钟 位于 闲混 改写 刺入 密封 允诺 重申 撤回 记得 回响 崇敬 摆脱 阻挠 转弯 承受 留意 追溯 欺负 权衡 停泊 预订 带来 作战 梳理 介意 清理 笼罩 压扁 相比 划分 写作 隐瞒 实施 冻结 称呼 想要 注定 区分 讲述 定居 浸泡 拖拉 排出 引出 主持 独占 树立 吸取 忘记 放映 填充 着火 推广 剩下 磨碎 持有 嵌入 引入 栖息 继承 告诉 提醒 加入 造成 销售 意欲 发霉 赢得 开启 拼凑 撬动 迎接 公认 深思 还原 行驶 对待 渐变 重视 揭开 拉开 退出 伴随 增添 告诫 提倡 生病 宣称 显得 欣赏 靠近 武装 附上 附属 变得 栽种 应该 属于 合适 围困 跨越 促使 冒泡 缓冲 兑现 记载 赶上 居中 封闭 搜集 作曲 攻克 破除 投稿 应付 相交 下放 申报 存放 值得 消化 找到 碎裂 分发 吻合 丢失 剔除 牢记 浮动 劫掠 创立 积累 融合 使得 穿戴 驾驭 听说 加剧 变大 劫持 占据 赶紧 设定 挤入 铺设 找出 误导 安放 向东 无视 带有 巡视 支援 出汗 管制 实习 促成 获胜 创办 收回 挽回 整形 拦住 耗费 看见 查看 签名 求解 轮换 遭受 总结 合成 取暖 懂得 拆散`.split(
  ' ',
))
  frame.add(word)
// These read as nouns only after "this", "an important" and so on; alone they are usually verbs.
const guarded = new Set(
  '期间 结果 来源 范围 国家 建议 选择 决定 限制 承诺 备份 编辑 代表 领导 导演 通知 评论 订阅 规定 计划 记录 冲突 威胁 收入 变化 比赛 聚会 报告 指南 传统 手术 组织 标准 方案'
    .split(' ')
    .filter((word) => !['比赛', '报告', '手术', '方案', '标准', '收入', '冲突', '指南'].includes(word)),
)
const family =
  /^(?:母亲|父亲|妈妈|爸爸|父母|儿子|女儿|哥哥|弟弟|姐姐|妹妹|丈夫|妻子|家人|孩子|朋友|老师|同事|同学|老板|室友|邻居)$/
const possessive: Record<string, string> = {
  我: 'my',
  你: 'your',
  您: 'your',
  他: 'his',
  她: 'her',
  我们: 'our',
  你们: 'your',
  他们: 'their',
  她们: 'their',
}
const degree: Record<string, string> = {
  很: 'very',
  非常: 'very',
  十分: 'very',
  特别: 'really',
  格外: 'especially',
  比较: 'fairly',
  相当: 'quite',
  不太: 'not very',
  更: 'more',
  更加: 'more',
  最: 'most',
  越来越: 'more and more',
}
const graded: Record<string, [string, string]> = {
  big: ['bigger', 'biggest'],
  small: ['smaller', 'smallest'],
  high: ['higher', 'highest'],
  low: ['lower', 'lowest'],
  long: ['longer', 'longest'],
  short: ['shorter', 'shortest'],
  fast: ['faster', 'fastest'],
  slow: ['slower', 'slowest'],
  good: ['better', 'best'],
  bad: ['worse', 'worst'],
  clean: ['cleaner', 'cleanest'],
  deep: ['deeper', 'deepest'],
  light: ['lighter', 'lightest'],
  large: ['larger', 'largest'],
  wide: ['wider', 'widest'],
  heavy: ['heavier', 'heaviest'],
  thin: ['thinner', 'thinnest'],
  thick: ['thicker', 'thickest'],
  bright: ['brighter', 'brightest'],
  dark: ['darker', 'darkest'],
  healthy: ['healthier', 'healthiest'],
  happy: ['happier', 'happiest'],
  lazy: ['lazier', 'laziest'],
  narrow: ['narrower', 'narrowest'],
  smooth: ['smoother', 'smoothest'],
  great: ['greater', 'greatest'],
  cheap: ['cheaper', 'cheapest'],
  cold: ['colder', 'coldest'],
  hot: ['hotter', 'hottest'],
  safe: ['safer', 'safest'],
  easy: ['easier', 'easiest'],
  simple: ['simpler', 'simplest'],
  strong: ['stronger', 'strongest'],
  weak: ['weaker', 'weakest'],
  clear: ['clearer', 'clearest'],
  smart: ['smarter', 'smartest'],
  young: ['younger', 'youngest'],
  new: ['newer', 'newest'],
  old: ['older', 'oldest'],
  busy: ['busier', 'busiest'],
  early: ['earlier', 'earliest'],
  rich: ['richer', 'richest'],
  quiet: ['quieter', 'quietest'],
  warm: ['warmer', 'warmest'],
  close: ['closer', 'closest'],
  hard: ['harder', 'hardest'],
}
const modals: [RegExp, string, boolean?][] = [
  [/^不可以|^不能够?/, "can't"],
  [/^无法/, "can't"],
  [/^可以|^能够/, 'can'],
  [/^能(?!源|力|量|耐|干|否)/, 'can'],
  [/^不应该|^不应当/, "shouldn't"],
  [/^应该|^应当/, 'should'],
  [/^必须|^一定要/, 'must'],
  [/^可能会/, 'may'],
  [/^将会/, 'will'],
  [/^不会/, "won't"],
  [/^不需要/, "don't need to", true],
  [/^需要/, 'need to', true],
  [/^不想/, "don't want to", true],
  [/^想要?/, 'want to', true],
  [/^打算/, 'plan to', true],
  [/^请勿|^不要/, "don't"],
  [/^请/, 'please'],
]
const trailing: Record<string, string> = {
  直接: 'directly',
  自动: 'automatically',
  免费: 'for free',
  快速: 'quickly',
  迅速: 'quickly',
  轻松: 'easily',
  随时: 'at any time',
  提前: 'in advance',
  按时: 'on time',
  独立: 'independently',
  单独: 'separately',
  一起: 'together',
  重新: 'again',
}
const periods: [RegExp, string][] = [
  [/^个?小时/, 'hour'],
  [/^分钟/, 'minute'],
  [/^秒钟?/, 'second'],
  [/^天(?!气|空|然|津|下|才|文|生)/, 'day'],
  [/^个?星期(?![一二三四五六日天])|^周(?![一二三四五六日边围岁年])/, 'week'],
  [/^个月/, 'month'],
  [/^年(?!级|代|度|轻|龄|货|底|初|终|夜)/, 'year'],
]
const units: [RegExp, string, string][] = [
  [/^公里/, 'kilometer', 'kilometers'],
  [/^厘米/, 'centimeter', 'centimeters'],
  [/^毫米/, 'millimeter', 'millimeters'],
  [/^米(?!饭|粉|线|其|兰)/, 'meter', 'meters'],
  [/^公斤|^千克/, 'kilogram', 'kilograms'],
  [/^(?:多)?人(?!民|们|口|类|工|次|员|生|均|气)/, 'person', 'people'],
  [/^元(?!素|旦|宵|件|首)/, 'yuan', 'yuan'],
  [/^美元/, 'US dollar', 'US dollars'],
  [/^倍/, 'times', 'times'],
]
const suffixes =
  /^(?:性|化|者|家|师|员|学|界|式|型|族|长|部|局|院|社|群|版|类|率|量|感|度|力|圈|党|股|站|店|馆|机|车|器|法|论|化的|处|科|所|厅|室|城|镇|县|村|市|区|省|州|路|街|桥|山|湖|河|岛|寺|庙|门|杯|奖|展|节|日报|晚报|集团|大学|学院|银行|证券|出版社|委员会|协会|联盟|公司)$/

function numberOf(text: string) {
  const scale = text.endsWith('亿') ? 1e8 : text.endsWith('万') ? 1e4 : 1
  const body = scale === 1 ? text : text.slice(0, -1)
  // 二三十 and 一九九八 are neither.
  if (/[一二两三四五六七八九]{2}/.test(body) && !guess.test(text)) return Number.NaN
  if (/^\d/.test(body)) return Number(body.replace(/,/g, '')) * scale
  let total = 0,
    current = 0
  for (const char of body) {
    const unit = { 十: 10, 百: 100, 千: 1000 }[char]
    if (unit) {
      total += (current || 1) * unit
      current = 0
    } else current = digits[char] ?? Number.NaN
  }
  return (total + current) * scale
}
/** 两三 and 四五 are guesses, not figures. */
const guess = /^([一二两三四五六七八])([二三四五六七八九])$/
function sayNumber(value: number, written: string) {
  const pair = written.match(guess)
  if (pair) return `${spelled[digits[pair[1]]]} or ${spelled[digits[pair[2]]]}`
  if (/^\d[\d,.]*$/.test(written)) return written
  if (Number.isInteger(value) && value <= 12) return spelled[value]
  // Exact, because a reader may rely on the figure.
  const short = (amount: number) => String(Number(amount.toFixed(9)))
  if (value >= 1e9) return short(value / 1e9) + ' billion'
  if (value >= 1e6) return short(value / 1e6) + ' million'
  return value.toLocaleString('en-US', { maximumFractionDigits: 2 })
}
const han = /[\u3400-\u9fff]/
/** Places, companies and other names keep their capital in the middle of a sentence. */
export const properNames = new Set(
  Array.from(lexicon.values()).flatMap((terms) => (terms.name ? [terms.name.english.split(' ')[0]] : [])),
)
export const hanCount = (text: string) => text.match(/[\u3400-\u9fff]/g)?.length || 0

function tokenize(text: string, phrases: Phrases) {
  const edges = new Set<number>([0, text.length])
  if (segmenter) for (const part of segmenter.segment(text)) edges.add(part.index)
  else for (let index = 0; index < text.length; index++) edges.add(index)
  const tokens: Token[] = []
  const reach = Math.max(longestTerm, phrases.longest)
  let start = 0
  while (start < text.length) {
    let stop = 0,
      token: Token | undefined
    if (han.test(text[start]))
      for (let end = Math.min(text.length, start + reach); end > start; end--) {
        if (!edges.has(end)) continue
        const source = text.slice(start, end)
        const terms = lexicon.get(source),
          phrase = phrases.get(source)
        if (!terms && !phrase) continue
        token = { start, end, text: source, terms, phrase }
        stop = end
        break
      }
    if (!token) {
      stop = start + 1
      while (stop < text.length && !edges.has(stop)) stop++
      token = { start, end: stop, text: text.slice(start, stop) }
    }
    tokens.push(token)
    start = stop
  }
  return { tokens, edges }
}

/** Entries that are complete statements only fit where a whole clause stood. */
export const clauseStart = /^(?:I |The (?:match|meeting|weather)|This coffee|so I )/
/** Every stretch of this text that can turn into English without guessing. Overlapping readings are left out. */
/** In 睡眠和健康的关系 the last three words are not a phrase of their own: it is about two things. */
const between = /[和与跟同及、].{1,8}的(?:关系|联系|区别|差别|差异|差距|不同|矛盾|平衡|冲突|界限)$/
export function findUnits(source: string, phrases: Phrases): Unit[] {
  const text = simplified(source)
  return allUnits(source, phrases).filter(({ start, end }) => {
    const said = text.slice(start, end)
    return !/.的../.test(said) || between.test(said) || !between.test(text.slice(Math.max(0, start - 1), end))
  })
}
function allUnits(source: string, phrases: Phrases): Unit[] {
  const text = simplified(source)
  if (!han.test(text) || text.length !== source.length) return []
  // A reference list names books and publishers, which keep their own names.
  if (/\[[MJDNCRZ](?:\/OL)?\]|\bISBN\b|\bdoi\b/.test(text)) return []
  const { tokens, edges } = tokenize(text, phrases)
  const at = new Map(tokens.map((token, index) => [token.start, index]))
  const indexAt = (offset: number) => at.get(offset) ?? -1
  const isNoun = (token?: Token) => !!(token?.terms?.thing || token?.terms?.matter || token?.terms?.nominal)
  const plain = (token?: Token) => !token || !han.test(token.text)
  const known = (token?: Token) => plain(token) || !!token!.terms || !!token!.phrase || token!.text === '的'
  /** False when an unknown neighbour may belong to the same compound, as in 自|定义 or 抗日|战争. */
  const open = (token: Token | undefined, side: 'left' | 'right') => {
    if (plain(token) || (frame.has(token!.text) && !(side === 'right' && token!.terms?.verb))) return true
    const terms = token!.terms
    // 供应链|攻击, 数据|管理: the verb is the second half of a compound.
    if (side === 'left' && /^(?:调查|搜索|统计|检索)$/.test(token!.text)) return false
    if (side === 'right' && doings.test(token!.text)) return false
    if (terms?.verb) return side === 'left' || !/^的/.test(text.slice(token!.end))
    if (terms?.link || terms?.moment) return true
    if (terms?.adverb && (side === 'left' || !terms.adjective)) return true
    // A place or a noun on the left would leave half a compound behind: 中国|市场, 电脑|系统.
    if (side === 'left') return false
    return !!terms?.adjective || !!terms?.nominal || /^(?:一|二|两|三|几|第|\d)/.test(token!.text)
  }
  const clauseBefore = (offset: number) => text.slice(0, offset).match(/[^，。！？；,.!?;\n]*$/)![0]
  const inTitle = (offset: number) => {
    const open = text.lastIndexOf('《', offset)
    return open >= 0 && text.lastIndexOf('》', offset - 1) < open
  }

  const joinable = (token: Token) =>
    heads.test(token.text) ||
    groups.test(token.text) ||
    /(?:厂|店|公司|市场|学校|医院|价格|问题|系统|设备|政策|发展|增长|需求|供应|安全|质量|管理|服务|保护|污染|变化|消费|投资|改革|创新|合作|交流|教育|研究|设计|开发|生产|制造)$/.test(
      token.text,
    )

  function noun(offset: number): Noun | undefined {
    let cursor = offset,
      det = '',
      count: 'one' | 'many' | 'any' | '' = '',
      superlative = false
    for (const [pattern, word, number] of determiners) {
      const match = text.slice(cursor, cursor + 8).match(pattern)
      if (!match || (!edges.has(cursor + match[0].length) && indexAt(cursor + match[0].length) < 0)) continue
      det = word
      count = number
      cursor += match[0].length
      break
    }
    if (!det) {
      const match = text.slice(cursor, cursor + 12).match(new RegExp(`^(${numeral})(多)?[${measures}]`))
      const value = match ? numberOf(match[1]) : 0
      if (match && value >= 2 && indexAt(cursor + match[0].length) >= 0) {
        det = (match[2] ? 'more than ' : '') + sayNumber(value, match[1])
        count = 'many'
        cursor += match[0].length
      }
    }
    const opening = indexAt(offset)
    if (
      !det &&
      opening >= 0 &&
      possessive[tokens[opening].text] &&
      family.test(tokens[opening + 1]?.text || '')
    ) {
      det = possessive[tokens[opening].text]
      count = 'any'
      cursor = tokens[opening].end
    }
    if (!det && !open(tokens[opening - 1], 'left')) return
    const parts: string[] = []
    let owner = '',
      head: { english: string; many: string; mass: boolean; person: boolean } | undefined,
      size = 0
    for (let index = indexAt(cursor); index >= 0 && index < tokens.length && size < 5;) {
      const token = tokens[index],
        next = tokens[index + 1],
        after = tokens[index + 2]
      const linked = next?.text === '的' ? after : next
      const nounAhead = isNoun(linked) || (!!linked?.phrase && !linked.terms)
      const grade = degree[token.text]
      if (grade && next?.terms?.adjective && tokens[index + 2]?.text === '的' && isNoun(tokens[index + 3])) {
        const word = next.terms.adjective.english
        if (grade === 'most') {
          parts.push(graded[word]?.[1] || 'most ' + word)
          superlative = true
        } else parts.push(grade === 'more' ? graded[word]?.[0] || 'more ' + word : `${grade} ${word}`)
        index += 3
        cursor = tokens[index].start
        size++
        continue
      }
      const adjective = token.terms?.adjective
      if (
        adjective &&
        !parts.length &&
        !det &&
        next?.text === '的' &&
        /[我你他她们]$/.test(text.slice(0, token.start))
      )
        return
      // 这座城市的原因: the measure word counts the city, so 城市 is the thing itself, not "urban".
      // 熟悉处理器 is to know processors well.
      if (/^(?:熟悉|满意|习惯)$/.test(token.text) && next?.text !== '的') return
      const itself = !!token.terms?.thing && next?.text === '的' && token.text !== '基础'
      if (
        adjective &&
        !itself &&
        nounAhead &&
        (next!.text === '的' || !token.terms!.matter || linked!.terms)
      ) {
        parts.push(adjective.english)
        cursor = linked!.start
        index = indexAt(cursor)
        size++
        continue
      }
      const name = token.terms?.name
      if (name && !det && !parts.length && next?.text === '的' && isNoun(after)) {
        owner = name.english + (name.english.endsWith('s') ? "'" : "'s")
        cursor = after!.start
        index += 2
        size++
        continue
      }
      if (name && !owner && isNoun(next)) {
        parts.push(nationality[name.english] || name.english.replace(/^the /, ''))
        cursor = next!.start
        index++
        size++
        continue
      }
      const { thing, matter, nominal } = token.terms || {}
      const doing = next?.terms?.nominal && !next.terms.thing && !next.terms.matter
      const compound =
        isNoun(next) &&
        (!doing || plain(after) || /^(?:的|、|和|与|及|或|是|中|等|也|都|已|将|对|带来)$/.test(after!.text))
      if (
        (thing || matter) &&
        !guarded.has(token.text) &&
        compound &&
        joinable(next!) &&
        !next!.terms!.adjective
      ) {
        parts.push((thing || matter)!.english.replace(/^the /, ''))
        cursor = next!.start
        index++
        size++
        continue
      }
      if (nominal && !thing && !matter && next && heads.test(next.text) && isNoun(next)) {
        if (text[token.start - 1] === '在' || /[来去]$/.test(text.slice(0, token.start))) return
        parts.push(nominal.english)
        cursor = next.start
        index++
        size++
        continue
      }
      // The last word of the phrase.
      const modified = !!(det || owner || parts.length)
      // 自由的百科全书: an adjective whose noun is not in the list.
      if (!modified && next?.text === '的' && token.terms?.adjective && !thing) return
      if (!modified && next) {
        // 习惯了, 来源于 and 人类发展指数: the word is a verb here, or the first half of a name.
        if (/^[了着于过]/.test(next.text) || next.text === '上网') return
        if (next.terms?.nominal && after && !plain(after) && !frame.has(after.text) && !after.terms?.verb)
          return
      }
      // 版 权 所 有, set with spaces between the letters.
      if (
        token.text.length === 1 &&
        /[\u3400-\u9fff] $/.test(text.slice(0, token.start)) &&
        /^ [\u3400-\u9fff]/.test(text.slice(token.end))
      )
        return
      if (token.text.length === 1 && !modified && !(known(tokens[index - 1]) && known(next))) return
      if (!open(next, 'right') || (next && suffixes.test(next.text) && !frame.has(next.text))) return
      if (!modified && (guarded.has(token.text) || (token.terms?.verb && !matter))) return
      if (thing)
        head = { english: thing.english, many: plural(thing), mass: false, person: groups.test(token.text) }
      else if (matter) head = { english: matter.english, many: '', mass: true, person: false }
      else if (nominal && modified) {
        if (next && (/^[了着过得地给到出起在]/.test(next.text) || isNoun(next) || next.terms?.name)) return
        head = { english: nominal.english, many: '', mass: true, person: false }
      } else if (token.phrase && modified && !/^(?:the|a|an) /.test(token.phrase)) {
        const many = /[^s]s$/.test(token.phrase)
        // 一台 and 一辆 only count things, so the English takes an article. 一个 or 一种 could be anything.
        const thingLike = /^(?:这|那|一)[台辆座间张本位名款部]$/.test(text.slice(offset, token.start))
        if (!many && (count === 'many' || (det === 'a' && !thingLike))) return
        head = {
          english: many ? token.phrase.replace(/ies$/, 'y').replace(/s$/, '') : token.phrase,
          many: token.phrase,
          mass: !many,
          person: false,
        }
      }
      if (!head) return
      cursor = token.end
      size++
      break
    }
    if (!head) return
    // 这位 and 三位 only count people, and a modified noun must not be the first half of a longer compound.
    if (
      /^(?:这|那|每一?|另一|某一?|一|几|多|\d+|[二两三四五六七八九十]+)[位名]/.test(text.slice(offset)) &&
      !head.person
    )
      return
    const beyond = tokens[indexAt(cursor)]
    if (size > 1 && beyond && (beyond.terms?.nominal || beyond.terms?.adjective) && !frame.has(beyond.text))
      return
    if (/^(?:\d|[：:]\s*\d)/.test(text.slice(cursor)) && size === 1) return
    let english = head.english
    const crowd = text[cursor] === '们' && !head.mass
    if (crowd) cursor++
    if (head.mass) {
      if (count === 'one' && !['this', 'that'].includes(det)) {
        if (det !== 'a' || !/^一种/.test(text.slice(offset))) return
        det = 'a kind of'
      }
      if (det === 'these') det = 'this'
      if (det === 'those') det = 'that'
      if (count === 'many') {
        if (det === 'many') det = 'a lot of'
        else if (det === 'a large number of') det = 'a large amount of'
        else if (!['this', 'that', 'other', 'all kinds of'].includes(det)) return
      }
      if (det || owner) english = english.replace(/^(?:the|a|an) /, '')
      else if (parts.length && /^the /.test(english)) {
        english = english.slice(4)
      }
    } else if (count === 'many' || crowd || (['some', 'all'].includes(det) && count === 'any'))
      english = head.many
    else if (!det && !owner && head.person) {
      if (/(?:是|成为|作为|当)$/.test(text.slice(0, offset))) det = 'a'
      // One article has one author and one reporter.
      else if (/^(?:作者|记者|笔者|主持人|司机|店主|老板|当事人)$/.test(text.slice(offset, cursor)))
        det = 'the'
      else english = head.many
    } else if (
      !det &&
      !owner &&
      /^(?:more|different|various|related|similar|common|many)$/.test(parts[0] || '')
    )
      english = head.many
    const words = [...parts, english].join(' ')
    if (det === 'a') det = article(words)
    if (superlative && !det && !owner) det = 'the'
    return {
      end: cursor,
      english: [owner, det, words].filter(Boolean).join(' '),
      size: size + (det ? 1 : 0),
      bare: !det && !owner,
      group: head.person || crowd || count === 'many',
    }
  }

  function quantity(offset: number): Unit | undefined {
    const rest = text.slice(offset, offset + 24)
    // 大半年 is more than half a year, and 洪武三年 is the third year of a reign.
    if (/[\d.点分:：大数几]/.test(text[offset - 1] || '')) return
    if (/^[一二三四五六七八九十]+年\s*[（(]\s*(?:公元)?\d/.test(rest)) return
    if (
      /^[一二三四五六七八九十百千]/.test(rest) &&
      /[一二三四五六七八九十百千第]/.test(text[offset - 1] || '')
    )
      return
    const unit = (length: number, english: string, weight = 2.4): Unit | undefined =>
      edges.has(offset + length) || !han.test(text[offset + length] || '')
        ? { start: offset, end: offset + length, english, weight }
        : undefined
    let match = rest.match(/^(?:(\d{4})年)?(\d{1,2})月(?:(\d{1,2})[日号])?/)
    if (match && Number(match[2]) >= 1 && Number(match[2]) <= 12) {
      const month = months[Number(match[2]) - 1]
      return unit(
        match[0].length,
        [month + (match[3] ? ' ' + Number(match[3]) : ''), match[1]]
          .filter(Boolean)
          .join(match[3] ? ', ' : ' '),
        1.6,
      )
    }
    match = rest.match(/^百分之([零一二三四五六七八九十百]+)/)
    if (match) return unit(match[0].length, numberOf(match[1]) + '%')
    match = rest.match(/^([一二两三四五六七八九])成(?![为功立员果长本都就交分绩])/)
    if (match) return unit(match[0].length, numberOf(match[1]) * 10 + '%')
    match = rest.match(/^半个?(小时|年|个?月|天)/)
    if (match)
      return unit(
        match[0].length,
        { 小时: 'half an hour', 年: 'half a year', 天: 'half a day' }[match[1]] || 'half a month',
      )
    match = rest.match(new RegExp(`^(约|大约|超过|近|将近)?(${numeral})(多)?`))
    if (!match) return
    const written = match[2],
      value = numberOf(written)
    if (!Number.isFinite(value)) return
    let length = match[0].length
    const lead =
      /^超过/.test(match[0]) || match[3]
        ? 'more than '
        : /^近|^将近/.test(match[0])
          ? 'nearly '
          : match[1]
            ? 'about '
            : ''
    const tail = rest.slice(length)
    const number = value === 1 ? 'one' : sayNumber(value, written)
    for (const [pattern, word] of periods) {
      const found = tail.match(pattern)
      if (!found) continue
      if (word === 'year' && /^\d{4}$/.test(written)) return
      if (word === 'day' && /^[一]$/.test(written)) return
      length += found[0].length
      let english = `${lead}${number} ${word}${value === 1 ? '' : 's'}`
      const more = text.slice(offset + length)
      const ending = more.match(
        /^(左右|以后|之后|后(?!来|面|方|果|续)|以前|之前|前(?!面|方|后|往|提|景|途)|以内|之内|内(?!容|部|存|心))/,
      )?.[0]
      if (ending) {
        length += ending.length
        english =
          ending === '左右'
            ? 'about ' + english
            : /后/.test(ending)
              ? english + ' later'
              : /前/.test(ending)
                ? english + ' ago'
                : 'within ' + english
      }
      return unit(length, english, 2.8)
    }
    const age = tail.match(/^岁(?!月)/)
    if (age && !/^的|^以/.test(tail.slice(1))) return unit(length + 1, `${lead}${number} years old`, 2.8)
    if (value === 1) return
    for (const [pattern, , many] of units) {
      const found = tail.match(pattern)
      if (found) return unit(length + found[0].length, `${lead}${number} ${many}`, 2)
    }
    return
  }

  function describe(index: number): Unit | undefined {
    const token = tokens[index],
      next = tokens[index + 1]
    const start = token.start
    if (token.text === '太' && next?.terms?.adjective) {
      const cheer = tokens[index + 2]?.text === '了'
      return {
        start,
        end: cheer ? tokens[index + 2].end : next.end,
        english: `${cheer ? 'so' : 'too'} ${next.terms.adjective.english}`,
        weight: 2.6,
      }
    }
    const grade = degree[token.text]
    if (!grade || !next?.terms?.adjective) return
    const word = next.terms.adjective.english
    const following = tokens[index + 2]
    if (following && /^[了着过得起到地]/.test(following.text)) return
    const english =
      grade === 'more'
        ? graded[word]?.[0] || 'more ' + word
        : grade === 'most'
          ? 'the ' + (graded[word]?.[1] || 'most ' + word)
          : grade === 'more and more'
            ? graded[word]
              ? `${graded[word][0]} and ${graded[word][0]}`
              : 'more and more ' + word
            : `${grade} ${word}`
    // Predicates often close with 的, which has no English of its own.
    const closing = following?.text === '的' && plain(tokens[index + 3])
    if (following?.text === '的' && !closing) return
    if (following && !plain(following) && !frame.has(following.text) && !following.terms?.link) return
    return { start, end: closing ? following.end : next.end, english, weight: 2.6 }
  }

  function act(index: number): Unit | undefined {
    const token = tokens[index],
      start = token.start,
      rest = text.slice(start)
    const before = clauseBefore(start)
    let cursor = start,
      lead = ''
    for (const [pattern, word, agree] of modals) {
      const match = rest.match(pattern)
      if (!match || indexAt(start + match[0].length) < 0) continue
      if (agree && !/(?:^|我|你|您|们|人|都|也|就|还|只)$/.test(before)) return
      if (word === 'please' && !/^$/.test(before.trim())) return
      if (/[不没别很所尽]$/.test(before)) return
      lead = word
      cursor += match[0].length
      break
    }
    let position = indexAt(cursor),
      closing = ''
    if (lead && trailing[tokens[position]?.text]) {
      closing = trailing[tokens[position].text]
      position++
    }
    const verb = tokens[position]?.terms?.verb
    if (!verb || (closing && !lead)) return
    let end = tokens[position].end
    const next = tokens[position + 1]
    let english: string
    if (lead) {
      if (/^(?:时|的)/.test(text.slice(end))) return
      if (next && /^(?:[了的着过到出起下给在成为得地上]|起来|下去|出来|自己)/.test(next.text)) return
      english = `${lead} ${verb.english}`
    } else {
      if (
        next?.text !== '了' ||
        /(?:没|不|别|被|让|把|要|太|就|如果|快|会|能|想|为|所|给|去|来|将|自动|都|得|的)[^，。]{0,6}$/.test(
          before,
        )
      )
        return
      if (tokens[index - 1]?.terms?.verb || !open(tokens[index - 1], 'left')) return
      if (/^[吗吧呢啊]/.test(tokens[position + 2]?.text || '')) return
      end = next.end
      english = past(verb)
    }
    let weight = 2.6
    const object = noun(end)
    if (object && !/^(?:的|们|之)/.test(text.slice(object.end))) {
      end = object.end
      english +=
        ' ' +
        (object.bare && !object.group && lexicalCountable(object.english) ? 'the ' : '') +
        object.english
      weight += 0.8
    } else if (closing && han.test(text[end] || '')) return
    if (closing) english += ' ' + closing
    return { start, end, english, weight }
  }
  function lexicalCountable(english: string) {
    return countable.has(english.split(' ').at(-1)!) && !/^(?:the|a|an) /.test(english)
  }
  function place(index: number): Unit | undefined {
    if (tokens[index].text !== '在') return
    const start = tokens[index].start,
      next = tokens[index + 1]
    if (next?.terms?.name && !isNoun(tokens[index + 2]) && tokens[index + 2]?.text !== '的') {
      if (
        suffixes.test(tokens[index + 2]?.text || '') ||
        /^\s*(?:大陆|大陸|地区|地區|境内|雄安)/.test(text.slice(next.end))
      )
        return
      return { start, end: next.end, english: 'in ' + next.terms.name.english, weight: 2 }
    }
    const object = next && noun(next.start)
    const inside = object && text.slice(object.end).match(/^(?:里面|当中|之中|[里中内])(?![国心部间等学])/)
    if (!object || !inside) return
    const bare = object.bare && !/^the /.test(object.english) && lexicalCountable(object.english)
    return {
      start,
      end: object.end + inside[0].length,
      english: `in ${bare ? 'the ' : ''}${object.english}`,
      weight: 2.8,
    }
  }

  const found: Unit[] = []
  const add = (unit?: Unit) => {
    if (!unit || inTitle(unit.start)) return
    const before = text.slice(0, unit.start)
    // The rest of a number: 四|五个月, 2010年|年初.
    if (
      new RegExp('^' + numeral).test(text.slice(unit.start)) &&
      /[\d零一二两三四五六七八九十百千第]$/.test(before)
    )
      return
    if (/^年/.test(text.slice(unit.start)) && /[\d年]$/.test(before)) return
    // 换成了一个最弱的 keeps its own article.
    if (
      /^(?:the|this|that|my|his|her|our|their|its) /.test(unit.english) &&
      /[一这那某另][个种位款台部家名]$/.test(before)
    )
      return
    found.push(unit)
  }
  // The segmenter reads 等了三个小时 as 等|了三|个|小时, so a number may start in the middle of a token.
  for (const match of text.matchAll(/(?<=[了过着约近])[一二两三四五六七八九十]/g))
    if (indexAt(match.index) < 0) add(quantity(match.index))
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]
    if (!han.test(token.text) && !/^\d/.test(token.text)) continue
    add(quantity(token.start))
    add(describe(index))
    add(act(index))
    add(place(index))
    const object = noun(token.start)
    if (object) {
      const nextText = text.slice(object.end)
      const single = object.size === 1
      add({
        start: token.start,
        end: object.end,
        english: object.english,
        noun: true,
        weight: single ? 1.4 : 2.4 + Math.min(1, object.size * 0.2) - (nextText.startsWith('的') ? 0.3 : 0),
      })
    }
    if (token.phrase) {
      const before = text.slice(0, token.start),
        after = text.slice(token.end)
      const clause = clauseStart.test(token.phrase)
      const stands = clause
        ? /(?:^|[。！？，,\s])$/.test(before) && /^(?:[。！？，,\s]|$)/.test(after)
        : open(tokens[index - 1], 'left') && open(tokens[index + 1], 'right')
      if (stands)
        add({
          start: token.start,
          end: token.end,
          english: token.phrase,
          noun: !clause,
          weight: clause ? 3.6 : 2.5,
        })
    }
    const { terms } = token
    if (terms && !object) {
      const next = tokens[index + 1]
      const opens = /(?:^|[，。！？；：、,.!?;:\s“"（(])$/.test(text.slice(0, token.start))
      // 去年的报告 is "last year's 报告"; "in the evening's" is not English.
      const linkedMoment = !!terms.moment && next?.text === '的'
      const owns =
        linkedMoment &&
        /^(?:today|yesterday|tomorrow|tonight|(?:this|last|next) (?:year|month|week))$/.test(
          terms.moment!.english,
        )
      if (linkedMoment && !owns) continue
      if (
        terms.moment &&
        !/[了的]$/.test(text.slice(0, token.start)) &&
        !/^\s*\d+[点:：时]/.test(text.slice(token.end))
      )
        add({
          start: token.start,
          end: owns ? next!.end : token.end,
          english: owns ? terms.moment.english + "'s" : terms.moment.english,
          weight: 1.9,
        })
      else if (
        terms.name &&
        open(next, 'right') &&
        !suffixes.test(next?.text || '') &&
        open(tokens[index - 1], 'left')
      )
        add({ start: token.start, end: token.end, english: terms.name.english, weight: 0.7, noun: true })
      else if (terms.link && opens && next && han.test(next.text))
        add({ start: token.start, end: token.end, english: terms.link.english, weight: 1.1 })
      else if (
        terms.adverb &&
        !terms.adjective &&
        !/^[的地没不未无]/.test(next?.text || '') &&
        !/[的把被]$/.test(text.slice(0, token.start))
      )
        add({ start: token.start, end: token.end, english: terms.adverb.english, weight: 1.2 })
    }
  }
  return found
}
const countable = new Set<string>()
for (const terms of lexicon.values()) if (terms.thing) countable.add(terms.thing.english.split(' ').at(-1)!)

export interface Choice {
  share: number
  /** Whether this English word is probably new to the reader. */
  fresh?: (word: string) => boolean
  freshLimit?: number
  /** English the reader is due to meet again. */
  review?: (unit: Unit) => boolean
  seed?: number
}
const wordsOf = (english: string) => english.toLowerCase().match(/[a-z]+(?:['’-][a-z]+)*/g) || []
export function chooseUnits(source: string, units: Unit[], choice: Choice) {
  const total = hanCount(source)
  const budget = Math.max(2, total * choice.share)
  const fits = (unit: Unit, list: Unit[]) =>
    list.every((other) => unit.end <= other.start || unit.start >= other.end)
  const cost = (unit: Unit) => hanCount(source.slice(unit.start, unit.end)) || 1
  const scored = units
    .map((unit) => {
      const news = choice.fresh ? wordsOf(unit.english).filter(choice.fresh).length : 0
      const due = choice.review?.(unit) || false
      return { unit, news, due, score: unit.weight + (due ? 20 : 0) + Math.min(1.2, cost(unit) * 0.12) }
    })
    .sort((one, two) => two.score - one.score || one.unit.start - two.unit.start)
  const chosen: Unit[] = []
  let used = 0,
    news = 0
  // One pass per sentence first, so English is spread out instead of piling up in the easiest line.
  const cuts = [...source.matchAll(/[。！？!?\n]+/g)].map((match) => match.index + match[0].length)
  const sentence = (unit: Unit) => cuts.findIndex((cut) => unit.start < cut)
  const touching = (one: Unit, two: Unit) => one.end === two.start || two.end === one.start
  const take = (item: (typeof scored)[number], limit: number) => {
    const { unit } = item
    if (!fits(unit, chosen)) return false
    // Two phrases side by side would keep Chinese order: "children in the evening always…".
    if (chosen.some((other) => touching(unit, other))) return false
    if (item.news && !item.due && news + item.news > (choice.freshLimit ?? Infinity)) return false
    if (chosen.length && used + cost(unit) > limit) return false
    chosen.push(unit)
    used += cost(unit)
    news += item.due ? 0 : item.news
    return true
  }
  const visited = new Set<number>()
  for (const item of scored) {
    const line = sentence(item.unit)
    if (visited.has(line) || (used >= budget && !item.due)) continue
    if (take(item, budget * 1.25)) visited.add(line)
  }
  for (const item of scored) {
    if (used >= budget && !item.due) continue
    if (!chosen.includes(item.unit)) take(item, budget * 1.12 + 1)
  }
  return chosen.sort((one, two) => one.start - two.start)
}
/** `before` is the text that runs into this one from a neighbouring link or bold word. */
export function applyUnits(source: string, units: Unit[], before = '') {
  let output = '',
    cursor = 0
  for (const [index, unit] of units.entries()) {
    let gap = source.slice(cursor, unit.start)
    // "coffee和cake" reads as one English phrase once both sides are English.
    if (unit.noun && units[index - 1]?.noun && /^[和与及]$/.test(gap)) gap = ' and '
    output += gap
    const opening = /(?:^|[。！？!?\n]\s*[“"]?)$/.test(before + source.slice(0, unit.start))
    const english = opening ? unit.english[0].toUpperCase() + unit.english.slice(1) : unit.english
    if (/[\p{L}\p{N}%)]$/u.test(output)) output += ' '
    output += english
    cursor = unit.end
    if (/^[\p{L}\p{N}(]/u.test(source.slice(cursor))) output += ' '
  }
  output += source.slice(cursor)
  output = output
    // A sentence that is now entirely English also gets English punctuation.
    .replace(
      /(^|[。！？!?\n]\s*|\. )([A-Z][^\u3400-\u9fff。！？\n]*)([。！？])(?=(\s*)(.)?)/gu,
      (_, lead, body, end, gap, next) =>
        lead +
        body.replace(/，\s*/g, ', ').replace(/；\s*/g, '; ').replace(/：\s*/g, ': ') +
        ({ '。': '.', '！': '!', '？': '?' } as Record<string, string>)[end] +
        (next && !gap && !/[”’」』）)]/.test(next) ? ' ' : ''),
    )
  if (han.test(output)) return output
  return output
    .replace(/。/g, '.')
    .replace(/，(?=\S)/g, ', ')
    .replace(/，/g, ',')
    .replace(/！/g, '!')
    .replace(/？/g, '?')
    .replace(/；\s*/g, '; ')
    .replace(/：\s*/g, ': ')
}
// Buttons that spend money, delete things or grant access keep their Chinese next to the English.
export const weighty =
  /删除|清空|注销|销毁|支付|付款|购买|下单|转账|提现|充值|退款|结算|授权|同意|确认|确定|提交|解绑|解除|移除|重置|格式化|取消订单|放弃/
export function interfaceText(source: string, phrases: Phrases) {
  const text = simplified(source).trim()
  const match = text.match(/^([^\u3400-\u9fff]*)([\u3400-\u9fff](?:.*[\u3400-\u9fff])?)([^\u3400-\u9fff]*)$/s)
  if (!match) return
  const [, before, core, after] = match
  let english = interfaceLabels.get(core)
  if (!english && core.length <= 12) {
    const whole = findUnits(core, phrases)
      .filter((unit) => unit.start === 0 && unit.end === core.length)
      .sort((one, two) => two.weight - one.weight)[0]
    const found = whole?.english || phrases.get(core)
    if (found) english = found[0].toUpperCase() + found.slice(1)
  }
  if (!english) return
  // IT资讯 and 维生素C are written without a space, English needs one.
  if (core === '维生素' && /^[A-Z]/.test(after)) english = 'Vitamin'
  const left = /[\p{L}\p{N}]$/u.test(before) ? ' ' : ''
  const right = /^[\p{L}\p{N}]/u.test(after) ? ' ' : ''
  return `${before}${left}${english}${weighty.test(core) ? ' ' + core : ''}${right}${after}`
}

/** Whether a text says no to something, in either language. */
export function findNegation(text: string) {
  return /\b(?:no|not|never|none|nobody|nothing|nowhere|neither|nor|without|cannot|unable|fail(?:s|ed)?|refus\w+|ban(?:s|ned)?|prohibit\w*|avoid\w*|un(?!i|der|til|less|ion|ite|que)\w{4,}|lack\w*|hardly|rarely)\b|n['’]t\b|没|无(?!论|线|数|人机|锡|疑)|未(?!来|婚|央)|不(?!仅|但|过|同|错|少|断|久|管|论|如|妨|禁|光|只|由|得不|满|住)|别(?!人|的|墅|致|名|处)|勿|禁|拒|免(?!费|疫)|非(?!常|洲|凡|得)|莫(?!斯|名|大)|否/i.test(
    text,
  )
}
/** Splits a text into clauses short enough to be read as one English chunk. */
export function clauses(source: string) {
  const parts: { start: number; end: number; whole: boolean }[] = []
  for (const line of source.matchAll(/[^。！？!?；;\n]+/g)) {
    const pieces = [...line[0].matchAll(/[^，,：:]+/g)]
    for (const piece of pieces) {
      const lead = piece[0].match(/^\s*/)![0].length,
        text = piece[0].trim()
      if (!text) continue
      const start = line.index + piece.index + lead
      parts.push({ start, end: start + text.length, whole: pieces.length === 1 })
    }
  }
  return parts
}
