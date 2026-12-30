import type { Data, Config, PageInfo, Lesson, Entry, Context } from './model.ts'
export async function request<Result = any>(
  type: string,
  fields: Record<string, unknown> = {},
): Promise<Result> {
  let reply
  try {
    reply = await chrome.runtime.sendMessage({ type, ...fields })
  } catch {
    throw Error('扩展连接已断开，请刷新后再试')
  }
  if (!reply?.ok) throw Error(reply?.error || '扩展没有响应')
  return reply.value as Result
}
export interface Snapshot {
  data: Data
  config: Config
  controls: { global: boolean; sites: string[]; muted: string[] }
  info: PageInfo
  tabId?: number
  url?: string
  lesson?: Lesson
  focus?: { entry?: Entry; context: Context; selection?: string }
  privateTab: boolean
  due: number
  rescue?: number
  lastSync?: number
  engine: 'available' | 'downloadable' | 'downloading' | 'unavailable'
  /** Text on this page never leaves the device. */
  local: boolean
}
export const getSnapshot = (tabId?: number, brief = false) => request<Snapshot>('snapshot', { tabId, brief })
export function stream(
  type: 'explain' | 'coach' | 'practice',
  fields: Record<string, unknown>,
  onText: (text: string) => void,
) {
  return new Promise<{ text: string; provider: string }>((resolve, reject) => {
    let port: chrome.runtime.Port
    try {
      port = chrome.runtime.connect({ name: 'stream' })
    } catch {
      reject(Error('扩展连接已断开，请刷新后再试'))
      return
    }
    port.onMessage.addListener((packet) => {
      if (packet.text) onText(packet.text)
      if (packet.done) resolve(packet.value)
      if (packet.error) reject(Error(packet.error))
      if (packet.done || packet.error) port.disconnect()
    })
    port.onDisconnect.addListener(() => reject(Error('扩展连接已断开，请重试')))
    port.postMessage({ type, ...fields })
  })
}
export async function requestOrigins(origins: string[], categories: string[] = []) {
  if (!origins.length) return
  const options: chrome.permissions.Permissions & { data_collection?: string[] } = {
    origins: [...new Set(origins)],
  }
  if (categories.length && chrome.runtime.getURL('').startsWith('moz-extension:'))
    options.data_collection = categories
  const granted = await chrome.permissions.request(options)
  if (!granted) throw Error('未授权，原设置保持不变')
}
export function speakableError(error: unknown) {
  return error instanceof Error ? error.message : '操作没有完成，请重试'
}
