import { clamp, sentences, type Voice } from './model.ts'

export function voices(remote = false) {
  return typeof speechSynthesis === 'undefined'
    ? []
    : speechSynthesis
        .getVoices()
        .filter((voice) => /^en[-_]/i.test(voice.lang) && (remote || voice.localService))
}
export function segments(text: string) {
  return sentences(text)
    .flatMap(
      (sentence) => sentence.match(/[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-z0-9À-ÖØ-öø-ÿ'’"“”()\-–—,.;:!?%&/ ]*/g) || [],
    )
    .map((segment) => segment.trim())
    .filter(Boolean)
}
export class Speaker {
  private run = 0
  private timer = 0
  private current?: SpeechSynthesisUtterance
  playing = false
  stop() {
    this.run++
    this.playing = false
    clearTimeout(this.timer)
    if (this.current && typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
    this.current = undefined
  }
  async play(
    texts: string[],
    voice: Voice,
    level: number,
    onStep: (index: number, text: string) => void,
    done: (error?: string) => void,
    training = false,
  ) {
    this.stop()
    const run = this.run
    if (typeof speechSynthesis === 'undefined') {
      done('浏览器不支持朗读')
      return
    }
    if (!speechSynthesis.getVoices().length) await new Promise((resolve) => setTimeout(resolve, 320))
    if (run !== this.run) return
    const options = voices(voice.remote)
    const selected =
      options.find((option) => option.voiceURI === voice.voice) ||
      options.find((option) => option.lang.toLowerCase() === voice.accent.toLowerCase()) ||
      options[0] ||
      speechSynthesis.getVoices().find((option) => option.localService && /^zh[-_]/i.test(option.lang))
    if (!selected) {
      done('没有可用的英语音色，请在系统中安装英语语音，或在设置中允许在线音色')
      return
    }
    const repeat = training ? Math.max(voice.repeat, voice.adaptive && level <= 2 ? 2 : 1) : 1
    const queue = texts.flatMap((text, index) =>
      segments(text).flatMap((part) => Array.from({ length: repeat }, () => ({ index, part }))),
    )
    if (!queue.length) {
      done('这段文字中还没有可朗读的英语')
      return
    }
    this.playing = true
    let cursor = 0
    const next = () => {
      if (run !== this.run) return
      const item = queue[cursor++]
      if (!item) {
        this.playing = false
        this.current = undefined
        done()
        return
      }
      const utterance = (this.current = new SpeechSynthesisUtterance(item.part))
      utterance.voice = selected
      utterance.lang = /^en/i.test(selected.lang) ? selected.lang : voice.accent
      utterance.rate = clamp(voice.rate * (voice.adaptive && training ? 0.76 + 0.055 * level : 1), 0.5, 1.7)
      utterance.onstart = () => {
        if (run === this.run) onStep(item.index, item.part)
      }
      utterance.onend = () => {
        if (run !== this.run) return
        const wait = training
          ? voice.pause * (voice.adaptive && level < 3 ? 1.5 : 1) * 1000 +
            (voice.shadow ? Math.max(1200, item.part.length * 68) : 0)
          : 80
        this.timer = window.setTimeout(next, wait)
      }
      utterance.onerror = (event) => {
        if (run === this.run) {
          this.stop()
          done(`朗读中断：${event.error}`)
        }
      }
      speechSynthesis.speak(utterance)
    }
    next()
  }
}
export async function wavAudio(blob: Blob) {
  const context = new AudioContext({ sampleRate: 16000 })
  try {
    const buffer = await context.decodeAudioData(await blob.arrayBuffer())
    const samples = buffer.getChannelData(0)
    const bytes = new Uint8Array(44 + samples.length * 2)
    const view = new DataView(bytes.buffer)
    function tag(offset: number, text: string) {
      bytes.set(new TextEncoder().encode(text), offset)
    }
    tag(0, 'RIFF')
    view.setUint32(4, bytes.length - 8, true)
    tag(8, 'WAVEfmt ')
    view.setUint32(16, 16, true)
    view.setUint16(20, 1, true)
    view.setUint16(22, 1, true)
    view.setUint32(24, buffer.sampleRate, true)
    view.setUint32(28, buffer.sampleRate * 2, true)
    view.setUint16(32, 2, true)
    view.setUint16(34, 16, true)
    tag(36, 'data')
    view.setUint32(40, bytes.length - 44, true)
    for (let index = 0; index < samples.length; index++)
      view.setInt16(44 + index * 2, clamp(samples[index], -1, 1) * 32767, true)
    let binary = ''
    for (let start = 0; start < bytes.length; start += 8192)
      binary += String.fromCharCode(...bytes.subarray(start, start + 8192))
    return btoa(binary)
  } finally {
    await context.close()
  }
}
