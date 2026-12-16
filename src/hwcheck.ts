// Hardware check (A4): what this device can run, as the green / yellow / red "Will it run here?" dots the shared
// renderer already draws (snapshot.runHere). The bridge runs the check; this module holds the rules and the notice.
//
// The check reads the chip, GPU and memory, then runs two N64 games muted at 4x speed for 8 seconds each:
// Super Mario 64 stands for medium games, Perfect Dark for heavy ones. The result is emulated frames per second;
// 60 is full speed. Each game's level comes from its weight (data/weights.json, packed into library.json):
//   SNES                 green (Snes9x runs at many times full speed on any arm64 phone)
//   N64 light            Mario 64 speed  >= 1.0x green, >= 0.7x yellow, else red
//   N64 medium           Mario 64 speed  >= 1.3x green, >= 0.95x yellow, else red
//   N64 heavy            Perfect Dark speed >= 1.3x green, >= 0.95x yellow, else red
//   Wii (weight 'wii')   estimated Wii speed = Perfect Dark speed x WII_FACTOR, then >= 1.3x green, >= 0.95x yellow
//                        (W3: no Wii game is run in the check, as the Wii games may not be on the device yet)
// The 1.3x margin covers busier scenes than the few seconds the check sees.

export type Level = 'green' | 'yellow' | 'red'
export type Weight = 'light' | 'medium' | 'heavy' | 'wii'
export interface Device { name: string; manufacturer: string; model: string; soc: string; android: string; ramGb: number; cores: number; cpuGhz: number; gpuVendor: string; gpu: string }
export interface CheckResult { device: Device; fps: { medium: number; heavy: number }; at: number }
export interface CheckGame { id: string; console: string; title: string; weight?: Weight }

/** The two benchmark games (library titles) and the weight each stands for. */
export const BENCH: { weight: 'medium' | 'heavy'; title: string }[] = [
  { weight: 'medium', title: 'Super Mario 64' },
  { weight: 'heavy', title: 'Perfect Dark' }
]

const speed = (fps: number) => fps / 60

/**
 * Wii speed per unit of Perfect Dark speed, measured on the Galaxy Tab S7 (W3): Perfect Dark 4.5x; Dolphin's
 * unthrottled speed on the Wii games' title screens 1.62x (Donkey Kong Country Returns, the slowest) to 3.87x.
 * 1.62 / 4.5 = 0.36, rounded down.
 */
export const WII_FACTOR = 0.35

export function levelOf(g: CheckGame, r: CheckResult): Level {
  if (g.console === 'snes') return 'green'
  const weight = g.weight ?? 'medium'
  const s = weight === 'wii' ? speed(r.fps.heavy) * WII_FACTOR : speed(weight === 'heavy' ? r.fps.heavy : r.fps.medium)
  const [green, yellow] = weight === 'light' ? [1.0, 0.7] : [1.3, 0.95]
  return s >= green ? 'green' : s >= yellow ? 'yellow' : 'red'
}

export const levels = (games: CheckGame[], r: CheckResult): Record<string, Level> =>
  Object.fromEntries(games.map((g) => [g.id, levelOf(g, r)]))

/** A short class name for the device, from the heavy game's speed. */
export const deviceClass = (r: CheckResult): string => {
  const s = speed(r.fps.heavy)
  return s >= 1.3 ? 'strong' : s >= 0.95 ? 'good' : 'basic'
}

// Chip model numbers people do not recognise, as their marketing names (Build.SOC_MODEL).
const CHIPS: Record<string, string> = {
  SM8150: 'Snapdragon 855', SM8250: 'Snapdragon 865', SM8350: 'Snapdragon 888', SM8450: 'Snapdragon 8 Gen 1',
  SM8475: 'Snapdragon 8+ Gen 1', SM8550: 'Snapdragon 8 Gen 2', SM8650: 'Snapdragon 8 Gen 3', SM8750: 'Snapdragon 8 Elite',
  SM7325: 'Snapdragon 778G', SM7450: 'Snapdragon 7 Gen 1', SM6375: 'Snapdragon 695',
  GS101: 'Google Tensor', GS201: 'Google Tensor G2', ZUMA: 'Google Tensor G3', ZUMAPRO: 'Google Tensor G4'
}
export function chipName(d: Device): string {
  const model = d.soc.split(' ').pop()?.toUpperCase() ?? ''
  return CHIPS[model] ?? d.soc
}

// ---------- text (the notice is Android-only, so its words live here, in both app languages) ----------
type Lang = 'en' | 'es'
const TEXT = {
  en: {
    introTitle: 'What can this device run?',
    introBody: 'LaunchME will check this device: two N64 games play by themselves for about 12 seconds each, muted. Then every game gets a dot: green runs well, yellow may slow down, red is too heavy.',
    start: 'Check now',
    later: 'Later',
    autoStart: 'Starting in {n}…',
    running: 'Checking this device…',
    doneTitle: '{device}',
    doneSub: '{chip} · {gpu} · {ram} GB',
    summary: '{green} of {total} games run well on this device.',
    summaryMore: '{yellow} may slow down, {red} too heavy.',
    speeds: 'Measured: Super Mario 64 at {m}× full speed, Perfect Dark at {h}×.',
    listTitle: 'Games that may not run smoothly',
    footer: 'Each game shows its dot. Run the check again from Settings → Check this device.',
    ok: 'OK',
    cancelled: 'Device check stopped. Run it from Settings → Check this device.',
    failed: 'The device check could not finish: {e}',
    yellow: 'May slow down',
    red: 'Too heavy',
    settingsLabel: 'Check this device',
    settingsValue: '{green} of {total} run well',
    settingsNever: 'Not checked yet'
  },
  es: {
    introTitle: '¿Qué puede correr este dispositivo?',
    introBody: 'LaunchME revisará este dispositivo: dos juegos de N64 se juegan solos unos 12 segundos cada uno, sin sonido. Luego cada juego tendrá un punto: verde corre bien, amarillo puede ir lento, rojo es demasiado pesado.',
    start: 'Revisar ahora',
    later: 'Más tarde',
    autoStart: 'Empieza en {n}…',
    running: 'Revisando este dispositivo…',
    doneTitle: '{device}',
    doneSub: '{chip} · {gpu} · {ram} GB',
    summary: '{green} de {total} juegos corren bien en este dispositivo.',
    summaryMore: '{yellow} pueden ir lentos, {red} demasiado pesados.',
    speeds: 'Medido: Super Mario 64 a {m}× la velocidad normal, Perfect Dark a {h}×.',
    listTitle: 'Juegos que pueden no ir fluidos',
    footer: 'Cada juego muestra su punto. Repite la revisión en Ajustes → Revisar este dispositivo.',
    ok: 'OK',
    cancelled: 'Revisión detenida. Hazla desde Ajustes → Revisar este dispositivo.',
    failed: 'La revisión no pudo terminar: {e}',
    yellow: 'Puede ir lento',
    red: 'Demasiado pesado',
    settingsLabel: 'Revisar este dispositivo',
    settingsValue: '{green} de {total} corren bien',
    settingsNever: 'Sin revisar'
  }
}
export type TextKey = keyof typeof TEXT.en
export const tx = (lang: Lang, key: TextKey, vars: Record<string, string | number> = {}) =>
  TEXT[lang][key].replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m))

/** The shared renderer's "Will it run here?" strings, reworded for a phone or tablet (i18n override hook). */
export const RUN_TEXT_OVERRIDES = {
  en: {
    'run.dotRated': '{r} on this device (your rating)',
    'run.dotGuess': '{r} on this device (device check)',
    'run.guess': '{r} (device check)',
    'run.sub': '{title} on this device',
    'run.saved': '{title}: {r} on this device',
    'run.noteHtml': '<p class="note">Your answer sets the dot on this game for this device: green for Smooth, red for Choppy. LaunchME stops asking once a game has an answer. Change it in the game’s details.</p>',
    'detail.onPc': 'On this device',
    // Settings footer: the Windows text names F11, performance presets and the PC.
    'set.noteHtml': '<p class="note">Picture changes apply the next time a game starts. LaunchME runs fully offline; everything it saves stays on this device.</p>'
  },
  es: {
    'run.dotRated': '{r} en este dispositivo (tu calificación)',
    'run.dotGuess': '{r} en este dispositivo (revisión)',
    'run.guess': '{r} (revisión)',
    'run.sub': '{title} en este dispositivo',
    'run.saved': '{title}: {r} en este dispositivo',
    'run.noteHtml': '<p class="note">Tu respuesta pone el punto de este juego para este dispositivo: verde para Fluido, rojo para Entrecortado. LaunchME deja de preguntar cuando un juego ya tiene respuesta. Puedes cambiarla en los detalles del juego.</p>',
    'detail.onPc': 'En este dispositivo',
    'set.noteHtml': '<p class="note">Los cambios de imagen se aplican la próxima vez que inicie un juego. LaunchME funciona sin internet; todo lo que guarda se queda en este dispositivo.</p>'
  }
}

// ---------- the notice (a small modal of its own, over the launcher) ----------
const CSS = `
.hw-scrim{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(3,4,8,.72);backdrop-filter:blur(6px)}
.hw-card{width:min(760px,88vw);max-height:86vh;overflow:auto;background:#0d0e14;border:1px solid rgba(255,255,255,.12);border-radius:22px;padding:34px 38px;color:#eef0f5;font:400 19px/1.45 system-ui,Roboto,sans-serif;box-shadow:0 30px 80px rgba(0,0,0,.6)}
.hw-card h2{margin:0 0 6px;font-size:30px;font-weight:700;color:#fff;text-transform:none;letter-spacing:normal}
.hw-sub{color:#9aa0ae;font-size:16px;margin-bottom:18px}
.hw-big{font-size:24px;font-weight:600;margin:14px 0 4px}
.hw-dim{color:#9aa0ae}
.hw-list{margin:14px 0 0;padding:0;list-style:none;columns:2;column-gap:28px}
.hw-list li{break-inside:avoid;padding:5px 0;display:flex;gap:10px;align-items:center}
.hw-dot{width:12px;height:12px;border-radius:50%;flex:none}
.hw-dot.yellow{background:#f2b705}.hw-dot.red{background:#e5322d}.hw-dot.green{background:#1fbf6a}
.hw-bar{height:6px;border-radius:3px;background:rgba(255,255,255,.08);overflow:hidden;margin:18px 0 6px}
.hw-bar i{display:block;height:100%;width:30%;background:#e5322d;animation:hw-slide 1.2s ease-in-out infinite}
@keyframes hw-slide{0%{transform:translateX(-100%)}100%{transform:translateX(340%)}}
.hw-actions{display:flex;gap:14px;margin-top:26px;justify-content:flex-end}
.hw-btn{font:600 19px system-ui,Roboto,sans-serif;padding:14px 26px;border-radius:14px;border:0;color:#fff;background:rgba(255,255,255,.09)}
.hw-btn.primary{background:#e5322d}
.hw-btn:focus-visible{outline:3px solid #fff;outline-offset:2px}
`

export interface NoticeButton { label: string; primary?: boolean; run: () => void }
let current: { el: HTMLElement; buttons: NoticeButton[] } | null = null

export const noticeOpen = () => !!current

export function closeNotice(): void {
  current?.el.remove()
  current = null
}

/** Shows (or replaces) the notice. The first primary button answers Enter; the last button answers Escape/Back. */
export function showNotice(html: string, buttons: NoticeButton[]): void {
  if (!document.getElementById('hw-style')) {
    const st = document.createElement('style')
    st.id = 'hw-style'
    st.textContent = CSS
    document.head.append(st)
  }
  closeNotice()
  const el = document.createElement('div')
  el.className = 'hw-scrim'
  el.innerHTML = `<div class="hw-card" role="dialog" aria-modal="true">${html}<div class="hw-actions"></div></div>`
  const bar = el.querySelector('.hw-actions')!
  for (const b of buttons) {
    const btn = document.createElement('button')
    btn.className = `hw-btn${b.primary ? ' primary' : ''}`
    btn.textContent = b.label
    btn.addEventListener('click', (e) => {
      e.stopPropagation()
      b.run()
    })
    bar.append(btn)
  }
  // The launcher body is zoomed for TVs; the notice sits outside it at its own size.
  document.documentElement.append(el)
  current = { el, buttons }
  ;(bar.querySelector('.primary') as HTMLElement | null)?.focus()
}

/** Back button or Escape: the last button (Later / OK). */
export function noticeBack(): void {
  current?.buttons[current.buttons.length - 1]?.run()
}

/** A controller key while the notice is open (from src/bridge.ts): left/right move, A presses, B is Back; up/down
 *  (and the right stick's pgup/pgdn) scroll a long text (.hw-scroll, the free edition's Licenses). */
export function noticePad(key: string): void {
  if (!current) return
  const scroll = current.el.querySelector<HTMLElement>('.hw-scroll')
  const step = { up: -120, down: 120, pgup: -480, pgdn: 480 }[key]
  if (scroll && step) {
    scroll.scrollBy({ top: step, behavior: 'smooth' })
    return
  }
  const btns = [...current.el.querySelectorAll<HTMLButtonElement>('.hw-btn')]
  const i = btns.indexOf(document.activeElement as HTMLButtonElement)
  if (key === 'left' || key === 'right') btns[(i + (key === 'right' ? 1 : -1) + btns.length) % btns.length]?.focus()
  else if (key === 'a') (btns[i] ?? btns[0])?.click()
  else if (key === 'b') noticeBack()
}

// Keys go to the notice, not to the launcher behind it.
window.addEventListener(
  'keydown',
  (e) => {
    if (!current) return
    e.stopImmediatePropagation()
    if (e.key === 'Escape' || e.key === 'GoBack') {
      e.preventDefault()
      noticeBack()
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      noticePad(e.key === 'ArrowRight' ? 'right' : 'left')
      e.preventDefault()
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      noticePad(e.key === 'ArrowDown' ? 'down' : 'up')
      e.preventDefault()
    }
  },
  true
)

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
