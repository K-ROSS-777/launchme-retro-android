// Guide overlay page (Xbox-guide style quick menu). Controller input arrives from the main process
// as 'overlay:nav' events; mouse and keyboard work too when the window has focus.
// Resume / Save / Load / Restart / Quit, plus system volume, game volume and mute (Core Audio in the
// main process), a clock, the controller's battery and the session's play time.
import { controlsCardHtml, type ControlsCard } from './controller'
import { applyStaticText, type Lang, langOf, locale, setLang, t } from '../i18n'
type Battery = 'wired' | 0 | 1 | 2 | 3 | null
interface Volume { system: number; systemMuted: boolean; game: number | null; gameMuted: boolean }
interface Info { title: string; console: string; canSaveStates: boolean; startedAt: number; battery: Battery; volume: Volume | null; controls?: ControlsCard | null; look?: 'now' | 'then' | null; lang?: Lang }
interface OverlayApi {
  onOverlayOpen(cb: (info: Info) => void): void
  onOverlayNav(cb: (key: string) => void): void
  onOverlayToast(cb: (msg: string) => void): void
  overlayAction(action: string): Promise<void>
  overlayVolume(change: Partial<Volume> | null): Promise<Volume | null>
  overlayBattery(): Promise<Battery>
}
const api = (window as unknown as { launchme: OverlayApi }).launchme
const CONSOLES: Record<string, string> = { snes: 'Super Nintendo', n64: 'Nintendo 64', wii: 'Wii', switch: 'Nintendo Switch', switch2: 'Nintendo Switch 2', switchrecomp: 'Nintendo Switch' }
const STEP = 5

const $ = (id: string) => document.getElementById(id)!
let items: HTMLElement[] = []
let sel = 0
let busy = false
let info: Info | null = null
let vol: Volume | null = null
let restartArmed = 0
let tick: number | null = null

function visibleItems(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('#menu .nav')].filter((b) => !b.hidden)
}
function select(i: number): void {
  items = visibleItems()
  sel = (i + items.length) % items.length
  items.forEach((b, n) => b.classList.toggle('sel', n === sel))
  // A panel taller than a short display scrolls: keep the selected row in view.
  items[sel]?.scrollIntoView({ block: 'nearest' })
  if (items[sel]?.dataset.action !== 'restart') restartArmed = 0
  // Controls card (V3) beside the panel while its row is selected.
  $('ctl').hidden = items[sel]?.dataset.panel !== 'controls'
}

/** Fits the card into the space right of the panel: 1 = a 340 px pad. */
function fitControls(): void {
  const card = document.querySelector<HTMLElement>('#ctl .ctl-card')
  if (!card) return
  const box = $('ctl').getBoundingClientRect()
  const scale = Math.max(0.6, Math.min(1.8, Math.min(box.width / 760, box.height / 420)))
  card.style.setProperty('--ctl-scale', scale.toFixed(2))
}
addEventListener('resize', fitControls)

function toast(msg: string): void {
  $('toast').textContent = msg
}

// ---------- status line ----------
function renderClock(): void {
  $('clock').textContent = new Date().toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' })
  if (info) {
    const mins = Math.floor((Date.now() - info.startedAt) / 60000)
    $('session').textContent = mins < 1 ? t('ov.playingLess') : mins < 60 ? t('ov.playingMin', { m: mins }) : t('ov.playingH', { h: Math.floor(mins / 60), m: mins % 60 })
  }
}

function renderBattery(b: Battery): void {
  const el = $('battery')
  el.hidden = b === null
  if (b === null) return
  el.className = `battery ${b === 'wired' ? 'wired' : `l${b}`}`
  const level = b === 'wired' ? '' : t((['ov.lvl0', 'ov.lvl1', 'ov.lvl2', 'ov.lvl3'] as const)[b])
  el.title = b === 'wired' ? t('ov.padWired') : t('ov.padBattery', { level })
  el.querySelector('em')!.textContent = b === 'wired' ? t('pad.wired') : level
}

// ---------- sound ----------
function renderVolume(): void {
  const sound = [...document.querySelectorAll<HTMLElement>('[data-vol]')]
  const sect = document.querySelector<HTMLElement>('#menu .sect')!
  sect.hidden = !vol
  sound.forEach((e) => (e.hidden = !vol))
  if (!vol) return
  $('v-system').textContent = vol.systemMuted ? t('ov.muted') : `${vol.system}`
  $('b-system').style.width = `${vol.systemMuted ? 0 : vol.system}%`
  const game = document.querySelector<HTMLElement>('[data-vol="game"]')!
  game.classList.toggle('off', vol.game === null)
  $('v-game').textContent = vol.game === null ? t('ov.noSound') : `${vol.game}`
  $('b-game').style.width = `${vol.game ?? 0}%`
  $('v-mute').textContent = t(vol.systemMuted ? 'opt.on' : 'opt.off')
  document.querySelector('[data-vol="mute"]')!.classList.toggle('on', vol.systemMuted)
}

async function changeVolume(kind: string, dir: number): Promise<void> {
  if (!vol) return
  let change: Partial<Volume> | null = null
  if (kind === 'system') change = { system: Math.max(0, Math.min(100, Math.round(vol.system / STEP) * STEP + dir * STEP)), ...(vol.systemMuted ? { systemMuted: false } : {}) }
  else if (kind === 'game' && vol.game !== null) change = { game: Math.max(0, Math.min(100, Math.round(vol.game / STEP) * STEP + dir * STEP)) }
  else if (kind === 'mute') change = { systemMuted: !vol.systemMuted }
  if (!change) return
  // Show the new value at once; the main process answers with the real state.
  vol = { ...vol, ...change } as Volume
  renderVolume()
  vol = (await api.overlayVolume(change)) ?? vol
  renderVolume()
}

// ---------- actions ----------
async function run(action: string): Promise<void> {
  if (busy) return
  if (action === 'restart') {
    // Restarting loses unsaved progress: ask for a second press.
    if (Date.now() - restartArmed > 3000) {
      restartArmed = Date.now()
      toast(t('ov.restartConfirm'))
      return
    }
    restartArmed = 0
  }
  if (action === 'look') toast(t(info?.look === 'then' ? 'ov.lookToNow' : 'ov.lookToThen'))
  busy = true
  try {
    await api.overlayAction(action)
  } finally {
    busy = false
  }
}

function activate(): void {
  const it = items[sel]
  if (!it) return
  if (it.dataset.action) void run(it.dataset.action)
  else if (it.dataset.vol === 'mute') void changeVolume('mute', 0)
}

function nav(key: string): void {
  const it = items[sel]
  if (key === 'up') select(sel - 1)
  else if (key === 'down') select(sel + 1)
  else if ((key === 'left' || key === 'right') && it?.dataset.vol && it.dataset.vol !== 'mute') void changeVolume(it.dataset.vol, key === 'left' ? -1 : 1)
  else if (key === 'a') activate()
  else if (key === 'b' || key === 'start') void run('resume')
}

api.onOverlayOpen((i) => {
  // L3: the launcher's language comes with each open.
  setLang(langOf(i.lang))
  applyStaticText()
  info = i
  vol = i.volume
  restartArmed = 0
  $('title').textContent = i.title
  $('console').textContent = CONSOLES[i.console] ?? i.console
  document.querySelectorAll<HTMLElement>('.state').forEach((b) => (b.hidden = !i.canSaveStates))
  // Then / Now (V4): RetroArch games only. A switches the look; the game restarts from the same moment.
  $('look-item').hidden = !i.look
  $('v-look').textContent = i.look === 'then' ? t('ov.thenCrt') : t('detail.now')
  // PC ports and recomps have their own control schemes: no Controls row.
  $('controls-item').hidden = !i.controls
  $('ctl').innerHTML = i.controls ? controlsCardHtml(i.controls) : ''
  $('ctl').hidden = true
  if (i.controls) requestAnimationFrame(() => {
    $('ctl').hidden = false
    fitControls()
    $('ctl').hidden = items[sel]?.dataset.panel !== 'controls'
  })
  toast(i.canSaveStates ? '' : t('ov.ownSaves'))
  renderBattery(i.battery)
  renderVolume()
  renderClock()
  select(0)
  if (tick !== null) clearInterval(tick)
  // Clock and play time each second; battery and volume (changed elsewhere) every few seconds.
  let n = 0
  tick = window.setInterval(async () => {
    renderClock()
    if (++n % 5 === 0) {
      renderBattery(await api.overlayBattery())
      vol = (await api.overlayVolume(null)) ?? vol
      renderVolume()
    }
  }, 1000)
})
api.onOverlayToast((msg) => {
  toast(msg)
  // The overlay was closed (empty toast from Quit/Restart): stop the timers.
  if (!msg && tick !== null) {
    clearInterval(tick)
    tick = null
  }
})
api.onOverlayNav(nav)

document.addEventListener('keydown', (e) => {
  const map: Record<string, string> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'a', Escape: 'b' }
  const k = map[e.key]
  if (k) {
    e.preventDefault()
    nav(k)
  }
})
$('menu').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('.nav')
  if (!b) return
  select(visibleItems().indexOf(b))
  if (b.classList.contains('slider')) {
    // Click on the bar sets the level directly.
    const bar = b.querySelector<HTMLElement>('.bar')!.getBoundingClientRect()
    const x = (e as MouseEvent).clientX
    if (x >= bar.left && x <= bar.right && vol) {
      const v = Math.round(((x - bar.left) / bar.width) * 100)
      const change = b.dataset.vol === 'system' ? { system: v, systemMuted: false } : vol.game !== null ? { game: v } : null
      if (change) void api.overlayVolume(change).then((r) => ((vol = r ?? vol), renderVolume()))
    }
  } else activate()
})
renderClock()
select(0)
