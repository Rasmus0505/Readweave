import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'
import { systemFor } from '../../src/prompts.ts'

export { Quota } from './quota.ts'
export interface Env {
  /** Set with `wrangler secret put ANTHROPIC_API_KEY`. Never in a file. */
  ANTHROPIC_API_KEY: string
  /** Only for tests: another address that speaks the same protocol. */
  ANTHROPIC_BASE_URL?: string
  MODEL: string
  INSTALL_DAILY: string
  ADDRESS_DAILY: string
  TOTAL_DAILY: string
  QUOTA: DurableObjectNamespace
}
const tasks = ['translate', 'rewrite', 'explain', 'coach', 'practice'] as const
type Task = (typeof tasks)[number]
const Rewrites = z.object({
  items: z.array(z.object({ index: z.number(), text: z.string(), reason: z.string() })),
})
const largest = 36_000
const refuse = (status: number, message: string) => Response.json({ error: { message } }, { status })

async function take(env: Env, key: string, amount: number, limit: string) {
  const counter = env.QUOTA.get(env.QUOTA.idFromName(key))
  const reply = await counter.fetch('https://quota/', {
    method: 'POST',
    body: JSON.stringify({ amount, limit: Number(limit) }),
  })
  return ((await reply.json()) as { ok: boolean }).ok
}
async function digest(text: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(bytes.slice(0, 12))].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url)
    if (pathname === '/health') return Response.json({ ok: true })
    const task = pathname.match(/^\/v1\/(\w+)$/)?.[1] as Task
    if (!tasks.includes(task)) return refuse(404, '没有这个接口')
    if (request.method !== 'POST') return refuse(405, '只接受 POST')
    // Extensions send their own origin. A web page has no business here.
    if (/^https?:/.test(request.headers.get('origin') || '')) return refuse(403, '只供织读扩展使用')
    const install = request.headers.get('x-readweave-install') || ''
    if (!/^[0-9a-f-]{36}$/i.test(install)) return refuse(401, '缺少安装编号')
    if (Number(request.headers.get('content-length')) > largest * 4) return refuse(413, '内容过长')
    let text: string
    try {
      const body = (await request.json()) as { input?: unknown }
      if (body.input === undefined) return refuse(400, '缺少内容')
      text = JSON.stringify(body.input)
    } catch {
      return refuse(400, '内容不是有效的 JSON')
    }
    if (text.length > largest) return refuse(413, '内容过长')
    // An install number is easy to make up, so the network address counts too, and the total caps the bill.
    const address = await digest(
      new Date().toISOString().slice(0, 10) + (request.headers.get('cf-connecting-ip') || ''),
    )
    if (!(await take(env, 'install:' + install, text.length, env.INSTALL_DAILY)))
      return refuse(429, '今天的免费额度用完了，明天恢复')
    if (!(await take(env, 'address:' + address, text.length, env.ADDRESS_DAILY)))
      return refuse(429, '这个网络今天的额度用完了，明天恢复')
    if (!(await take(env, 'total', text.length, env.TOTAL_DAILY)))
      return refuse(429, '服务今天的总额度用完了')
    const client = new Anthropic({
      apiKey: env.ANTHROPIC_API_KEY,
      baseURL: env.ANTHROPIC_BASE_URL || undefined,
      timeout: 40_000,
      maxRetries: 1,
    })
    const common = {
      model: env.MODEL,
      max_tokens: 12_000,
      system: systemFor(task),
      messages: [{ role: 'user' as const, content: text }],
      // A declined paragraph is retried on another model inside the same call. Haiku has no such fallback.
      ...(/haiku/.test(env.MODEL)
        ? {}
        : { betas: ['server-side-fallback-2026-07-01' as const], fallbacks: 'default' as const }),
    }
    try {
      if (task === 'rewrite') {
        const reply = await client.beta.messages.parse({
          ...common,
          output_config: { effort: 'low', format: betaZodOutputFormat(Rewrites) },
        })
        if (reply.stop_reason !== 'end_turn' || !reply.parsed_output)
          return refuse(502, '这次没有得到可用的改写')
        return Response.json({ text: JSON.stringify(reply.parsed_output), usage: count(reply.usage) })
      }
      const reply = await client.beta.messages.create({ ...common, output_config: { effort: 'low' } })
      const answer = reply.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('')
      if (reply.stop_reason !== 'end_turn' || !answer) return refuse(502, '这次没有得到回答')
      return Response.json({ text: answer, usage: count(reply.usage) })
    } catch (error) {
      // Only the kind of failure is reported. The text of the request is never written to a log.
      if (error instanceof Anthropic.RateLimitError) return refuse(429, '服务繁忙，请稍后再试')
      if (error instanceof Anthropic.AuthenticationError) return refuse(503, '服务的密钥没有配置好')
      if (error instanceof Anthropic.APIError) return refuse(502, '上游服务暂时不可用')
      return refuse(502, '这次没有得到可用的结果')
    }
  },
}
const count = (usage: { input_tokens: number; output_tokens: number }) => ({
  total_tokens: usage.input_tokens + usage.output_tokens,
})
