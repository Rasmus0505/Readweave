import type { Language } from './pair.ts'

// Sites that draw their own subtitles instead of using the browser's text tracks.
export const captionSelector =
  '.ytp-caption-segment,.bpx-player-subtitle-panel-text,.player-timedtext-text-container,.vjs-text-track-cue,.captions-text'
export type Caption = { text: string; left: number; width: number; bottom: number; size: number }
type Options = {
  enabled: () => boolean
  target: (text: string) => Language | undefined
  translate: (text: string, to: Language) => Promise<string>
  show: (caption?: Caption) => void
}
const plain = (text: string) =>
  text
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
export function createCaptions({ enabled, target, translate, show }: Options) {
  let timer = 0,
    last = '',
    text = '',
    drawn = '',
    broken = false
  function playing() {
    let best: HTMLVideoElement | undefined,
      size = 0
    for (const video of document.querySelectorAll('video')) {
      const { width, height, bottom, top } = video.getBoundingClientRect()
      if (video.readyState < 1 || width < 200 || bottom < 0 || top > innerHeight) continue
      if (width * height > size) {
        size = width * height
        best = video
      }
    }
    return best
  }
  function read(video: HTMLVideoElement) {
    const drawnLines = Array.from(document.querySelectorAll<HTMLElement>(captionSelector)).filter(
      (element) => element.getClientRects().length && element.textContent?.trim(),
    )
    if (drawnLines.length)
      return {
        source: plain(drawnLines.map((element) => element.textContent).join(' ')),
        top: Math.min(...drawnLines.map((element) => element.getBoundingClientRect().top)),
      }
    for (const track of video.textTracks) {
      if (track.mode !== 'showing' || !/subtitles|captions/.test(track.kind)) continue
      const words = (cue: TextTrackCue) => plain((cue as VTTCue).text || '')
      // The next lines are translated early, so each one is there when it is spoken.
      const ahead = Array.from(track.cues || [])
        .filter((cue) => cue.startTime > video.currentTime)
        .slice(0, 2)
      for (const cue of ahead) {
        const to = target(words(cue))
        if (to) void translate(words(cue), to).catch(() => {})
      }
      return {
        source: Array.from(track.activeCues || [], words)
          .join(' ')
          .trim(),
        top: undefined,
      }
    }
  }
  function clear() {
    if (drawn) show()
    drawn = text = last = ''
  }
  function tick() {
    if (!enabled() || broken) return clear()
    const video = playing()
    const found = video && read(video)
    if (!video || !found?.source) return clear()
    if (found.source !== last) {
      last = found.source
      text = ''
      const to = target(last)
      const asked = last
      if (to)
        void translate(asked, to).then(
          (result) => {
            if (last !== asked) return
            text = result
            tick()
          },
          () => {
            // Without an engine every line would fail the same way.
            broken = true
            clear()
          },
        )
    }
    if (!text) {
      if (drawn) show()
      drawn = ''
      return
    }
    const box = video.getBoundingClientRect()
    const caption = {
      text,
      left: Math.round(box.left),
      width: Math.round(box.width),
      bottom: Math.round(innerHeight - (found.top ?? box.bottom - box.height * 0.17) + 4),
      size: Math.round(Math.min(26, Math.max(14, box.width / 42))),
    }
    const key = JSON.stringify(caption)
    if (key === drawn) return
    drawn = key
    show(caption)
  }
  return {
    start() {
      broken = false
      timer ||= window.setInterval(() => {
        if (document.visibilityState === 'visible' && document.querySelector('video')) tick()
        else if (drawn) clear()
      }, 250)
    },
    stop() {
      clearInterval(timer)
      timer = 0
      clear()
    },
  }
}
