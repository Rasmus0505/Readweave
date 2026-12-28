# 织读 Readweave

**把本来就想读的网页，变成比当前水平稍难一点的英语材料。**

*Turn the pages you already read into comprehensible English, one phrase at a time.*

[下载 Chrome / Edge 扩展](https://github.com/Rasmus0505/Readweave/releases/download/v0.1.0/Readweave-0.1.0-Chromium.zip) · [其他浏览器与校验清单](https://github.com/Rasmus0505/Readweave/releases/latest) · [Apache-2.0](LICENSE)

无需注册 · 离线优先 · 不使用本地大模型

中文页面先从完整短语开始，英文页面挑出值得再学一点的词和搭配。原句随时可见，读完可以回到原来的网页。织读分别记录「今天接触了多少英语」和「不看提示能不能答对」，并据此调整以后的阅读。

![普通网页中的悬浮对照：免费续杯与 free refills](docs/images/compare.png)

## 先用起来

- **首次安装：** 下载上方 Chromium ZIP，解压至固定文件夹，不要下载 GitHub 的 Code → Download ZIP（那是源码）。无需 Node.js 或 API Key。
- **日常 Chrome / Edge：** 在 `chrome://extensions/` 或 `edge://extensions/` 开启开发者模式，点击「加载已解压的扩展程序」，选择 `dist/chromium`。如果拿到的是 `Readweave-0.1.0-Chromium.zip`，先解压，再选择直接包含 `manifest.json` 的目录，安装后不要移动此目录。
- **Firefox 142+ 桌面：** 打开 `about:debugging#/runtime/this-firefox`，点「临时载入附加组件」，选择 `dist/firefox/manifest.json` 或 Firefox 临时包。重启后需重新载入，长期安装需要签名。
- **Safari：** `dist/safari` 是供 macOS 上 Safari Web Extension Converter 使用的源目录，未转换、签名或在 Apple 设备上验证。不是可直接安装的应用。

本机试用入口需要 Node.js、项目依赖和 Playwright 的 Chromium。日常浏览器只需已构建的扩展目录，不需要 Node.js、服务器或后台常驻程序。详细图文入口见 [先看这里](先看这里.txt)。

## 一篇文章怎么读

1. 打开普通中英文网页，点工具栏图标或按 `Alt + Shift + R`，选 A0–C2 的阅读起点，也可先做 8 道题。默认只处理当前页面。长期使用可改选当前标签、当前网站或全局，并排除不想处理的网站。
2. **绿色标记**是建议学习的表达，**点状下划线**表示原文有改动。悬浮看简短提示和原句，点击英语查看释义、原形及搭配；划选句子，点「深入学习」查句。链接不拦截普通点击。
3. **核对原文不扣分。** 「没看懂」会减轻后续难度；「改写有误」只记录质量问题。「纠正」能记住同一主机、相同原文的替代文字。点右下方的书本进入沉浸阅读，支持对照、只看原文、笔记和收藏全文。
4. 收藏表达后，可做回想、原句填空、听辨、听写、造句、实际运用或跟读。自评与可核对的答案分开记。到「成长记录」比较起始和当前的五项阅读参数，查看各项练习、查词依赖和到期复习。
5. 自动发音默认关闭；在「阅读偏好 → 语音与伴读」开启查词或悬浮发音。按 `Esc` 关闭网页浮窗或停止朗读；在插件中选择「关闭并还原原文」。

| 浏览器入口 | 点击查词 |
| --- | --- |
| ![起始水平和生效范围](docs/images/popup.png) | ![sustainable 的词频、释义和收藏](docs/images/lookup.png) |

![沉浸阅读与悬浮原文](docs/images/sample.png)

## 不填 API Key 能做到什么

| 能力 | 本机直接使用 | 自选远程服务 |
| --- | --- | --- |
| 网页适配 | 词频与目标排序、搭配识别、有限的英英简化和 1,273 组中英替换规则 | 按个人偏好进行开放式改写，须另开自动发送 |
| 查词查句 | ECDICT 筛选后 586,295 个词条及词形键、部分多义词规则、常用句法线索 | 语境义、翻译、长难句拆解及写作批改 |
| 听说 | 系统音色、逐句朗读、变速重复、影子跟读、录音回放 | 单次确认后发送录音到支持音频的模型 |
| 学习 | 复习队列、记忆估计、短篇自测、关联表达和成长趋势 | 英语老师、基于复习内容的补充材料 |
| 数据 | 本地保存、JSON 备份、CSV / XLSX / TSV 词表、Anki 文本 | 手动上传至自己的 HTTPS WebDAV，拉取后预览替换 |

**离线规则不是整页翻译。** 没有可靠匹配的中文会保持原样。模型改写也可能改变事实，务必核对原句。浏览器内部页、商店、跨域框架、扫描 PDF、图片文字和视频不在本版范围内。复杂网页可能只能处理部分正文。

**远程功能默认未配置。** 支持 OpenAI Chat Completions 兼容接口、Anthropic Messages、Gemini GenerateContent。依次填写服务、模型 ID 和专用密钥，按任务勾选服务。连接测试只使用固定测试句。自动发送范围、权限撤回与数据保留见 [隐私与远程服务](docs/隐私与远程服务.md)。

![首次进入的学习中心](docs/images/start.png)

## 从源码构建

需要 Node.js 24、npm 和 `curl`。在有 `package.json` 的目录中运行：

```sh
npm ci
npm run check
npm run build
npm test
```

首次构建会从 [ECDICT 的固定上游版本](https://github.com/skywind3000/ECDICT/tree/39cfb9672c0906b63569e0453c2e6abfb9ab182a) 获取 CSV 与 MIT 许可，校验两个文件的 SHA-256，再生成词频索引与 208 个词典分片。下载缓存位于 `.cache/`；执行 `npm run dictionary` 可重建。构建后使用内置词典不需要网络。

```sh
npx playwright install chromium --no-shell
npm run try -- --check
npm run e2e
npm run scopes
npx playwright install firefox
npm run firefox
npm run pack
```

`npm run try` 启动专用体验窗口。用 PowerShell 执行 `$env:READWEAVE_BROWSER='msedge'; npm run e2e` 可以测试已安装的 Edge。每次回归独立运行，使用自建示例和虚构数据，不要求提交密钥。`npm run pack` 对构建结果和源码进行白名单打包，重新解压逐文件比对，输出 `release/` 和 `SHA256SUMS.txt`。源码包不含词典缓存和二进制依赖。GitHub Actions 工作流仅执行验证，不上传或发布。

## 工程索引

| 位置 | 用途 |
| --- | --- |
| `src/inject.tsx`、`src/overlay.css` | 按可视区域预取、动态 DOM 增强与还原、网页浮窗 |
| `src/model.ts`、`src/offline.ts`、`src/phrases.ts` | 个人记录、复习调度、i+1 排序、离线改写与词典 |
| `src/worker.ts`、`src/remote.ts`、`src/bridge.ts` | 权限、会话、持久化、服务选择、请求取消和安全检查 |
| `src/app.tsx`、`src/popup.tsx`、`src/reading.tsx`、`src/learning.tsx` | 工具栏、精读、侧栏、英语老师与练习 |
| `src/dashboard.tsx`、`src/settings.tsx`、`src/ui.tsx` | 学习中心、成长记录、偏好和共用组件 |
| `src/speech.ts`、`src/backup.ts`、`src/exchange.ts` | 系统语音、录音编码、备份与表格交换 |
| `tools/`、`tests/` | 词典处理、多浏览器构建、回归和发布包检查 |

## 版本与许可

织读主项目采用 [Apache License 2.0](LICENSE)。第三方组件各自的许可原文随扩展保存在 `THIRD-PARTY-NOTICES.txt`：ECDICT、Preact、fflate 为 MIT，Lucide 包含 ISC 及 Feather 的 MIT 条款。实测范围见 [产品与验收](docs/产品与验收.md)。本版未上架浏览器扩展商店。欢迎通过 [Issues](https://github.com/Rasmus0505/Readweave/issues) 反馈，请勿附带密钥、私人网页或学习备份。
