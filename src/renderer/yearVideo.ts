// Year-in-review video (V6): a 60-second 1920×1080 film of one Stats period, drawn on a canvas and recorded in real
// time with the browser's MediaRecorder (VP9 + Opus WebM), over LaunchME's own ambient loop. Nothing is downloaded
// and no ffmpeg is used. Scenes:
//   title · the big numbers (hours, sessions, games) · the top games (up to 5, each over its last picture or its
//   blurred cover) · hours per console · highlights (longest session, streak, best month) · a picture wall outro.
// Pictures come in through the launchme:// protocol with CORS, so the canvas stays recordable.
import type { Summary } from './stats'
import { t as tr, tn } from '../i18n'

export interface VideoGame { id: string; title: string; console: string; picture: string | null; cover: string | null; seconds: number; plays: number }
export interface VideoInput {
  /** "2026" or "All time". */
  periodLabel: string
  player: string
  summary: Summary
  top: VideoGame[]
  /** Pictures for the outro wall (frames, save-state shots, covers), any number. */
  wall: string[]
  longestTitle: string | null
  /** The ambient loop as a data: URL. */
  musicUrl: string
}

export const VIDEO_SECONDS = 60
const W = 1920
const H = 1080
const RED = '#ff2a2a'
const FONT = "'Segoe UI', system-ui, sans-serif"

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x))
const ease = (x: number) => 1 - Math.pow(1 - clamp(x), 3)

function loadImage(url: string | null): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null)
  return new Promise((done) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => done(img)
    img.onerror = () => done(null)
    img.src = url
  })
}

/** "128 h", "3.4 h", "42 min". */
const hoursText = (sec: number) => (sec < 3600 ? `${Math.max(1, Math.round(sec / 60))} min` : `${sec / 3600 < 100 ? (sec / 3600).toFixed(1) : Math.round(sec / 3600)} h`)
const durText = (sec: number) => (sec < 3600 ? `${Math.round(sec / 60)} min` : `${Math.floor(sec / 3600)} h ${String(Math.round((sec % 3600) / 60)).padStart(2, '0')} min`)

interface Scene { name: string; dur: number; draw: (ctx: CanvasRenderingContext2D, t: number, p: number) => void }

/** Image drawn to cover the frame, zooming slowly (Ken Burns); `blur` for covers used as backdrops. */
function backdrop(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, p: number, blur = 0, dir = 1): void {
  ctx.fillStyle = '#07080b'
  ctx.fillRect(0, 0, W, H)
  if (!img) return
  const z = 1.06 + 0.1 * p
  const s = Math.max(W / img.width, H / img.height) * z
  const w = img.width * s
  const h = img.height * s
  ctx.save()
  if (blur) ctx.filter = `blur(${blur}px) brightness(0.7)`
  ctx.drawImage(img, (W - w) / 2 + dir * (p - 0.5) * 60, (H - h) / 2 - (p - 0.5) * 30, w, h)
  ctx.restore()
}

function shade(ctx: CanvasRenderingContext2D, from = 0.15, to = 0.85): void {
  const g = ctx.createLinearGradient(0, 0, W * 0.75, 0)
  g.addColorStop(0, `rgba(5,6,9,${to})`)
  g.addColorStop(1, `rgba(5,6,9,${from})`)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
}

function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, opts: { weight?: number; color?: string; align?: CanvasTextAlign; spacing?: number; alpha?: number } = {}): void {
  ctx.save()
  ctx.globalAlpha *= opts.alpha ?? 1
  ctx.font = `${opts.weight ?? 600} ${size}px ${FONT}`
  ctx.fillStyle = opts.color ?? '#eef0f5'
  ctx.textAlign = opts.align ?? 'left'
  ctx.textBaseline = 'alphabetic'
  if (opts.spacing) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${opts.spacing}px`
  ctx.fillText(s, x, y)
  ctx.restore()
}

/** Words that fit `maxW` on up to `lines` lines. */
function wrap(ctx: CanvasRenderingContext2D, s: string, size: number, maxW: number, lines = 2): string[] {
  ctx.font = `700 ${size}px ${FONT}`
  const out: string[] = []
  let cur = ''
  for (const word of s.split(/\s+/)) {
    const next = cur ? `${cur} ${word}` : word
    if (ctx.measureText(next).width > maxW && cur) {
      out.push(cur)
      cur = word
    } else cur = next
  }
  if (cur) out.push(cur)
  if (out.length > lines) out.splice(lines - 1, out.length, `${out.slice(lines - 1).join(' ').slice(0, 28)}…`)
  return out
}

async function buildScenes(input: VideoInput): Promise<Scene[]> {
  const s = input.summary
  const tops = await Promise.all(input.top.map(async (g) => ({ g, pic: await loadImage(g.picture), cover: await loadImage(g.cover) })))
  const wall = (await Promise.all(input.wall.slice(0, 18).map(loadImage))).filter((x): x is HTMLImageElement => !!x)
  const titleBg = tops.find((x) => x.pic)?.pic ?? tops[0]?.cover ?? null
  const scenes: Scene[] = []

  scenes.push({
    name: 'title',
    dur: 5,
    draw: (ctx, t, p) => {
      backdrop(ctx, titleBg, p, 18)
      ctx.fillStyle = 'rgba(5,6,9,0.55)'
      ctx.fillRect(0, 0, W, H)
      text(ctx, 'LAUNCHME', W / 2, 400, 30, { align: 'center', color: RED, spacing: 10, weight: 700, alpha: ease(t / 0.8) })
      text(ctx, input.periodLabel === 'All time' ? tr('yvd.titleAll') : tr('yvd.titleYear', { p: input.periodLabel }), W / 2, 540, 104, { align: 'center', weight: 700, alpha: ease((t - 0.4) / 0.9) })
      text(ctx, input.player, W / 2, 630, 44, { align: 'center', color: '#a9afbd', alpha: ease((t - 1) / 0.9) })
    }
  })

  scenes.push({
    name: 'numbers',
    dur: 7,
    draw: (ctx, t) => {
      backdrop(ctx, null, 0)
      const items: [string, string][] = [
        [hoursText(s.total * ease(t / 2.2)), tr('st.played')],
        [String(Math.round(s.sessions * ease((t - 0.4) / 2.2))), tn('st.sessions', s.sessions)],
        [String(Math.round(s.games * ease((t - 0.8) / 2.2))), tn('st.games', s.games)]
      ]
      text(ctx, tr('yvd.inNumbers'), W / 2, 250, 30, { align: 'center', color: RED, spacing: 8, weight: 700 })
      items.forEach(([v, l], i) => {
        const x = W / 2 + (i - 1) * 560
        const a = ease((t - i * 0.4) / 0.6)
        text(ctx, v, x, 600, 150, { align: 'center', weight: 700, alpha: a })
        text(ctx, l, x, 680, 44, { align: 'center', color: '#a9afbd', alpha: a })
      })
    }
  })

  tops.forEach(({ g, pic, cover }, i) => {
    scenes.push({
      name: `top${i + 1}`,
      dur: tops.length >= 5 ? 5.4 : tops.length >= 3 ? 7 : 9,
      draw: (ctx, t, p) => {
        backdrop(ctx, pic ?? cover, p, pic ? 0 : 24, i % 2 ? -1 : 1)
        shade(ctx)
        const slide = (1 - ease(t / 0.7)) * -80
        if (cover) {
          const ch = 560
          const cw = Math.min(460, (cover.width / cover.height) * ch)
          ctx.save()
          ctx.globalAlpha *= ease(t / 0.7)
          ctx.shadowColor = 'rgba(0,0,0,0.7)'
          ctx.shadowBlur = 50
          ctx.drawImage(cover, 140 + slide, (H - ch) / 2, cw, ch)
          ctx.restore()
        }
        const x = cover ? 680 : 160
        text(ctx, `#${i + 1}`, x, 330, 120, { color: RED, weight: 800, alpha: ease(t / 0.6) })
        wrap(ctx, g.title, 84, W - x - 160).forEach((line, n) => text(ctx, line, x, 450 + n * 96, 84, { weight: 700, alpha: ease((t - 0.2) / 0.7) }))
        text(ctx, `${hoursText(g.seconds)} · ${tn('st.nSessions', g.plays)}`, x, 690, 46, { color: '#c6cad3', alpha: ease((t - 0.5) / 0.7) })
      }
    })
  })

  const consoles = s.perConsole.filter((c) => c.seconds > 0)
  if (consoles.length > 1) {
    scenes.push({
      name: 'consoles',
      dur: 6,
      draw: (ctx, t) => {
        backdrop(ctx, null, 0)
        text(ctx, tr('yvd.perConsole'), 200, 240, 30, { color: RED, spacing: 8, weight: 700 })
        const max = Math.max(...consoles.map((c) => c.seconds))
        consoles.forEach((c, i) => {
          const y = 340 + i * 130
          const w = (1100 * c.seconds) / max * ease((t - i * 0.25) / 1.2)
          text(ctx, c.name, 200, y + 50, 44, { weight: 600 })
          ctx.fillStyle = c.color
          ctx.fillRect(700, y + 12, Math.max(4, w), 56)
          text(ctx, hoursText(c.seconds), 720 + w, y + 56, 40, { color: '#c6cad3', alpha: ease((t - i * 0.25 - 0.8) / 0.5) })
        })
      }
    })
  }

  const best = s.months.reduce((a, m) => (m.seconds > a.seconds ? m : a), s.months[0])
  const facts: [string, string][] = []
  if (s.longest && input.longestTitle) facts.push([tr('yvd.longest'), tr('yvd.longestValue', { d: durText(s.longest.seconds), title: input.longestTitle })])
  if (s.streak > 1) facts.push([tr('yvd.streak'), tr('yvd.streakValue', { n: s.streak })])
  if (best && best.seconds > 0) facts.push([tr('yvd.bestMonth'), `${best.label} · ${hoursText(best.seconds)}`])
  if (facts.length) {
    scenes.push({
      name: 'highlights',
      dur: 6,
      draw: (ctx, t) => {
        backdrop(ctx, null, 0)
        text(ctx, tr('yvd.highlights'), 200, 260, 30, { color: RED, spacing: 8, weight: 700 })
        facts.forEach(([k, v], i) => {
          const a = ease((t - 0.3 - i * 0.6) / 0.7)
          text(ctx, k, 200, 400 + i * 190, 40, { color: '#a9afbd', alpha: a })
          text(ctx, v.length > 52 ? `${v.slice(0, 51)}…` : v, 200, 470 + i * 190, 64, { weight: 700, alpha: a })
        })
      }
    })
  }

  scenes.push({
    name: 'outro',
    dur: 5,
    draw: (ctx, t, p) => {
      ctx.fillStyle = '#07080b'
      ctx.fillRect(0, 0, W, H)
      const cols = 6
      const rows = 3
      const tw = W / cols
      const th = H / rows
      for (let i = 0; i < cols * rows && wall.length; i++) {
        const img = wall[i % wall.length]
        const a = ease((t - (i % 7) * 0.12) / 0.8) * 0.55
        const s2 = Math.max(tw / img.width, th / img.height) * (1.05 + 0.05 * p)
        ctx.save()
        ctx.globalAlpha *= a
        ctx.beginPath()
        ctx.rect((i % cols) * tw + 3, Math.floor(i / cols) * th + 3, tw - 6, th - 6)
        ctx.clip()
        ctx.drawImage(img, (i % cols) * tw + (tw - img.width * s2) / 2, Math.floor(i / cols) * th + (th - img.height * s2) / 2, img.width * s2, img.height * s2)
        ctx.restore()
      }
      ctx.fillStyle = 'rgba(5,6,9,0.5)'
      ctx.fillRect(0, 0, W, H)
      const next = /^\d{4}$/.test(input.periodLabel) ? tr('yvd.seeYou', { y: Number(input.periodLabel) + 1 }) : tr('yvd.keepPlaying')
      text(ctx, next, W / 2, 560, 110, { align: 'center', weight: 700, alpha: ease((t - 0.6) / 0.9) })
      text(ctx, 'LAUNCHME', W / 2, 650, 30, { align: 'center', color: RED, spacing: 10, weight: 700, alpha: ease((t - 1) / 0.9) })
    }
  })

  // Stretch or squeeze the scenes to exactly VIDEO_SECONDS.
  const total = scenes.reduce((a, x) => a + x.dur, 0)
  for (const x of scenes) x.dur *= VIDEO_SECONDS / total
  return scenes
}

export interface Recording { blob: Blob; mime: string }

/**
 * Draw and record the film on `canvas` (1920×1080) in real time. `onTick` gets the seconds done; `signal` stops it
 * (the promise then rejects with 'cancelled'). The music is also heard while recording when `listen` is true.
 */
export async function recordYearVideo(canvas: HTMLCanvasElement, input: VideoInput, opts: { onTick?: (sec: number) => void; signal?: AbortSignal; listen?: boolean } = {}): Promise<Recording> {
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const scenes = await buildScenes(input)
  const draw = (t: number) => {
    let start = 0
    for (const sc of scenes) {
      if (t < start + sc.dur || sc === scenes[scenes.length - 1]) {
        const lt = t - start
        ctx.save()
        // Each scene fades in from black and out to black (0.45 s).
        ctx.globalAlpha = clamp(Math.min(lt / 0.45, (sc.dur - lt) / 0.45))
        ctx.fillStyle = '#000'
        ctx.fillRect(0, 0, W, H)
        sc.draw(ctx, lt, clamp(lt / sc.dur))
        ctx.restore()
        return
      }
      start += sc.dur
    }
  }
  draw(0)

  // Music: the ambient loop, faded in and out, into the recording (and the speakers when listening).
  const audio = new AudioContext({ sampleRate: 48000 })
  const bin = atob(input.musicUrl.slice(input.musicUrl.indexOf(',') + 1))
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  const buf = await audio.decodeAudioData(bytes.buffer)
  const src = audio.createBufferSource()
  src.buffer = buf
  src.loop = true
  const gain = audio.createGain()
  const dest = audio.createMediaStreamDestination()
  src.connect(gain)
  gain.connect(dest)
  if (opts.listen) gain.connect(audio.destination)

  const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()])
  const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m)) ?? 'video/webm'
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 160_000 })
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  const stopped = new Promise<void>((r) => (rec.onstop = () => r()))

  const now = audio.currentTime
  const LEVEL = 0.9
  gain.gain.setValueAtTime(0, now)
  gain.gain.linearRampToValueAtTime(LEVEL, now + 2)
  gain.gain.setValueAtTime(LEVEL, now + VIDEO_SECONDS - 3.5)
  gain.gain.linearRampToValueAtTime(0, now + VIDEO_SECONDS - 0.3)
  src.start(now)
  rec.start(1000)
  const t0 = performance.now()
  let cancelled = false
  await new Promise<void>((done) => {
    const frame = () => {
      const t = (performance.now() - t0) / 1000
      if (opts.signal?.aborted) {
        cancelled = true
        return done()
      }
      if (t >= VIDEO_SECONDS) {
        draw(VIDEO_SECONDS - 0.001)
        return done()
      }
      draw(t)
      opts.onTick?.(t)
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  })
  rec.stop()
  await stopped
  src.stop()
  await audio.close()
  stream.getTracks().forEach((tr) => tr.stop())
  if (cancelled) throw new Error('cancelled')
  return { blob: new Blob(chunks, { type: mime }), mime }
}
