import { systemFor } from './prompts.ts'
import {
  clamp,
  dueCards,
  levels,
  retention,
  sensitive,
  shareOf,
  type Config,
  type Data,
  type Provider,
  type Task,
} from './model.ts'

export function serverOrigin(raw: string) {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw Error('请输入完整的 HTTPS 服务地址')
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    throw Error('仅允许不包含密钥、参数或片段的 HTTPS 地址')
  if (
    !url.hostname.includes('.') ||
    /(^|\.)(localhost|local|internal|lan)\.?$|^\d+\.\d+\.\d+\.\d+\.?$|^\[/i.test(url.hostname)
  )
    throw Error('仅支持远程域名，不接入本地模型或 IP 端点')
  return 'https://' + url.hostname + '/*'
}
export const modelConsent = ['websiteContent', 'authenticationInfo', 'personalCommunications']
export const storageConsent = [...modelConsent, 'websiteActivity', 'browsingActivity']
export async function requireAccess(origin: string, categories: string[]) {
  const options: chrome.permissions.Permissions & { data_collection?: string[] } = { origins: [origin] }
  if (chrome.runtime.getURL('').startsWith('moz-extension:')) options.data_collection = categories
  if (!(await chrome.permissions.contains(options)))
    throw Error('未授予此服务的域名或数据访问权限，请在设置中重新授权')
}
export function candidates(config: Config, task: Task) {
  // Translating a paragraph uses whichever service already rewrites pages.
  if (task === 'translate') task = 'rewrite'
  const preferred = config.routes[task]
  return config.providers
    .filter((provider) => provider.enabled && provider.model && provider.tasks.includes(task))
    .sort((first, second) => Number(second.id === preferred) - Number(first.id === preferred))
}
export function learnerContext(data: Data) {
  const profile = data.profile
  return {
    startingLevel: levels[profile.level],
    goals: profile.goals,
    aim: profile.aim,
    topics: profile.interests,
    wordFrequencyBand: profile.lexical,
    englishFraction: Number(shareOf(profile).toFixed(2)),
    unit: profile.rewriteUnit,
    syntax: profile.syntax,
    expressionSpan: profile.span,
    hintStrength: profile.aid,
    review: data.profile.autoReview
      ? dueCards(data)
          .slice(0, 8)
          .map((card) => ({ term: card.word, sense: card.sense }))
      : [],
  }
}
export function parseJSON(text: string) {
  const value = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
  try {
    return JSON.parse(value)
  } catch {
    throw Error('服务未返回约定的结构化文本')
  }
}
export async function invoke(
  provider: Provider,
  task: Task,
  input: unknown,
  audio?: string,
  signal?: AbortSignal,
  onText?: (text: string) => void,
) {
  const permission = serverOrigin(provider.url)
  await requireAccess(permission, audio ? [...modelConsent, 'personallyIdentifyingInfo'] : modelConsent)
  signal?.throwIfAborted()
  if (!provider.model || !provider.key) throw Error('请填写模型名及 API Key')
  const base = provider.url.replace(/\/+$/, '')
  let endpoint = base
  const system = systemFor(task)
  const text = JSON.stringify(input)
  if (text.length > 36000 || sensitive(text.replace(/\d+\.\d+/g, '0.1')))
    throw Error('输入包含疑似隐私数据或过长，请缩短后重试')
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const temperature = clamp(provider.temperature, 0, 1)
  const maxTokens = clamp(provider.maxTokens, 256, 16000)
  let body: Record<string, any>
  if (provider.dialect === 'readweave') {
    if (audio) throw Error('织读服务不支持发音评估')
    // The prompt and the model live on the server. This side sends the task and an install number, never a key.
    endpoint = `${base}/v1/${task}`
    headers['X-Readweave-Install'] = provider.key
    body = { input }
  } else if (provider.dialect === 'anthropic') {
    if (audio) throw Error('此接口不支持发音音频输入')
    endpoint = base.endsWith('/messages') ? base : base + '/messages'
    headers['x-api-key'] = provider.key
    headers['anthropic-version'] = '2023-06-01'
    headers['anthropic-dangerous-direct-browser-access'] = 'true'
    body = {
      model: provider.model,
      system,
      messages: [{ role: 'user', content: text }],
      max_tokens: maxTokens,
      // Rewriting and explaining are quick jobs. Sampling settings are refused by current Claude models.
      output_config: { effort: 'low' },
      ...(onText ? { stream: true } : {}),
    }
  } else if (provider.dialect === 'gemini') {
    endpoint = `${base}/models/${encodeURIComponent(provider.model)}:${onText ? 'streamGenerateContent?alt=sse' : 'generateContent'}`
    headers['x-goog-api-key'] = provider.key
    body = {
      systemInstruction: { parts: [{ text: system }] },
      contents: [
        {
          role: 'user',
          parts: audio ? [{ text }, { inlineData: { mimeType: 'audio/wav', data: audio } }] : [{ text }],
        },
      ],
      generationConfig: { temperature, maxOutputTokens: maxTokens },
    }
  } else {
    endpoint = base.endsWith('/chat/completions') ? base : base + '/chat/completions'
    headers.Authorization = `Bearer ${provider.key}`
    const content = audio
      ? [
          { type: 'text', text },
          { type: 'input_audio', input_audio: { data: audio, format: 'wav' } },
        ]
      : text
    body = {
      model: provider.model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content },
      ],
      temperature,
      max_tokens: maxTokens,
      stream: !!onText,
    }
  }
  const timeout = AbortSignal.timeout(clamp(provider.timeout, 5, 60) * 1000)
  const post = () =>
    fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
  let response = await post()
  // Newer models refuse some sampling fields. Drop only what the service names, then try again.
  for (let attempt = 0; attempt < 2 && response.status === 400; attempt++) {
    const reason = await response.text()
    if (/max_completion_tokens/.test(reason) && 'max_tokens' in body) {
      body.max_completion_tokens = body.max_tokens
      delete body.max_tokens
    } else if (/temperature/i.test(reason) && 'temperature' in body) delete body.temperature
    else if (/effort|output_config/i.test(reason) && 'output_config' in body) delete body.output_config
    else throw Error(refusal(400, reason, provider.key))
    response = await post()
  }
  if (!response.ok) throw Error(refusal(response.status, await response.text().catch(() => ''), provider.key))
  if (onText && response.headers.get('content-type')?.includes('event-stream') && response.body)
    return readStream(response.body, onText)
  const result = await response.json()
  if (result.stop_reason === 'refusal') throw Error('模型拒绝处理这段内容')
  if (result.stop_reason === 'max_tokens' || result.choices?.[0]?.finish_reason === 'length')
    throw Error('回答超过了输出上限，请在「参数和用量」里调高')
  const answer = answerIn(result)
  if (typeof answer !== 'string' || !answer.trim()) throw Error('没有收到有效回答')
  return { text: answer.trim().slice(0, 24000), tokens: tokensIn(result) }
}
function refusal(status: number, body: string, key: string) {
  let detail = ''
  try {
    const parsed = JSON.parse(body)
    detail = String(parsed.error?.message || parsed.message || '')
  } catch {}
  detail = detail.split(key).join('…').replace(/\s+/g, ' ').slice(0, 160)
  const hint =
    status === 401 || status === 403
      ? 'API Key 无效，或没有使用此模型的权限'
      : status === 404
        ? '地址或模型 ID 不存在'
        : status === 429
          ? '请求太频繁，或额度已用完'
          : status >= 500
            ? '服务暂时不可用'
            : '请检查模型和参数'
  return `服务响应 ${status}，${hint}${detail ? `（${detail}）` : ''}`
}
function answerIn(result: any): unknown {
  return (
    (typeof result.text === 'string' ? result.text : undefined) ??
    result.choices?.[0]?.message?.content ??
    result.content?.find?.((part: any) => typeof part?.text === 'string')?.text ??
    result.candidates?.[0]?.content?.parts?.find?.((part: any) => part?.text && !part.thought)?.text
  )
}
function tokensIn(result: any) {
  const usage = result.usage || {}
  return (
    Number(
      usage.total_tokens ||
        result.usageMetadata?.totalTokenCount ||
        (usage.input_tokens || 0) + (usage.output_tokens || 0),
    ) || 0
  )
}
export async function readStream(body: ReadableStream<Uint8Array>, onText: (text: string) => void) {
  const reader = body.getReader(),
    decoder = new TextDecoder()
  let pending = '',
    text = '',
    input = 0,
    tokens = 0
  const accept = (line: string) => {
    if (!line.startsWith('data:')) return
    const payload = line.slice(5).trim()
    if (!payload || payload === '[DONE]') return
    let event: any
    try {
      event = JSON.parse(payload)
    } catch {
      return
    }
    if (event.error) throw Error(String(event.error.message || '服务中断了回答').slice(0, 160))
    input = event.message?.usage?.input_tokens || input
    const used = tokensIn(event)
    if (used) tokens = event.type === 'message_delta' ? input + (event.usage?.output_tokens || 0) : used
    const piece =
      event.choices?.[0]?.delta?.content ??
      (event.type === 'content_block_delta' ? event.delta?.text : undefined) ??
      event.candidates?.[0]?.content?.parts
        ?.filter((part: any) => part?.text && !part.thought)
        .map((part: any) => part.text)
        .join('')
    if (typeof piece !== 'string' || !piece || text.length > 24000) return
    text += piece
    onText(text)
  }
  while (true) {
    const { value, done } = await reader.read()
    pending += decoder.decode(value, { stream: !done })
    const lines = pending.split(/\r?\n/)
    pending = done ? '' : lines.pop() || ''
    for (const line of lines) accept(line)
    if (done) break
  }
  if (!text.trim()) throw Error('没有收到有效回答')
  return { text: text.trim().slice(0, 24000), tokens }
}
export function memoryFor(data: Data) {
  if (!data.profile.coachMemory) return {}
  const trouble = Object.values(data.cards)
    .filter((card) => card.saved && card.misses)
    .sort((first, second) => retention(first) - retention(second))
    .slice(0, 8)
    .map((card) => ({ word: card.word, kind: card.kind, sense: card.sense, misses: card.misses }))
  return {
    trouble,
    history: data.chats
      .slice(-8)
      .map((message) => ({ role: message.role, text: message.text.slice(0, 700) })),
  }
}
