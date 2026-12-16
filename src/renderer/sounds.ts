// UI sounds: five short WAVs made offline by scripts/make-ui-sounds.mjs, inlined into the bundle and
// played through Web Audio (no file or network access at run time, no delay on rapid input).
import moveWav from './assets/sfx/move.wav?inline'
import selectWav from './assets/sfx/select.wav?inline'
import backWav from './assets/sfx/back.wav?inline'
import tabWav from './assets/sfx/tab.wav?inline'
import launchWav from './assets/sfx/launch.wav?inline'

export type Sfx = 'move' | 'select' | 'back' | 'tab' | 'launch'
const SOURCES: Record<Sfx, string> = { move: moveWav, select: selectWav, back: backWav, tab: tabWav, launch: launchWav }
/** Repeats of one sound closer together than this are dropped (held directions repeat every 30 ms). */
const MIN_GAP_MS: Record<Sfx, number> = { move: 45, select: 60, back: 60, tab: 70, launch: 400 }

let ctx: AudioContext | null = null
let out: GainNode | null = null
const buffers = new Map<Sfx, AudioBuffer>()
const lastAt = new Map<Sfx, number>()
let enabled = true

function bytesOf(dataUrl: string): ArrayBuffer {
  const bin = atob(dataUrl.slice(dataUrl.indexOf(',') + 1))
  const u8 = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i)
  return u8.buffer
}

export async function initSounds(on: boolean): Promise<void> {
  enabled = on
  try {
    ctx = new AudioContext({ latencyHint: 'interactive' })
    out = ctx.createGain()
    out.gain.value = 0.8
    out.connect(ctx.destination)
    await Promise.all(
      (Object.keys(SOURCES) as Sfx[]).map(async (k) => buffers.set(k, await ctx!.decodeAudioData(bytesOf(SOURCES[k]))))
    )
  } catch {
    ctx = null
  }
  // For automated checks: how many sounds decoded, and how many played.
  ;(window as unknown as { launchmeSfx: () => { ready: number; played: number } }).launchmeSfx = () => ({ ready: buffers.size, played })
}
let played = 0

export function setSoundsEnabled(on: boolean): void {
  enabled = on
}

export function sfx(name: Sfx): void {
  if (!enabled || !ctx || !out) return
  const buf = buffers.get(name)
  if (!buf) return
  const now = performance.now()
  if (now - (lastAt.get(name) ?? 0) < MIN_GAP_MS[name]) return
  lastAt.set(name, now)
  if (ctx.state === 'suspended') void ctx.resume()
  const src = ctx.createBufferSource()
  src.buffer = buf
  src.connect(out)
  src.start()
  played++
  duck(buf.duration * 1000)
}

// ---------- background music (Settings → Background music: Off / Quiet / Normal, default Off) ----------
// A 64-second ambient loop made offline by scripts/make-ambient.mjs (Opus, loaded as its own chunk only when the
// music is on). It loops sample-exactly through Web Audio, dips under every UI sound, fades out when a game starts
// (or the launcher is hidden) and fades back in on return, where it left off.
export type MusicLevel = 'off' | 'quiet' | 'normal'
const MUSIC_GAIN: Record<MusicLevel, number> = { off: 0, quiet: 0.12, normal: 0.25 }
let musicLevel: MusicLevel = 'off'
let musicBuf: AudioBuffer | null = null
let musicSrc: AudioBufferSourceNode | null = null
let musicGain: GainNode | null = null
let duckGain: GainNode | null = null
/** Where the loop is (seconds into it) when it was last stopped, and the context time it was (re)started at. */
let musicPos = 0
let musicStartedAt = 0
let musicHeld = false
let musicStopTimer = 0

async function musicReady(): Promise<boolean> {
  if (!ctx) return false
  if (!musicBuf) {
    try {
      const { default: url } = await import('./assets/music/ambient.ogg?inline')
      musicBuf = await ctx.decodeAudioData(bytesOf(url))
    } catch {
      return false
    }
  }
  if (!musicGain) {
    duckGain = ctx.createGain()
    duckGain.connect(ctx.destination)
    musicGain = ctx.createGain()
    musicGain.gain.value = 0
    musicGain.connect(duckGain)
  }
  return true
}

/** Fades the music to `target` over `ms`; at 0 the loop stops after the fade (its place is kept). */
function musicFade(target: number, ms: number): void {
  if (!ctx || !musicGain) return
  const g = musicGain.gain
  const now = ctx.currentTime
  g.cancelScheduledValues(now)
  g.setValueAtTime(g.value, now)
  g.linearRampToValueAtTime(target, now + ms / 1000)
  clearTimeout(musicStopTimer)
  if (target === 0) musicStopTimer = window.setTimeout(stopLoop, ms + 50)
}

function startLoop(): void {
  if (!ctx || !musicBuf || !musicGain || musicSrc) return
  if (ctx.state === 'suspended') void ctx.resume()
  musicSrc = ctx.createBufferSource()
  musicSrc.buffer = musicBuf
  musicSrc.loop = true
  musicSrc.connect(musicGain)
  musicSrc.start(0, musicPos % musicBuf.duration)
  musicStartedAt = ctx.currentTime - (musicPos % musicBuf.duration)
}

function stopLoop(): void {
  if (!ctx || !musicSrc || !musicBuf) return
  musicPos = (ctx.currentTime - musicStartedAt) % musicBuf.duration
  musicSrc.stop()
  musicSrc.disconnect()
  musicSrc = null
}

const musicShouldPlay = () => musicLevel !== 'off' && !musicHeld && document.visibilityState === 'visible'

async function applyMusic(fadeMs: number): Promise<void> {
  if (!musicShouldPlay()) return musicFade(0, fadeMs)
  if (!(await musicReady()) || !musicShouldPlay()) return
  startLoop()
  musicFade(MUSIC_GAIN[musicLevel], fadeMs)
}

export function setMusic(level: MusicLevel): void {
  musicLevel = MUSIC_GAIN[level] !== undefined ? level : 'off'
  void applyMusic(musicSrc ? 600 : 2500)
}

/** A game is starting: fade the music out (Play). */
export function holdMusic(fadeMs = 700): void {
  musicHeld = true
  void applyMusic(fadeMs)
}

/** Back in the library: the music fades in again where it stopped. */
export function releaseMusic(): void {
  musicHeld = false
  void applyMusic(2500)
}

// Hidden launcher (a game in front, minimized): no music; shown again: back, unless a game holds it.
document.addEventListener('visibilitychange', () => void applyMusic(document.visibilityState === 'visible' ? 2500 : 300))

/** Dips the music under a UI sound for about `ms`. */
function duck(ms: number): void {
  if (!ctx || !duckGain || !musicSrc) return
  const g = duckGain.gain
  const now = ctx.currentTime
  g.cancelScheduledValues(now)
  g.setValueAtTime(g.value, now)
  g.linearRampToValueAtTime(0.4, now + 0.03)
  g.setValueAtTime(0.4, now + 0.03 + ms / 1000)
  g.linearRampToValueAtTime(1, now + 0.03 + ms / 1000 + 0.35)
  ducks++
}
let ducks = 0

// For automated checks: the music's state.
;(window as unknown as { launchmeMusic: () => unknown }).launchmeMusic = () => ({
  level: musicLevel,
  held: musicHeld,
  playing: !!musicSrc,
  gain: musicGain?.gain.value ?? 0,
  duck: duckGain?.gain.value ?? 1,
  ducks,
  frames: musicBuf?.length ?? 0,
  rate: musicBuf?.sampleRate ?? 0
})
