// Android stand-in for the Windows app's Electron preload: provides window.launchme for the shared renderer.
// Everything the app keeps (favorites, history, settings) lives in the WebView's own storage inside the app.
// The library and its pictures are packed into the APK (public/data, public/media) by scripts/android-pack.mjs (A2).
import { App } from '@capacitor/app'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { FREE_TEXT, openLicenses } from './free'
import { BENCH, chipName, closeNotice, deviceClass, esc, levels, noticeBack, noticeOpen, noticePad, RUN_TEXT_OVERRIDES, showNotice, tx, type CheckGame, type CheckResult, type Device, type TextKey } from './hwcheck'

// Set by vite.config.js: the edition (LM_EDITION=free is LaunchME Retro) and its version from package.json.
declare const __LM_FREE__: boolean
declare const __LM_VERSION__: string
const FREE = __LM_FREE__
const VERSION = __LM_VERSION__

// The shared renderer says "PC" where a phone or tablet is meant (i18n override hook). The free edition also has its
// own About text (components, licenses and where the source is).
;(globalThis as { launchmeText?: unknown }).launchmeText = FREE
  ? { en: { ...RUN_TEXT_OVERRIDES.en, ...FREE_TEXT.en }, es: { ...RUN_TEXT_OVERRIDES.es, ...FREE_TEXT.es } }
  : RUN_TEXT_OVERRIDES

/** Native side (android/.../LaunchMePlugin.kt): runs games in GameActivity with LibretroDroid. */
interface GameExit { gameId: string; startedAt: number; endedAt: number; error?: string }
interface LaunchMePlugin {
  launch(o: { id: string; console: string; path: string; title: string; resume: boolean; snesFilter: string; lang: string }): Promise<{ backend: string }>
  states(): Promise<{ ids: string[]; pictures: string[]; dir: string }>
  addListener(event: 'gameExited', cb: (e: GameExit) => void): Promise<unknown>
  addListener(event: 'benchDone', cb: (e: { gameId: string; fps: number; error?: string }) => void): Promise<unknown>
  deviceInfo(): Promise<Device>
  bench(o: { id: string; console: string; path: string; title: string; label: string; lang?: string }): Promise<void>
  addListener(event: 'padNav', cb: (e: { key: string }) => void): Promise<unknown>
  addListener(event: 'padsChanged', cb: () => void): Promise<unknown>
  pads(): Promise<{ pads: { slot: number; battery: 0 | 1 | 2 | 3 | null; current: boolean }[] }>
  identifyPad(o: { slot: number }): Promise<{ ok: boolean }>
  setPadLayout(o: { nintendo: boolean }): Promise<void>
}
const native = registerPlugin<LaunchMePlugin>('LaunchMe')

type Json = Record<string, unknown>
type Cb<T> = (v: T) => void

// The consoles come from the packed library (SNES, N64 and, since W2, Wii).
const KNOWN_CONSOLES = ['snes', 'n64', 'wii']

// Pictures are packed as public/media/<kind>/<gameId>.jpg (art, thumb, blur). They need the extension: Capacitor
// answers a path without one with index.html. Continue pictures (state) are written by GameActivity into the app's
// storage as states/<gameId>.png and reach the WebView through Capacitor's file URLs.
// A Continue picture keeps its file name when a game saves again: the version (set at each snapshot) makes the
// WebView fetch it again instead of showing the cached one.
// A Continue point without a picture (the screen copy came out blank: GameActivity.copyGame) shows the game's cover.
let statesDir = ''
let statesVersion = 0
let statePictures = new Set<string>()
;(window as unknown as { launchmeMedia: (kind: string, id: string) => string }).launchmeMedia = (kind, id) =>
  (kind === 'state' || kind === 'frame') && statePictures.has(id)
    ? `${Capacitor.convertFileSrc(`${statesDir}/${id}.png`)}?v=${statesVersion}`
    : `./media/${kind === 'state' || kind === 'frame' ? 'art' : kind}/${id}.jpg`

const DEFAULT_QUALITY = {
  snesFilter: 'sharp',
  n64Resolution: 'auto',
  wiiResolution: 'auto',
  bezel: true,
  n64Deadzone: 'normal',
  n64Stick: 'quick',
  snesRunAhead: false,
  uiSounds: true,
  homeShelves: true,
  performance: 'balanced',
  showFps: false,
  attract: '5',
  autoRescan: false,
  rumble: true,
  music: 'off',
  buttonLayout: 'nintendo',
  runBadges: true,
  language: 'en'
}

// ---------- storage ----------
const KEY = 'launchme.'
function load<T>(name: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(KEY + name)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}
function save(name: string, value: unknown): void {
  localStorage.setItem(KEY + name, JSON.stringify(value))
}

// ---------- packed library ----------
interface PackedLibrary { consoles: Json[]; games: Json[]; generatedAt: string; art?: string[]; topRated?: Record<string, string[]> }
let packed: Promise<PackedLibrary> | null = null
function library(): Promise<PackedLibrary> {
  packed ??= fetch('./data/library.json')
    .then((r) => (r.ok ? (r.json() as Promise<PackedLibrary>) : Promise.reject(new Error(`library.json: ${r.status}`))))
    .catch(() => ({ consoles: [], games: [], generatedAt: new Date(0).toISOString() }))
  return packed
}

// ---------- events ----------
const listeners: Record<string, Cb<unknown>[]> = {}
const on = (name: string) => (cb: Cb<unknown>) => void (listeners[name] ??= []).push(cb)
const emit = (name: string, v?: unknown) => (listeners[name] ?? []).forEach((cb) => cb(v))

// Android back button: the launcher's B (close a drawer, leave a page). On the home screen it leaves the app.
if (Capacitor.isNativePlatform()) {
  void App.addListener('backButton', () => {
    const open = document.querySelector('aside.drawer:not([hidden]), section.modal:not([hidden]), section.stats-page:not([hidden])')
    if (noticeOpen()) noticeBack()
    else if (open) emit('pad:nav', 'b')
    else void App.minimizeApp()
  })
}

// ---------- controllers (A5) ----------
// MainActivity turns controller input into the launcher's pad:nav keys (LauncherPad.kt). While the hardware check's
// notice is open, they go to it instead.
const padLayout = () => void native.setPadLayout({ nintendo: { ...DEFAULT_QUALITY, ...load<Json>('quality', {}) }.buttonLayout === 'nintendo' }).catch(() => {})
if (Capacitor.isNativePlatform()) {
  padLayout()
  void native.addListener('padNav', ({ key }) => {
    if (noticeOpen()) noticePad(key)
    else emit('pad:nav', key)
  })
  void native.addListener('padsChanged', () => emit('pads:changed'))
}

/** Settings rows that do nothing on Android: window mode, the Windows performance presets, resolutions the cores do
 *  not take from Settings, bezels, stick tuning, run-ahead, FPS counter, launcher rumble, folder rescans, profiles,
 *  backups and Exit (Android apps are left with Home). */
const HIDDEN_SETTINGS = ['display', 'performance', 'switchGraphics', 'showFps', 'n64Resolution', 'wiiResolution', 'bezel', 'n64Stick', 'n64Deadzone', 'snesRunAhead', 'autoRescan', 'rumble', 'player', 'renamePlayer', 'backup', 'rescan', 'exit']

// ---------- playing ----------
interface SessionLine { id: string; console: string; start: number; seconds: number }
interface History { lastPlayed: number; playSeconds: number; plays: number }
let playing: { id: string; console: string } | null = null

async function nativeStates(): Promise<{ ids: string[]; pictures?: string[]; dir: string }> {
  if (!Capacitor.isNativePlatform()) return { ids: [], dir: '' }
  const st = await native.states().catch(() => ({ ids: [] as string[], pictures: [] as string[], dir: '' }))
  statesDir = st.dir
  statePictures = new Set(st.pictures ?? [])
  statesVersion = Date.now()
  return st
}

if (Capacitor.isNativePlatform()) {
  void native.addListener('gameExited', (e) => {
    const consoleId = playing?.id === e.gameId ? playing.console : e.gameId.split('-')[0]
    playing = null
    const seconds = Math.max(0, Math.round((e.endedAt - e.startedAt) / 1000))
    const history = load<Record<string, History>>('history', {})
    const h = history[e.gameId] ?? { lastPlayed: 0, playSeconds: 0, plays: 0 }
    history[e.gameId] = { lastPlayed: e.endedAt, playSeconds: h.playSeconds + seconds, plays: h.plays + 1 }
    save('history', history)
    const sessions = load<SessionLine[]>('sessions', [])
    sessions.push({ id: e.gameId, console: consoleId, start: e.startedAt, seconds })
    save('sessions', sessions.slice(-5000))
    emit('game:exited', { gameId: e.gameId, code: e.error ? 1 : 0, startedAt: e.startedAt })
    if (e.error) console.error(`[launchme] ${e.gameId}: ${e.error}`)
  })
}

// ---------- hardware check (A4) ----------
type PackedGame = CheckGame & { path: string }
const lang = (): 'en' | 'es' => (load<Json>('quality', {}).language === 'es' ? 'es' : 'en')
const T = (key: TextKey, vars?: Record<string, string | number>) => tx(lang(), key, vars)
const checkResult = () => load<CheckResult | null>('hwcheck', null)
let checking = false
let benchWait: ((r: { fps: number; error?: string }) => void) | null = null

if (Capacitor.isNativePlatform()) {
  void native.addListener('benchDone', (e) => {
    benchWait?.({ fps: e.fps, error: e.error })
    benchWait = null
  })
}

function benchOne(g: PackedGame, label: string): Promise<{ fps: number; error?: string }> {
  return new Promise((resolve) => {
    benchWait = resolve
    native.bench({ id: g.id, console: g.console, path: g.path, title: g.title, label, lang: lang() }).catch((err: Error) => {
      benchWait = null
      resolve({ fps: 0, error: err.message })
    })
  })
}

async function runCheck(): Promise<void> {
  if (checking || !Capacitor.isNativePlatform()) return
  checking = true
  try {
    showNotice(`<h2>${esc(T('running'))}</h2><div class="hw-bar"><i></i></div>`, [])
    const games = (await library()).games as unknown as PackedGame[]
    const device = await native.deviceInfo()
    const fps = { medium: 0, heavy: 0 }
    for (const [i, b] of BENCH.entries()) {
      const g = games.find((x) => x.title === b.title) ?? games.find((x) => x.console === 'n64' && x.weight === b.weight)
      if (!g) throw new Error(`no ${b.weight} N64 game to measure`)
      const r = await benchOne(g, `${i + 1} / ${BENCH.length}`)
      if (r.error === 'cancelled') {
        closeNotice()
        showNotice(`<p>${esc(T('cancelled'))}</p>`, [{ label: T('ok'), primary: true, run: closeNotice }])
        return
      }
      if (r.error) throw new Error(r.error)
      fps[b.weight] = r.fps
    }
    const result: CheckResult = { device, fps, at: Date.now() }
    save('hwcheck', result)
    emit('library:updated')
    showResult(result, games)
  } catch (err) {
    showNotice(`<p>${esc(T('failed', { e: (err as Error).message }))}</p>`, [{ label: T('ok'), primary: true, run: closeNotice }])
  } finally {
    checking = false
  }
}

function showResult(r: CheckResult, games: PackedGame[]): void {
  const lv = levels(games, r)
  const count = (l: string) => games.filter((g) => lv[g.id] === l).length
  const notGreen = games.filter((g) => lv[g.id] !== 'green').sort((a, b) => (lv[b.id] === 'red' ? 1 : 0) - (lv[a.id] === 'red' ? 1 : 0) || a.title.localeCompare(b.title))
  const d = r.device
  const x = (n: number) => (n / 60).toFixed(1)
  const html = `<h2>${esc(T('doneTitle', { device: d.name }))}</h2>
    <div class="hw-sub">${esc(T('doneSub', { chip: chipName(d), gpu: d.gpu || d.gpuVendor, ram: Math.round(d.ramGb) }))}</div>
    <div class="hw-big">${esc(T('summary', { green: count('green'), total: games.length }))}</div>
    ${notGreen.length ? `<div>${esc(T('summaryMore', { yellow: count('yellow'), red: count('red') }))}</div>` : ''}
    <div class="hw-dim" style="margin-top:8px">${esc(T('speeds', { m: x(r.fps.medium), h: x(r.fps.heavy) }))}</div>
    ${notGreen.length ? `<div class="hw-big" style="font-size:19px;margin-top:20px">${esc(T('listTitle'))}</div><ul class="hw-list">${notGreen.map((g) => `<li><span class="hw-dot ${lv[g.id]}"></span>${esc(g.title)} <span class="hw-dim">· ${esc(T(lv[g.id] as 'yellow' | 'red'))}</span></li>`).join('')}</ul>` : ''}
    <p class="hw-dim" style="margin-top:20px;font-size:16px">${esc(T('footer'))}</p>`
  showNotice(html, [{ label: T('ok'), primary: true, run: closeNotice }])
}

/** First launch (and every launch until the check has run once): offer it, starting by itself after 5 s. */
function offerCheck(): void {
  let n = 5
  let timer = 0
  const draw = () =>
    showNotice(`<h2>${esc(T('introTitle'))}</h2><p>${esc(T('introBody'))}</p><p class="hw-dim">${esc(T('autoStart', { n }))}</p>`, [
      { label: T('start'), primary: true, run: () => { clearInterval(timer); void runCheck() } },
      { label: T('later'), run: () => { clearInterval(timer); closeNotice() } }
    ])
  draw()
  timer = window.setInterval(() => {
    n--
    if (n <= 0) {
      clearInterval(timer)
      void runCheck()
    } else {
      const p = document.querySelector('.hw-card p.hw-dim')
      if (p) p.textContent = T('autoStart', { n })
    }
  }, 1000)
}

// The free edition has no device check: its four homebrew SNES games are light enough for any device it installs on
// (and it has no N64 game to measure with).
if (Capacitor.isNativePlatform() && !FREE) {
  window.addEventListener('load', () => {
    if (!checkResult()) setTimeout(offerCheck, 1500)
  })
}

let lastCount: { green: number; total: number } | null = null
async function runHere() {
  if (FREE) return null
  const r = checkResult()
  if (!r) return null
  const games = (await library()).games as unknown as CheckGame[]
  const lv = levels(games, r)
  lastCount = { green: Object.values(lv).filter((l) => l === 'green').length, total: games.length }
  return { pcClass: deviceClass(r), levels: lv, rated: load<Record<string, 'smooth' | 'choppy'>>('rated', {}) }
}

const notYet = (what: string) => Promise.reject(new Error(`${what} is not available on Android yet`))

const api = {
  info: async () => {
    const lib = await library()
    return { version: VERSION, tier: FREE ? { id: 'retro', name: 'LaunchME Retro' } : { id: 'android', name: 'LaunchME (Android)' }, consoles: KNOWN_CONSOLES.filter((c) => lib.consoles.some((x) => x.id === c)), topRated: lib.topRated }
  },
  snapshot: async () => {
    const lib = await library()
    const st = await nativeStates()
    return {
      library: { consoles: lib.consoles, games: lib.games, generatedAt: lib.generatedAt },
      history: load('history', {}),
      overrides: load('overrides', {}),
      quality: { ...DEFAULT_QUALITY, ...load('quality', {}) },
      fullscreen: true,
      art: lib.art ?? [],
      states: st.ids,
      frames: [],
      runHere: await runHere(),
      classicScreen: [],
      collections: load('collections', []),
      profiles: { active: 'p1', list: [{ id: 'p1', name: 'Player 1', color: '#3987e5' }] }
    }
  },
  rescan: async () => (await api.snapshot()).library,
  quit: async () => void (await App.exitApp()),
  sessions: async () => load('sessions', []),
  rateHere: async (id: string, rating: 'smooth' | 'choppy' | null) => {
    const rated = load<Record<string, string>>('rated', {})
    if (rating) rated[id] = rating
    else delete rated[id]
    save('rated', rated)
    return true as const
  },
  saveVideo: () => notYet('Saving videos'),
  setCollections: async (list: unknown) => (save('collections', list), list),
  switchProfile: () => notYet('Player profiles'),
  addProfile: () => notYet('Player profiles'),
  renameProfile: () => notYet('Player profiles'),
  rumble: async () => {},
  pads: async () => (Capacitor.isNativePlatform() ? (await native.pads()).pads : []),
  identifyPad: async (slot: number) => (Capacitor.isNativePlatform() ? (await native.identifyPad({ slot })).ok : false),
  onPadsChanged: on('pads:changed'),
  launch: async (id: string, opts?: { resume?: boolean }) => {
    const g = (await library()).games.find((x) => x.id === id) as { id: string; console: string; path: string; title: string } | undefined
    if (!g) throw new Error('This game is not in the app')
    const quality = { ...DEFAULT_QUALITY, ...load<Json>('quality', {}) }
    playing = { id, console: g.console }
    // lang: the game screens (pause menu) use the launcher's language (UiLang.kt).
    const r = await native.launch({ id, console: g.console, path: g.path, title: g.title, resume: !!opts?.resume, snesFilter: String(quality.snesFilter), lang: lang() })
    emit('game:started', { gameId: id, backend: r.backend })
    return r
  },
  prepareCurtain: async () => {},
  setOverride: async (id: string, o: Json | null) => {
    const all = load<Record<string, Json>>('overrides', {})
    if (o === null) delete all[id]
    else {
      const next = { ...(all[id] ?? {}), ...o }
      for (const k of Object.keys(next)) if (next[k] === null || next[k] === false) delete next[k]
      if (Object.keys(next).length) all[id] = next
      else delete all[id]
    }
    save('overrides', all)
  },
  setQuality: async (q: Json) => {
    const next = { ...DEFAULT_QUALITY, ...load('quality', {}), ...q }
    save('quality', next)
    if ('buttonLayout' in q && Capacitor.isNativePlatform()) padLayout()
    return next
  },
  setFullscreen: async () => true,
  onPadNav: on('pad:nav'),
  onGameStarted: on('game:started'),
  onGameExited: on('game:exited'),
  onBattery: on('power:battery'),
  onIngestProgress: on('ingest:progress'),
  onLibraryUpdated: on('library:updated'),
  copyText: async (text: string) => void (await navigator.clipboard?.writeText(text).catch(() => {})),
  pathForFile: () => '',
  backupTargets: async () => [],
  backupList: async () => [],
  backupRun: () => notYet('Backups'),
  backupRestore: () => notYet('Backups'),
  onBackupProgress: on('backup:progress'),
  // The free edition has no device check, so the "Will it run here?" badge switch does nothing there.
  hiddenSettings: () => (FREE ? [...HIDDEN_SETTINGS, 'runBadges'] : HIDDEN_SETTINGS),
  extraSettings: () => {
    // Free edition: no device check; a Licenses row (notices and license texts packed by npm run pack:free).
    if (FREE) return [{ label: lang() === 'es' ? 'Licencias' : 'Licenses', value: lang() === 'es' ? 'GPL-3.0 y otras' : 'GPL-3.0 and others', run: () => void openLicenses(lang()) }]
    // lastCount is set by the latest snapshot, which the launcher takes before Settings can open.
    const value = !checkResult() ? T('settingsNever') : lastCount ? T('settingsValue', lastCount) : checkResult()!.device.name
    return [{ label: T('settingsLabel'), value, run: () => void runCheck() }]
  }
}

;(window as unknown as { launchme: typeof api }).launchme = api
