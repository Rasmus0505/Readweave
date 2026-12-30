# 织读在线服务

让装了织读的人不用填 Key 就能用 AI 改写。跑在 Cloudflare Workers 上，费用由部署的人承担。

目前只用模拟接口测试过，没有部署过，也没有调用过真实模型。

## 部署

需要一个 Cloudflare 账号和一个有余额的 Anthropic API Key。在 `server` 文件夹里运行：

```sh
npm ci
npm test
npx wrangler login
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler deploy
```

第四条会让你粘贴 Key。它只存在 Cloudflare，不要写进任何文件。最后一条会给出服务地址。打开「地址/health」，看到 `{"ok":true}` 就是部署成功。

然后回到项目根目录，把地址写进扩展再打包：

```sh
READWEAVE_SERVICE=https://你的地址 npm run build
npm run pack
```

打包出来的扩展会在「设置 → 远程模型」多一个「内置 AI 服务」。用户仍要自己点一次同意，网页文字才会发送。

## 费用和限额

`wrangler.jsonc` 里可以改：

| 变量 | 默认 | 含义 |
| --- | --- | --- |
| `MODEL` | `claude-opus-5-6` | 每百万 token 输入 4 美元、输出 20 美元 |
| `INSTALL_DAILY` | 60000 | 每个安装每天最多多少字符 |
| `ADDRESS_DAILY` | 180000 | 每个网络地址每天 |
| `TOTAL_DAILY` | 2000000 | 所有人合计，用来封顶账单 |

我粗略估计 Opus 5.6 每个网页约 0.10 美元。换成 `claude-haiku-5-5` 约 0.0025 美元，质量没有比较过。先把 `TOTAL_DAILY` 调小，看几天账单再放开。最好同时在 Anthropic 控制台设消费上限。

安装编号可以伪造，所以还按网络地址和总量限制。这能防止账单失控，不能挡住所有滥用。

## 数据

代码不保存、不记录正文，只按天记字数。段落会发给 Anthropic；Opus 5.6 要求保留数据 30 天。公开提供服务前，请写明你是谁、会收到什么。
