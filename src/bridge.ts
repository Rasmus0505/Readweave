import type { Data, Config, PageInfo, Lesson, Entry, Profile, Context } from './model.ts'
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
  info: PageInfo
  tabId?: number
  url?: string
  lesson?: Lesson
  focus?: { entry?: Entry; context: Context; selection?: string }
  privateTab: boolean
  lastSync?: number
}
export const getSnapshot = (tabId?: number) => request<Snapshot>('snapshot', { tabId })
export const saveProfile = (patch: Partial<Profile>) => request('profile', { patch })
export async function openPage(route: string) {
  return request('open', { route })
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
