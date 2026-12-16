// Launch curtain page: black backdrop with a "Starting…" card while the game boots. B on the
// controller (routed here by the main process), Esc, or the Cancel button stops a slow start.
import { controlsCardHtml, type ControlsCard } from './controller'
import { applyStaticText, type Lang, langOf, setLang, t } from '../i18n'
interface CurtainApi {
  onCurtainShow(cb: (info: { title: string; gameId: string; hasArt: boolean; resume: boolean; controls?: ControlsCard | null; lang?: Lang }) => void): void
  onCurtainReady(cb: () => void): void
  onCurtainVisible(cb: () => void): void
  curtainPainted(): void
  curtainCancel(): Promise<void>
}
const api = (window as unknown as { launchme: CurtainApi }).launchme
const $ = (id: string) => document.getElementById(id)!

/** Seconds before the elapsed counter shows, and before the slow-start note and Cancel show. */
const SHOW_ELAPSED = 3
const SHOW_SLOW = 12

let timer: number | null = null
let ctlTimer: number | null = null

/**
 * Controls card (V3) in the space under the launch card, scaled to fit it (the launch card stays exactly where the
 * launcher's copy is, so the hand-over does not move). Shown 450 ms after the curtain, hidden with the card.
 */
function showControls(card: ControlsCard | null | undefined): void {
  const el = $('ctl')
  if (ctlTimer !== null) clearTimeout(ctlTimer)
  el.classList.remove('in', 'out')
  el.innerHTML = card ? controlsCardHtml(card) : ''
  el.hidden = !card
  if (!card) return
  ctlTimer = window.setTimeout(() => {
    const below = innerHeight - Math.max($('art').getBoundingClientRect().bottom, document.querySelector('.lcard .info')!.getBoundingClientRect().bottom)
    const inner = el.querySelector<HTMLElement>('.ctl-card')!
    // 270 px is the card's height at scale 1; keep a margin above it.
    const scale = Math.max(0.55, Math.min(1.6, (below - innerHeight * 0.05) / 270))
    inner.style.setProperty('--ctl-scale', scale.toFixed(2))
    el.classList.add('in')
  }, 450)
}

function stopTimer(): void {
  if (timer !== null) clearInterval(timer)
  timer = null
}

api.onCurtainShow((info) => {
  // L3: the launcher's language comes with each show.
  setLang(langOf(info.lang))
  applyStaticText()
  stopTimer()
  const card = $('card')
  card.classList.remove('out')
  card.hidden = false
  // Same spinner phase as the launcher's copy of this card (both follow the clock), so the hand-over shows no jump.
  card.querySelector<HTMLElement>('.spinner')!.style.animationDelay = `-${Date.now() % 800}ms`
  $('what').textContent = t(info.resume ? 'launch.resuming' : 'launch.starting')
  $('title').textContent = info.title
  const art = $('art')
  art.style.backgroundImage = info.hasArt ? `url('launchme://art/${encodeURIComponent(info.gameId)}')` : ''
  art.hidden = !info.hasArt
  $('elapsed').textContent = ''
  $('slow').hidden = true
  showControls(info.controls)
  const t0 = Date.now()
  timer = window.setInterval(() => {
    const s = Math.floor((Date.now() - t0) / 1000)
    if (s >= SHOW_ELAPSED) $('elapsed').textContent = `${s} s`
    if (s >= SHOW_SLOW) $('slow').hidden = false
  }, 250)
})

api.onCurtainReady(() => {
  stopTimer()
  if (ctlTimer !== null) clearTimeout(ctlTimer)
  $('ctl').classList.add('out')
  $('card').classList.add('out')
  setTimeout(() => ($('card').hidden = true), 300)
})

// Just shown (still transparent): report once the layout has settled, so the window turns opaque on a finished
// frame. Moving to a display with another scale factor resizes the page once or twice right after showing.
api.onCurtainVisible(() => {
  const t0 = performance.now()
  let last = t0
  const onResize = (): void => void (last = performance.now())
  addEventListener('resize', onResize)
  const tick = (now: number): void => {
    if (now - last < 60 && now - t0 < 400) return void requestAnimationFrame(tick)
    removeEventListener('resize', onResize)
    // One more frame, so the settled layout is on screen before the window turns opaque.
    requestAnimationFrame(() => api.curtainPainted())
  }
  requestAnimationFrame(tick)
})

$('cancel').addEventListener('click', () => void api.curtainCancel())
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('slow').hidden) void api.curtainCancel()
})
document.addEventListener('mousemove', () => document.body.classList.add('mouse'), { once: true })
