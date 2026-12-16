// LaunchME launcher UI. Everything is reachable with a controller (input arrives from the
// main-process XInput reader as 'pad:nav' events), the keyboard, or the mouse.
import { attractRunning, AttractSlide, startAttract, stopAttract } from './attract'
import { media } from './media'
import { scorer } from './search'
import { Period, periods, renderStats, SessionLine, StatsInput, summarize } from './stats'
import { recordYearVideo, VIDEO_SECONDS, type VideoGame } from './yearVideo'
import { holdMusic, initSounds, MusicLevel, releaseMusic, setMusic, setSoundsEnabled, sfx } from './sounds'
import { applyStaticText, LANGS, langOf, locale, nextLang, setLang, t, td, tl, tn } from '../i18n'

interface Game {
  id: string
  console: string
  title: string
  region: string | null
  year: string | null
  genre: string | null
  path: string
  widescreen: { tier: string; badge: string }
}
interface Library {
  consoles: { id: string; name: string; shortName: string }[]
  games: Game[]
  generatedAt: string
}
type Quality = { snesFilter: string; n64Resolution: string; wiiResolution: string; bezel: boolean; n64Deadzone: string; n64Stick: string; snesRunAhead: boolean; uiSounds: boolean; homeShelves: boolean; performance: string; switchGraphics?: string; showFps: boolean; attract: string; autoRescan: boolean; rumble: boolean; music: MusicLevel; buttonLayout?: 'xbox' | 'nintendo'; runBadges?: boolean; language?: 'en' | 'es' }
interface Snapshot {
  library: Library | null
  history: Record<string, { lastPlayed: number; playSeconds: number; plays: number }>
  overrides: Record<string, { tier?: string; favorite?: boolean; n64Stick?: string; n64Z?: string; screen?: string; look?: string }>
  quality: Quality
  fullscreen: boolean
  art: string[]
  states: string[]
  /** Games with a "where was I" picture for the active player (V2). */
  frames?: string[]
  /** Will it run here? (V5): this PC's class, a level per game, and the player's ratings on this PC. */
  runHere?: { pcClass: string; levels: Record<string, RunLevel>; rated: Record<string, 'smooth' | 'choppy'> } | null
  /** Games whose PC port can also play at the original 4:3. */
  classicScreen?: string[]
  /** Owner-named game lists. */
  collections?: Collection[]
  /** Player profiles; everything above except quality and game settings belongs to the active one. */
  profiles?: Profiles
}
interface Profile { id: string; name: string; color: string }
interface Profiles { active: string; list: Profile[] }
type AppInfo = { version: string; tier: { id: string; name: string }; consoles: string[]; perf?: { class: string; auto: string; lowVram?: boolean }; topRated?: Record<string, string[]>; test?: boolean }
interface Api {
  info(): Promise<AppInfo>
  snapshot(): Promise<Snapshot>
  rescan(full?: boolean): Promise<Library>
  quit(): Promise<void>
  sessions(): Promise<SessionLine[]>
  rateHere(id: string, rating: 'smooth' | 'choppy' | null): Promise<true | Err>
  saveVideo(name: string, data: ArrayBuffer): Promise<{ path: string; bytes: number } & Err>
  setCollections(list: Collection[]): Promise<Collection[]>
  switchProfile(id: string): Promise<Profiles & Err>
  addProfile(name: string): Promise<Profiles & { added: string } & Err>
  renameProfile(id: string, name: string): Promise<Profiles & Err>
  rumble(kind: string): Promise<void>
  pads(): Promise<Pad[]>
  identifyPad(slot: number): Promise<boolean>
  onPadsChanged(cb: () => void): void
  launch(id: string, opts?: { resume?: boolean }): Promise<{ backend: string }>
  prepareCurtain(id: string, resume: boolean): Promise<void>
  setOverride(id: string, o: unknown): Promise<void>
  setQuality(q: Partial<Quality>): Promise<Quality>
  setFullscreen(on?: boolean): Promise<boolean>
  onPadNav(cb: (key: string) => void): void
  onGameStarted(cb: (s: { gameId: string; backend: string }) => void): void
  onGameExited(cb: (s: { gameId: string; code: number | null; startedAt: number }) => void): void
  onBattery(cb: (onBattery: boolean) => void): void
  onIngestProgress(cb: (p: { phase: string; done: number; total: number; file?: string }) => void): void
  onLibraryUpdated(cb: (change?: { added: number; removed: number }) => void): void
  copyText(text: string): Promise<void>
  pathForFile(f: File): string
  backupTargets(): Promise<BackupTarget[] | Err>
  backupList(root: string): Promise<BackupInfo[] | Err>
  backupRun(root: string): Promise<BackupInfo & Err>
  backupRestore(root: string, id: string): Promise<{ restored: number; safety: BackupInfo } & Err>
  onBackupProgress(cb: (p: { phase: 'backup' | 'restore'; files: number }) => void): void
  /** Extra Settings rows a build adds (the Android app's "Check this device"); shown before About. */
  extraSettings?(): { label: string; value?: string; run: () => void }[]
  /** Settings rows a build leaves out (ids: quality keys, or display, player, renamePlayer, backup, rescan, exit). */
  hiddenSettings?(): string[]
}
type Err = { error?: string }
type RunLevel = 'green' | 'yellow' | 'red'
interface BackupTarget { root: string; label: string; freeBytes: number; versions: number; last: string | null }
interface BackupInfo { id: string; created: string; kind: 'backup' | 'before-restore'; files: number; bytes: number }
/** A connected controller: XInput slot (0 = Player 1), battery, and whether it is the one driving the launcher. */
interface Pad { slot: number; battery: 'wired' | 0 | 1 | 2 | 3 | null; current: boolean }
const api = (window as unknown as { launchme: Api }).launchme

const CONSOLE_NAME: Record<string, string> = { snes: 'Super Nintendo', n64: 'Nintendo 64', wii: 'Wii', switch: 'Nintendo Switch', switch2: 'Nintendo Switch 2', switchrecomp: 'Nintendo Switch' }
const CONSOLE_SHORT: Record<string, string> = { snes: 'SNES', n64: 'N64', wii: 'Wii', switch: 'Switch', switch2: 'Switch 2', switchrecomp: 'Switch' }
const ACCENT: Record<string, string> = { snes: '#7c5cff', n64: '#1fb36b', wii: '#2f9bff', switch: '#ff3b3b', switch2: '#ff6a1f', switchrecomp: '#ff3b3b' }
const TIER_OPTIONS: Record<string, [string, string][]> = {
  snes: [['', 'opt.auto'], ['all', 'tier.all'], ['mode7', 'tier.mode7'], ['classic', 'tier.classic']],
  n64: [['', 'opt.auto'], ['wide', '16:9'], ['classic', 'tier.classic']]
}
// Choice labels are i18n keys or plain text ("1080p"); choiceLabel shows them in the active language.
const ON_OFF = [['true', 'opt.on'], ['false', 'opt.off']] as const
const OFF_ON = [['false', 'opt.off'], ['true', 'opt.on']] as const
const QUALITY_OPTIONS = {
  snesFilter: [['sharp', 'opt.sharp'], ['smooth', 'opt.smooth'], ['crt', 'opt.crt'], ['none', 'opt.off']],
  n64Resolution: [['auto', 'opt.auto'], ['1080p', '1080p'], ['1440p', '1440p'], ['4k', '4K']],
  wiiResolution: [['auto', 'opt.auto'], ['1080p', '1080p'], ['1440p', '1440p'], ['4k', '4K']],
  bezel: ON_OFF,
  n64Deadzone: [['small', 'opt.small'], ['normal', 'opt.normal'], ['large', 'opt.large']],
  n64Stick: [['gentle', 'opt.gentle'], ['normal', 'opt.normal'], ['quick', 'opt.quick'], ['fast', 'opt.fast']],
  snesRunAhead: [['false', 'opt.off'], ['true', 'opt.runAheadOn']],
  uiSounds: ON_OFF,
  homeShelves: ON_OFF,
  performance: [['auto', 'opt.auto'], ['quality', 'opt.quality'], ['balanced', 'opt.balanced'], ['speed', 'opt.speed']],
  switchGraphics: [['auto', 'opt.auto'], ['quality', 'opt.quality'], ['balanced', 'opt.balanced'], ['speed', 'opt.speed'], ['low', 'opt.lowest']],
  showFps: OFF_ON,
  attract: [['off', 'opt.off'], ['3', 'opt.after3'], ['5', 'opt.after5'], ['10', 'opt.after10']],
  autoRescan: ON_OFF,
  rumble: ON_OFF,
  runBadges: ON_OFF,
  music: [['off', 'opt.off'], ['quiet', 'opt.quiet'], ['normal', 'opt.normal']],
  buttonLayout: [['xbox', 'opt.xbox'], ['nintendo', 'opt.nintendo']]
} as const

/** UI language (L1): the active string table and the page's lang attribute follow settings. */
function applyLanguage(): void {
  const lang = langOf(snap.quality.language)
  setLang(lang)
  // Static text in index.html (data-i18n, data-i18n-ph, data-i18n-aria) and <html lang>.
  applyStaticText()
  // One console: LB / RB only switch between All and Favorites.
  $('tabhint').textContent = t(consoles.length < 2 ? 'hint.allFav' : 'hint.consoles')
}

/** Nintendo layout: button hints drop the Xbox colours (Nintendo-style pads print plain letters). */
function applyButtonLayout(): void {
  document.body.classList.toggle('nintendo', snap.quality.buttonLayout === 'nintendo')
}
const BOOL_SETTINGS = new Set(['bezel', 'snesRunAhead', 'uiSounds', 'homeShelves', 'showFps', 'autoRescan', 'rumble', 'runBadges'])
const SORTS: [string, string][] = [['az', 'A–Z'], ['played', 'sort.played'], ['recent', 'sort.recent'], ['newest', 'sort.newest'], ['oldest', 'sort.oldest']]
const ERAS: [string, string][] = [['', 'era.any'], ['-1992', 'era.upTo1992'], ['1993-1995', '1993–1995'], ['1996-1998', '1996–1998'], ['1999-', 'era.from1999'], ['?', 'era.unknown']]
const PORT_FILTER: [string, string][] = [['', 'list.allGames'], ['only', 'port.only'], ['none', 'port.none']]
const STICK_OPTIONS: [string, string][] = [['', 'opt.default'], ['gentle', 'opt.gentle'], ['normal', 'opt.normal'], ['quick', 'opt.quick'], ['fast', 'opt.fast']]
const Z_OPTIONS: [string, string][] = [['', 'z.lt'], ['rt', 'z.rt']]

const $ = (id: string) => document.getElementById(id)!
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const sortKey = (t: string) => t.replace(/^(the|a)\s+/i, '').toLowerCase()
const byTitle = (a: Game, b: Game) => sortKey(a.title).localeCompare(sortKey(b.title))
const gamesLabel = (n: number) => tn('n.games', n)
/** Label of a [value, label] choice list entry, in the active language (labels are keys or plain text). */
const choiceLabel = (choices: readonly (readonly [string, string])[], v: string) => tl(choices.find((c) => c[0] === v)?.[1] ?? v)
/** The choice after (dir 1) or before (dir -1) `cur`, wrapping around; an unknown `cur` gives the first one. */
function nextChoice(choices: readonly (readonly [string, string])[], cur: string, dir: number): string {
  const i = choices.findIndex((c) => c[0] === cur)
  return choices[i < 0 ? 0 : (i + dir + choices.length) % choices.length][0]
}
const LETTERS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']
const letterOf = (t: string) => {
  const c = sortKey(t)[0]?.toUpperCase() ?? '#'
  return c >= 'A' && c <= 'Z' ? c : '#'
}

// ---------- state ----------
/** App version, tier and hardware preset: fixed while LaunchME runs, fetched once at start. */
let info: AppInfo
let snap: Snapshot
let consoles: string[] = []
let tab = 'all'
let query = ''
let list: Game[] = []
/** Home shelves on the All tab: Continue, PC ports, Favorites, and daily genre picks. */
interface Shelf { id: string; title: string; kind: 'continue' | 'cards'; games: Game[]; note?: string }
let shelves: Shelf[] = []
let shelfIdx = 0
/** Each shelf remembers its horizontal position while moving between shelves. */
const shelfSel = new Map<string, number>()
let zone: 'grid' | 'shelf' = 'grid'
let sel = 0
interface Filters { genre: string; era: string; ports: string; sort: string; collection: string }
const NO_FILTERS: Filters = { genre: '', era: '', ports: '', sort: 'az', collection: '' }
let filters: Filters = NO_FILTERS
const filtersActive = () => !!(filters.genre || filters.era || filters.ports || filters.collection || filters.sort !== 'az')
/** Letter jumps, the letter rail and the A–Z picker only make sense in A–Z order. */
const byLetter = () => filters.sort === 'az' && !query.trim()
let drawer: null | 'detail' | 'settings' | 'filters' | 'exit' = null
let drawerSel = 0
let drawerGame: Game | null = null
// Sets of covers and save-state images, rebuilt only when a new snapshot arrives.
let memo: { snap: Snapshot | null; art: Set<string>; states: Set<string>; frames: Set<string> } = { snap: null, art: new Set(), states: new Set(), frames: new Set() }
const memoize = () => {
  if (memo.snap !== snap) memo = { snap, art: new Set(snap.art), states: new Set(snap.states), frames: new Set(snap.frames ?? []) }
  return memo
}
const art = () => memoize().art
const states = () => memoize().states
const frames = () => memoize().frames

/**
 * Where was I (V2): the last picture of a game for the active player. The save-state screenshot comes first (it is
 * exactly where Resume starts); otherwise the picture captured while playing. Null when there is neither.
 */
function lastPicture(g: Game): string | null {
  const id = encodeURIComponent(g.id)
  const p = snap.profiles?.active ?? ''
  if (states().has(g.id)) return `${media('state', id)}?p=${p}`
  if (frames().has(g.id)) return `${media('frame', id)}?p=${p}&t=${snap.history[g.id]?.lastPlayed ?? 0}`
  return null
}

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", "3 weeks ago", "2 months ago", "1 year ago". */
function agoText(at: number, now = Date.now()): string {
  const min = Math.floor((now - at) / 60000)
  if (min < 1) return t('ago.now')
  if (min < 60) return t('ago.min', { n: min })
  const h = Math.floor(min / 60)
  if (h < 24) return t('ago.h', { n: h })
  const d = Math.floor(h / 24)
  if (d === 1) return t('ago.yesterday')
  if (d < 14) return t('ago.days', { n: d })
  if (d < 60) return t('ago.weeks', { n: Math.floor(d / 7) })
  if (d < 365) return t('ago.months', { n: Math.floor(d / 30) })
  return tn('ago.years', Math.floor(d / 365))
}

/** "<1 min", "45 min", "2 h 10 min", "12 h" (minutes dropped from 10 hours on). */
function playedText(seconds: number): string {
  const min = Math.round(seconds / 60)
  if (min < 1) return '<1 min'
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return h >= 10 || m === 0 ? `${h} h` : `${h} h ${m} min`
}

/** Cross-fade the page when the view changes (tabs, filters); skipped when motion is reduced. */
function transition(fn: () => void): void {
  const d = document as Document & { startViewTransition?: (cb: () => void) => unknown }
  if (d.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) d.startViewTransition(fn)
  else fn()
}
const fav = (g: Game) => !!snap.overrides[g.id]?.favorite
/** Name of the current tab's list; `all` names the All tab. */
const tabName = (all = t('list.allGames')) => (tab === 'all' ? all : tab === 'fav' ? t('list.favorites') : CONSOLE_NAME[tab])

function status(msg: string): void {
  $('status').textContent = msg
}

// ---------- Big Picture: display scaling, controller mode, art backdrop ----------
/** The layout is designed for a 900 px tall window; it scales with the window so it reads the
 *  same from the couch on a 1080p TV, a 4K TV or a small laptop. */
function applyScale(): void {
  const f = Math.min(2.2, Math.max(0.85, window.innerHeight / 900))
  document.body.style.zoom = String(Math.round(f * 100) / 100)
}
window.addEventListener('resize', applyScale)

/** Controller in use: hide the cursor and ignore mouse hover until the mouse moves again. */
function padMode(on: boolean): void {
  document.body.classList.toggle('pad', on)
}
let lastMouse = { x: -1, y: -1 }
document.addEventListener('mousemove', (e) => {
  // Ignore the synthetic mousemove Chromium fires when content scrolls under a still cursor.
  if (Math.abs(e.screenX - lastMouse.x) + Math.abs(e.screenY - lastMouse.y) < 3) return
  lastMouse = { x: e.screenX, y: e.screenY }
  padMode(false)
  fromPad = false
  userInput()
})

/** The selected game's cover, blurred, fills the screen behind the library (two layers cross-fade). */
let backdropId: string | null = null
let backdropTimer: number | null = null
function setBackdrop(g: Game | null): void {
  if (backdropTimer !== null) clearTimeout(backdropTimer)
  // Wait until the selection settles, so holding a direction does not decode every cover.
  backdropTimer = window.setTimeout(() => {
    const id = g && art().has(g.id) ? g.id : null
    if (id === backdropId) return
    backdropId = id
    const layers = [...document.querySelectorAll<HTMLElement>('#backdrop .bd')]
    const next = layers.find((l) => !l.classList.contains('on')) ?? layers[0]
    const cur = layers.find((l) => l !== next)
    if (id) {
      next.style.backgroundImage = `url('${media('art', encodeURIComponent(id))}')`
      next.classList.add('on')
    }
    cur?.classList.remove('on')
  }, 140)
}

// ---------- rendering ----------
/** The console tab a game belongs to: Switch recomps share the Switch tab when the app has one. */
const tabOf = (c: string) => (c === 'switchrecomp' && consoles.includes('switch') ? 'switch' : c)

function tabs(): string[] {
  const list = [...new Set(consoles.map(tabOf))]
  // A one-console app (LaunchME (Switch)) has no console tab: it would show the same games as All.
  return ['all', ...(list.length > 1 ? list : []), 'fav']
}

function renderTabs(): void {
  $('tabs').innerHTML = tabs()
    .map((x) => `<button class="tab ${x === tab ? 'on' : ''}" data-tab="${x}" role="tab">${x === 'all' ? esc(t('tab.all')) : x === 'fav' ? esc(t('tab.favorites')) : CONSOLE_SHORT[x]}</button>`)
    .join('')
}

function coverHtml(g: Game): string {
  if (art().has(g.id)) {
    const id = encodeURIComponent(g.id)
    // Small thumbnail + tiny pre-softened background (no per-card blur filter); see index.ts.
    return `<div class="bg" style="background-image:url('${media('blur', id)}')"></div><img src="${media('thumb', id)}" alt="" decoding="async" />`
  }
  return `<div class="gen" style="--accent:${ACCENT[g.console]}"><div class="gc">${CONSOLE_NAME[g.console]}</div><div class="gt">${esc(g.title)}</div></div>`
}

// ---------- will it run here? (V5) ----------
const RUN_TEXT = { green: 'run.green', yellow: 'run.yellow', red: 'run.red' } as const satisfies Record<RunLevel, string>
const rateText = (r: 'smooth' | 'choppy') => t(r === 'smooth' ? 'run.smooth' : 'run.choppy')
const runOn = () => snap.quality.runBadges !== false && !!snap.runHere
const runLevel = (g: Game): RunLevel | null => (runOn() ? snap.runHere!.levels[g.id] ?? null : null)
const ratedHere = (g: Game) => snap.runHere?.rated[g.id]

/** The small coloured dot on a tile (bottom right of the cover). */
function runDot(g: Game): string {
  const lvl = runLevel(g)
  if (!lvl) return ''
  const r = ratedHere(g)
  const what = r ? t('run.dotRated', { r: rateText(r) }) : t('run.dotGuess', { r: t(RUN_TEXT[lvl]) })
  return `<span class="run ${lvl}" title="${esc(what)}"></span>`
}

/** Details drawer value: the rating, or the guess. */
function runText(g: Game): string {
  const r = ratedHere(g)
  if (r) return t('run.rated', { r: rateText(r) })
  return t('run.guess', { r: t(RUN_TEXT[snap.runHere!.levels[g.id] ?? 'green']) })
}

async function rate(g: Game, rating: 'smooth' | 'choppy' | null): Promise<void> {
  await api.rateHere(g.id, rating)
  snap = await api.snapshot()
  render(true)
}

/** After a session of 2 min or more on a game this PC has no rating for: how did it run? Optional (B: not now). */
let runPromptMinMs = 120000
function openRunPrompt(g: Game): void {
  drawer = 'detail'
  drawerGame = g
  drawerSel = 0
  const done = (msg: string) => () => {
    closeDrawer()
    status(msg)
  }
  const body: Item[] = [
    { label: t('run.smooth'), primary: true, run: () => void rate(g, 'smooth').then(done(t('run.saved', { title: g.title, r: rateText('smooth') }))) },
    { label: t('run.choppy'), run: () => void rate(g, 'choppy').then(done(t('run.saved', { title: g.title, r: rateText('choppy') }))) },
    { label: t('run.notNow'), run: closeDrawer }
  ]
  renderDrawer($('detail'), `<h3>${esc(t('run.title'))}</h3><div class="sub">${esc(t('run.sub', { title: g.title }))}</div>`, body, t('run.noteHtml'))
}

function cardHtml(g: Game, i: number): string {
  const sub = [CONSOLE_SHORT[g.console], g.year].filter(Boolean).join(' · ')
  const tier = snap.overrides[g.id]?.tier
  const badge = tier ? tl(TIER_OPTIONS[g.console]?.find((o) => o[0] === tier)?.[1] ?? g.widescreen.badge) : td(g.widescreen.badge)
  const exp = g.widescreen.tier === 'recomp' ? ' exp' : ''
  return `<div class="card" data-i="${i}" data-letter="${letterOf(g.title)}" role="button" aria-label="${esc(g.title)}">
    <div class="cover">${coverHtml(g)}<span class="badge${exp}">${esc(badge)}</span>${fav(g) ? '<span class="fav">★</span>' : ''}${runDot(g)}</div>
    <div class="t">${esc(g.title)}</div><div class="s">${esc(sub)}</div></div>`
}

function inEra(g: Game): boolean {
  if (!filters.era) return true
  const y = Number(g.year)
  if (filters.era === '?') return !y
  if (!y) return false
  const [a, b] = filters.era.split('-')
  return (!a || y >= Number(a)) && (!b || y <= Number(b))
}

function filtered(): Game[] {
  const games = (snap.library?.games ?? []).filter((g) => consoles.includes(g.console))
  const score = scorer(query)
  // A collection filter whose collection is gone (its last game removed) filters nothing.
  const col = filters.collection ? collections().find((c) => c.id === filters.collection) : undefined
  const inCollection = col ? new Set(col.games) : null
  // While searching, the best matches come first; the chosen sort orders equal matches.
  const scores = new Map<Game, number>()
  const h = snap.history
  const az = byTitle
  const year = (g: Game) => Number(g.year) || 0
  const sorts: Record<string, (a: Game, b: Game) => number> = {
    az,
    played: (a, b) => (h[b.id]?.playSeconds ?? 0) - (h[a.id]?.playSeconds ?? 0) || az(a, b),
    recent: (a, b) => (h[b.id]?.lastPlayed ?? 0) - (h[a.id]?.lastPlayed ?? 0) || az(a, b),
    newest: (a, b) => year(b) - year(a) || az(a, b),
    oldest: (a, b) => (year(a) || 9999) - (year(b) || 9999) || az(a, b)
  }
  return games
    .filter((g) => (tab === 'all' ? true : tab === 'fav' ? fav(g) : tabOf(g.console) === tab))
    .filter((g) => !inCollection || inCollection.has(g.id))
    .filter((g) => !filters.genre || g.genre === filters.genre)
    .filter(inEra)
    .filter((g) => !filters.ports || (filters.ports === 'only') === (g.widescreen.tier === 'port'))
    .filter((g) => {
      if (!score) return true
      const s = score(g.title)
      if (s) scores.set(g, s)
      return s > 0
    })
    .sort((a, b) => (scores.get(b) ?? 0) - (scores.get(a) ?? 0) || (sorts[filters.sort] ?? az)(a, b))
}

/** Genres in the library (consoles of this app), most common first. */
function genres(): string[] {
  const n = new Map<string, number>()
  for (const g of snap.library?.games ?? []) if (g.genre && consoles.includes(g.console)) n.set(g.genre, (n.get(g.genre) ?? 0) + 1)
  return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g)
}

/** Same order all day, a new one tomorrow (mulberry32). */
function dailyShuffle<T>(arr: T[], salt: number): T[] {
  let s = (Math.floor(Date.now() / 86400000) * 2654435761 + salt) >>> 0
  const rnd = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function contHtml(g: Game, i: number): string {
  const st = states()
  const img = lastPicture(g) ?? (art().has(g.id) ? `${media('thumb', encodeURIComponent(g.id))}` : '')
  const h = snap.history[g.id]
  return `<div class="cont" data-i="${i}" role="button" aria-label="${esc(t('cont.aria', { title: g.title }))}">
    ${img ? `<img src="${img}" alt="" />` : `<div class="cover"><div class="gen" style="--accent:${ACCENT[g.console]}"></div></div>`}
    <div class="shade"></div>${st.has(g.id) ? `<span class="resume">${esc(t('cont.resume'))}</span>` : ''}
    <div class="meta"><div class="t">${esc(g.title)}</div><div class="s">${CONSOLE_SHORT[g.console]} · ${h ? agoText(h.lastPlayed) : ''} · ${esc(t('cont.played', { t: playedText(h?.playSeconds ?? 0) }))}</div></div></div>`
}

function renderShelves(): void {
  const all = (snap.library?.games ?? []).filter((g) => consoles.includes(g.console))
  const byId = new Map(all.map((g) => [g.id, g]))
  shelves = []
  if (tab === 'all' && !query && !filtersActive()) {
    const recent = Object.entries(snap.history)
      .sort((a, b) => b[1].lastPlayed - a[1].lastPlayed)
      .map(([id]) => byId.get(id))
      .filter((g): g is Game => !!g)
      .slice(0, 10)
    if (recent.length) shelves.push({ id: 'continue', title: t('shelf.continue'), kind: 'continue', games: recent })
    if (snap.quality.homeShelves !== false) {
      const ports = all.filter((g) => g.widescreen.tier === 'port').sort(byTitle)
      if (ports.length) shelves.push({ id: 'ports', title: t('shelf.ports'), kind: 'cards', games: ports, note: t('shelf.portsNote', { n: ports.length }) })
      // Top rated per console (resources/data/top-rated.json), best first; titles missing from this library are skipped.
      for (const c of ['snes', 'n64']) {
        const list = consoles.includes(c) ? info.topRated?.[c] ?? [] : []
        const byName = new Map<string, Game>()
        for (const g of all) if (g.console === c && !byName.has(g.title)) byName.set(g.title, g)
        const top = list.map((t) => byName.get(t)).filter((g): g is Game => !!g)
        if (top.length) shelves.push({ id: `top:${c}`, title: t('shelf.top', { c: CONSOLE_SHORT[c] }), kind: 'cards', games: top, note: t('shelf.topNote', { n: top.length }) })
      }
      const favs = all.filter(fav).sort(byTitle)
      if (favs.length) shelves.push({ id: 'fav', title: t('shelf.favorites'), kind: 'cards', games: favs, note: `${favs.length}` })
      // Each collection with a game of this app is a shelf.
      for (const c of collections()) {
        const games = c.games.map((id) => byId.get(id)).filter((g): g is Game => !!g).sort(byTitle)
        if (games.length) shelves.push({ id: `col:${c.id}`, title: c.name, kind: 'cards', games, note: `${games.length}` })
      }
      genres()
        .slice(0, 3)
        .forEach((genre, k) => {
          const picks = dailyShuffle(all.filter((g) => g.genre === genre), k * 7919).slice(0, 16)
          shelves.push({ id: `genre:${genre}`, title: t('shelf.genre', { g: td(genre) }), kind: 'cards', games: picks, note: t('shelf.genreNote') })
        })
    }
  }
  $('shelves').innerHTML = shelves
    .map(
      (s, k) => `<section class="shelf" data-s="${k}"><h2>${esc(s.title)}${s.note ? `<span class="count">${esc(s.note)}</span>` : ''}</h2>
      <div class="shelf-row">${s.games.map((g, i) => (s.kind === 'continue' ? contHtml(g, i) : cardHtml(g, i).replace('class="card"', 'class="card mini"'))).join('')}</div></section>`
    )
    .join('')
}

// ---------- virtualized grid ----------
// Only the rows on screen (plus a small margin) exist in the DOM; the grid's padding and height
// stand in for the rest, so 1,000 games scroll like 40. Column count is set from the card width.
const GAP_X = 18
const GAP_Y = 22
let cols = 1
let rowH = 0
let winFirst = -1
let winLast = -1

function layoutGrid(): void {
  const g = $('grid')
  const cardW = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--card-w')) || 196
  cols = Math.max(1, Math.floor((g.clientWidth - 8 + GAP_X) / (cardW + GAP_X)))
  g.style.setProperty('--cols', String(cols))
}

/** Draw the rows in view; `include` keeps a target row drawn during a smooth scroll toward it. */
function renderWindow(force = false, include = -1): void {
  const g = $('grid')
  const sc = $('scroller')
  if (!list.length) {
    g.innerHTML = ''
    g.style.paddingTop = ''
    g.style.height = ''
    winFirst = winLast = -1
    return
  }
  if (!rowH) {
    g.style.paddingTop = '4px'
    g.innerHTML = list.slice(0, cols).map(cardHtml).join('')
    const c = g.querySelector<HTMLElement>('.card')
    rowH = c ? c.offsetHeight + GAP_Y : 300
    winFirst = winLast = -1
  }
  const rows = Math.ceil(list.length / cols)
  const top = sc.scrollTop - g.offsetTop
  let first = Math.max(0, Math.floor(top / rowH) - 2)
  // The grid may start below the visible area (home shelves above it): then no row is drawn.
  let last = Math.max(first - 1, Math.min(rows - 1, Math.ceil((top + sc.clientHeight) / rowH) + 2))
  if (include >= 0) {
    first = Math.min(first, Math.max(0, include - 1))
    last = Math.max(last, Math.min(rows - 1, include + 1))
  }
  if (!force && first === winFirst && last === winLast) return
  winFirst = first
  winLast = last
  g.style.paddingTop = `${4 + first * rowH}px`
  g.style.height = `${8 + rows * rowH - GAP_Y}px`
  g.innerHTML = last < first ? '' : list.slice(first * cols, (last + 1) * cols).map((x, k) => cardHtml(x, first * cols + k)).join('')
  markSel()
}

function markSel(): void {
  document.querySelectorAll('#grid .card.sel').forEach((e) => e.classList.remove('sel'))
  if (zone === 'grid') document.querySelector(`#grid .card[data-i="${sel}"]`)?.classList.add('sel')
}

let scrollQueued = false
$('scroller').addEventListener(
  'scroll',
  () => {
    if (scrollQueued) return
    scrollQueued = true
    requestAnimationFrame(() => {
      scrollQueued = false
      renderWindow()
    })
  },
  { passive: true }
)
window.addEventListener('resize', () => {
  layoutGrid()
  rowH = 0
  renderWindow(true)
  applySel(true, true)
})

function renderGrid(): void {
  list = filtered()
  layoutGrid()
  rowH = 0
  renderWindow(true)
  $('grid-title').textContent = tabName()
  const colName = filters.collection ? collections().find((c) => c.id === filters.collection)?.name : ''
  const chips = [colName, filters.genre && td(filters.genre), filters.era && choiceLabel(ERAS, filters.era), filters.ports && choiceLabel(PORT_FILTER, filters.ports), filters.sort !== 'az' && choiceLabel(SORTS, filters.sort)].filter(Boolean) as string[]
  $('chips').innerHTML = chips.map((c) => `<span class="chip">${esc(c)}</span>`).join('')
  $('open-filters').classList.toggle('on', filtersActive())
  $('letters').hidden = !byLetter()
  $('count').textContent = gamesLabel(list.length)
  const empty = $('empty')
  empty.hidden = list.length > 0
  empty.textContent = query ? t('empty.search', { q: query }) : filtersActive() ? t('empty.filters') : tab === 'fav' ? t('empty.fav') : t('empty.none')
  const have = new Set(list.map((g) => letterOf(g.title)))
  $('letters').innerHTML = LETTERS.map((l) => `<button data-letter="${l}" class="${have.has(l) ? 'has' : ''}" ${have.has(l) ? '' : 'disabled'}>${l}</button>`).join('')
}

function render(keepSel = false): void {
  const curShelf = zone === 'shelf' ? shelves[shelfIdx]?.id : null
  renderTabs()
  renderShelves()
  renderGrid()
  if (keepSel && curShelf) {
    const k = shelves.findIndex((s) => s.id === curShelf)
    if (k >= 0) shelfIdx = k
    else keepSel = false
  }
  if (!keepSel) {
    zone = shelves.length ? 'shelf' : 'grid'
    shelfIdx = 0
    sel = 0
  }
  applySel(true, true)
}

// ---------- selection & navigation ----------
/** Single steps scroll smoothly; held or fast input jumps instantly so the view keeps up. */
let lastMoveAt = 0

function scrollToRow(row: number, instant: boolean): void {
  const sc = $('scroller')
  const g = $('grid')
  const y = g.offsetTop + 4 + row * rowH
  const pad = 28
  let target = sc.scrollTop
  // The first row also shows the list heading above it.
  const head = row === 0 ? 70 : pad
  if (y - head < sc.scrollTop) target = Math.max(0, y - head)
  else if (y + rowH - GAP_Y + pad > sc.scrollTop + sc.clientHeight) target = y + rowH - GAP_Y + pad - sc.clientHeight
  if (Math.abs(target - sc.scrollTop) < 1) return
  if (instant) sc.scrollTop = target
  else sc.scrollTo({ top: target, behavior: 'smooth' })
}

function applySel(scroll = true, instant?: boolean): void {
  const now = Date.now()
  const fast = instant ?? now - lastMoveAt < 200
  lastMoveAt = now
  document.querySelectorAll('#shelves .sel').forEach((e) => e.classList.remove('sel'))
  if (zone === 'shelf') {
    const s = shelves[shelfIdx]
    if (!s) zone = 'grid'
    else {
      sel = Math.max(0, Math.min(sel, s.games.length - 1))
      shelfSel.set(s.id, sel)
      const sec = document.querySelector<HTMLElement>(`#shelves .shelf[data-s="${shelfIdx}"]`)
      const el = sec?.querySelectorAll<HTMLElement>('[data-i]')[sel]
      el?.classList.add('sel')
      if (scroll && sec && el) {
        const behavior: ScrollBehavior = fast ? 'instant' : 'smooth'
        // Horizontal: keep the tile inside its row.
        const row = el.parentElement!
        if (el.offsetLeft - 24 < row.scrollLeft) row.scrollTo({ left: el.offsetLeft - 24, behavior })
        else if (el.offsetLeft + el.offsetWidth + 24 > row.scrollLeft + row.clientWidth) row.scrollTo({ left: el.offsetLeft + el.offsetWidth + 24 - row.clientWidth, behavior })
        // Vertical: the whole shelf with its heading in view (the first one scrolls to the top).
        const sc = $('scroller')
        const top = shelfIdx === 0 ? 0 : sec.offsetTop - 8
        const bottom = sec.offsetTop + sec.offsetHeight
        if (top < sc.scrollTop) sc.scrollTo({ top, behavior })
        else if (bottom > sc.scrollTop + sc.clientHeight) sc.scrollTo({ top: bottom - sc.clientHeight + 8, behavior })
      }
      markSel()
    }
  }
  if (zone === 'grid') {
    if (!list.length) return
    sel = Math.max(0, Math.min(sel, list.length - 1))
    const row = Math.floor(sel / cols)
    if (scroll) scrollToRow(row, fast)
    renderWindow(false, row)
    markSel()
  }
  const g = selected()
  setBackdrop(g)
  document.querySelectorAll('.letters button').forEach((b) => b.classList.toggle('cur', !!g && zone === 'grid' && (b as HTMLElement).dataset.letter === letterOf(g.title)))
}

function selected(): Game | null {
  return zone === 'grid' ? (list[sel] ?? null) : (shelves[shelfIdx]?.games[sel] ?? null)
}

function move(key: string): void {
  sfx('move')
  const before = `${zone}:${shelfIdx}:${sel}`
  if (zone === 'shelf') {
    const toShelf = (k: number) => {
      shelfIdx = k
      sel = shelfSel.get(shelves[k].id) ?? 0
    }
    if (key === 'left') sel--
    else if (key === 'right') sel++
    else if (key === 'up' && shelfIdx > 0) toShelf(shelfIdx - 1)
    else if (key === 'down') {
      if (shelfIdx < shelves.length - 1) toShelf(shelfIdx + 1)
      else if (list.length) {
        zone = 'grid'
        sel = 0
      }
    }
  } else {
    if (key === 'left') sel--
    else if (key === 'right') sel++
    else if (key === 'down') sel = Math.min(list.length - 1, sel + cols)
    else if (key === 'up') {
      if (sel - cols >= 0) sel -= cols
      else if (shelves.length) {
        zone = 'shelf'
        shelfIdx = shelves.length - 1
        sel = shelfSel.get(shelves[shelfIdx].id) ?? 0
      }
    }
  }
  applySel()
  // Nowhere further to go: a light tick (held against the end, at most every 250 ms).
  if (`${zone}:${shelfIdx}:${sel}` === before && Date.now() - lastEdgeRumble > 250) {
    lastEdgeRumble = Date.now()
    rumble('edge')
  }
}

/** Right stick: a screenful of rows at a time. */
function page(dir: number): void {
  if (!list.length) return
  sfx('tab')
  if (zone !== 'grid') {
    zone = 'grid'
    sel = 0
  } else {
    const rows = Math.max(1, Math.floor($('scroller').clientHeight / (rowH || 300)))
    sel = Math.max(0, Math.min(list.length - 1, sel + dir * rows * cols))
  }
  applySel(true, true)
  if (byLetter()) flashLetter(letterOf(list[sel].title))
}

function switchTab(dir: number): void {
  const t = tabs()
  sfx('tab')
  tab = t[(t.indexOf(tab) + dir + t.length) % t.length]
  transition(() => render())
}

/** Jump to a letter, or (no letter) to the next / previous letter that has games. */
function jumpLetter(letter?: string, dir = 1): void {
  if (!list.length) return
  // Other sort orders have no letter groups: LT/RT page instead.
  if (!byLetter()) return letter ? undefined : page(dir)
  sfx('tab')
  const wasGrid = zone === 'grid'
  zone = 'grid'
  if (letter) {
    const i = list.findIndex((g) => letterOf(g.title) === letter)
    if (i < 0) return
    sel = i
  } else {
    const have = LETTERS.filter((l) => list.some((g) => letterOf(g.title) === l))
    const cur = wasGrid ? letterOf(list[sel]?.title ?? '') : null
    const at = cur ? have.indexOf(cur) : dir > 0 ? -1 : 0
    const nextL = have[(at + dir + have.length) % have.length]
    sel = list.findIndex((g) => letterOf(g.title) === nextL)
  }
  applySel(true, true)
  flashLetter(letterOf(list[sel].title))
}

let flashTimer: number | null = null
function flashLetter(l: string): void {
  const f = $('letter-flash')
  f.textContent = l
  f.classList.add('on')
  if (flashTimer !== null) clearTimeout(flashTimer)
  flashTimer = window.setTimeout(() => f.classList.remove('on'), 650)
}

// ---------- A–Z picker (hold X) ----------
// A letter grid over the library: move with the D-pad, A (or letting go of X after moving) jumps.
// The last tile opens the on-screen keyboard for search.
const PICK = [...LETTERS, 'search']
const PICK_COLS = 7
let pickerOpen = false
let pickSel = 0
let pickMoved = false

function openPicker(): void {
  if (!byLetter()) return openKeyboard()
  if (!list.length && !query) return
  pickerOpen = true
  pickMoved = false
  const counts = new Map<string, number>()
  for (const g of list) counts.set(letterOf(g.title), (counts.get(letterOf(g.title)) ?? 0) + 1)
  const cur = zone === 'grid' && list[sel] ? letterOf(list[sel].title) : 'A'
  pickSel = Math.max(0, PICK.indexOf(cur))
  $('picker').innerHTML = `<div class="pick-card"><div class="pick-title">${esc(t('picker.title'))}</div><div class="pick-grid">${PICK.map((l, i) =>
    l === 'search'
      ? `<button class="pk pk-search" data-p="${i}">${esc(t('picker.search'))}</button>`
      : `<button class="pk${counts.get(l) ? '' : ' none'}" data-p="${i}"><b>${l}</b><span>${counts.get(l) ?? ''}</span></button>`
  ).join('')}</div><div class="pick-hint"><kbd class="a">A</kbd> ${esc(t('hint.jump'))} <kbd>B</kbd> ${esc(t('hint.close'))}</div></div>`
  $('picker').hidden = false
  markPick()
}

function markPick(): void {
  document.querySelectorAll('#picker .pk').forEach((b, i) => b.classList.toggle('sel', i === pickSel))
}

function closePicker(sound = true): void {
  if (sound) sfx('back')
  pickerOpen = false
  $('picker').hidden = true
}

function pickChoose(): void {
  const l = PICK[pickSel]
  closePicker(false)
  if (l === 'search') openKeyboard()
  else jumpLetter(l)
}

function pickerNav(key: string): void {
  const n = PICK.length
  if (key === 'left') pickSel = (pickSel - 1 + n) % n
  else if (key === 'right') pickSel = (pickSel + 1) % n
  else if (key === 'up') pickSel = pickSel - PICK_COLS >= 0 ? pickSel - PICK_COLS : pickSel
  else if (key === 'down') pickSel = Math.min(n - 1, pickSel + PICK_COLS)
  else if (key === 'a') return pickChoose()
  else if (key === 'xup') return pickMoved ? pickChoose() : undefined
  else if (key === 'b' || key === 'back' || key === 'start') return closePicker()
  if (['left', 'right', 'up', 'down'].includes(key)) {
    pickMoved = true
    sfx('move')
  }
  markPick()
}

// ---------- on-screen keyboard (controller search) ----------
const KEYS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', "'", '-', '&', 'space', 'del', 'clear', 'done']
const KEY_COLS = 9
let kbOpen = false
let kbSel = 0

/** What the on-screen keyboard types into: the library search (live), or a name that Done hands over (a collection). */
interface KbTarget {
  get(): string
  set(v: string): void
  /** Right of the text: the match count, or what the name is for. */
  side(): string
  /** Done (or ☰) with this text; not called when the keyboard is closed with B. */
  done?(v: string): void
  /** Names: each word starts with a capital letter. */
  words?: boolean
}
const searchTarget: KbTarget = { get: () => query, set: (v) => setQuery(v), side: () => (query ? gamesLabel(list.length) : '') }
let kbTarget: KbTarget = searchTarget

function openKeyboard(target: KbTarget = searchTarget): void {
  sfx('select')
  kbOpen = true
  kbSel = 0
  kbTarget = target
  const label: Record<string, string> = { space: esc(t('osk.space')), del: '⌫', clear: esc(t('osk.clear')), done: esc(t('osk.done')) }
  const icon = target === searchTarget ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>' : ''
  $('osk').innerHTML = `<div class="osk-card"><div class="osk-q">${icon}<span id="osk-text"></span><span class="caret"></span><span class="osk-count" id="osk-count"></span></div>
    <div class="osk-grid">${KEYS.map((k, i) => `<button class="key ${k.length > 1 ? 'wide ' + k : ''}" data-k="${i}">${label[k] ?? esc(k)}</button>`).join('')}</div>
    <div class="pick-hint"><kbd class="a">A</kbd> ${esc(t('hint.type'))} <kbd class="x">X</kbd> ${esc(t('hint.delete'))} <kbd class="y">Y</kbd> ${esc(t('hint.space'))} <kbd>☰</kbd> ${esc(t('hint.done'))} <kbd>B</kbd> ${esc(t('hint.close'))}</div></div>`
  $('osk').hidden = false
  updateKeyboard()
}

function updateKeyboard(): void {
  $('osk-text').textContent = kbTarget.get()
  $('osk-count').textContent = kbTarget.side()
  document.querySelectorAll('#osk .key').forEach((b, i) => b.classList.toggle('sel', i === kbSel))
}

function setQuery(q: string): void {
  query = q
  const input = $('search') as HTMLInputElement
  // Typing in the box calls this too: leave its value (and caret) alone then.
  if (input.value !== q) input.value = q
  zone = 'grid'
  sel = 0
  renderShelves()
  renderGrid()
  applySel(true, true)
}

/** Closes the keyboard; `commit` (Done) hands a name to its target. */
function closeKeyboard(commit = false): void {
  sfx('back')
  kbOpen = false
  $('osk').hidden = true
  const t = kbTarget
  kbTarget = searchTarget
  if (commit) t.done?.(t.get().trim())
}

/** One character typed into the target: search is lower case, names get a capital at each word start. */
function kbType(ch: string): void {
  const v = kbTarget.get()
  kbTarget.set(v + (kbTarget.words ? (v === '' || v.endsWith(' ') ? ch.toUpperCase() : ch.toLowerCase()) : ch.toLowerCase()))
}

function kbPress(k: string): void {
  if (k === 'done') return closeKeyboard(true)
  sfx('move')
  const v = kbTarget.get()
  if (k === 'del') kbTarget.set(v.slice(0, -1))
  else if (k === 'clear') kbTarget.set('')
  else if (k === 'space') kbTarget.set(v + ' ')
  else kbType(k)
  updateKeyboard()
}

function keyboardNav(key: string): void {
  const n = KEYS.length
  if (key === 'left') kbSel = (kbSel - 1 + n) % n
  else if (key === 'right') kbSel = (kbSel + 1) % n
  else if (key === 'up') kbSel = kbSel - KEY_COLS >= 0 ? kbSel - KEY_COLS : kbSel
  else if (key === 'down') kbSel = Math.min(n - 1, kbSel + KEY_COLS)
  else if (key === 'a') return kbPress(KEYS[kbSel])
  if (['left', 'right', 'up', 'down'].includes(key)) sfx('move')
  else if (key === 'x') return kbPress('del')
  else if (key === 'y') return kbPress('space')
  else if (key === 'start') return closeKeyboard(true)
  else if (key === 'b') {
    if (kbTarget.get()) return kbPress('del')
    return closeKeyboard()
  }
  updateKeyboard()
}

// ---------- controller rumble ----------
// Settings → Controller rumble: short pulses on the controller that drives the launcher (main process: gamepad.ts).
// Only for controller input; keys and the mouse get none.
let fromPad = false
let lastEdgeRumble = 0
function rumble(kind: 'edge' | 'play' | 'favorite'): void {
  if (fromPad && snap.quality.rumble !== false) void api.rumble(kind)
}

// ---------- actions ----------
// Play transition: the selected cover flies to the spot where the curtain shows its art while the launcher fades to
// a copy of the curtain's card (launch-card.css); the curtain then opens on the same frame, so there is no cut.
const FLY_MS = 320
type Box = { left: number; top: number; width: number; height: number }

/** The largest box of `aspect` (width / height) centred in `r`: where an image with background-size contain sits. */
function contain(r: Box, aspect: number): Box {
  const width = Math.min(r.width, r.height * aspect)
  const height = width / aspect
  return { left: r.left + (r.width - width) / 2, top: r.top + (r.height - height) / 2, width, height }
}

function endTransition(): void {
  // Back in the library (game over or start failed): the attract mode idle clock starts over.
  lastInput = Date.now()
  releaseMusic()
  const fx = $('launching')
  fx.hidden = true
  fx.classList.remove('on')
  $('fly').hidden = true
  $('lc-art').classList.remove('wait')
}

async function launchTransition(g: Game, resume: boolean): Promise<void> {
  const fx = $('launching')
  const target = $('lc-art')
  const hasArt = art().has(g.id)
  const url = `${media('art', encodeURIComponent(g.id))}`
  $('lc-what').textContent = t(resume ? 'launch.resuming' : 'launch.starting')
  $('lc-title').textContent = g.title
  target.style.backgroundImage = hasArt ? `url('${url}')` : ''
  target.hidden = !hasArt
  fx.querySelector<HTMLElement>('.spinner')!.style.animationDelay = `-${Date.now() % 800}ms`
  fx.hidden = false
  fx.getBoundingClientRect() // start the fade from opacity 0
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  // The cover image on screen: a library card (contained in its padded box) or a Continue tile (cropped to fill it).
  const from = hasArt && !reduced ? document.querySelector<HTMLImageElement>('#grid .card.sel .cover img, #shelves .sel .cover img, #shelves .cont.sel img') : null
  if (!from) {
    fx.classList.add('on')
    if (!reduced) await new Promise((r) => setTimeout(r, 280))
    return
  }
  const img = new Image()
  img.src = url
  await Promise.race([img.decode().catch(() => undefined), new Promise((r) => setTimeout(r, 150))])
  const aspect = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 0.8
  const r = from.getBoundingClientRect()
  // Library covers sit inside 10 px of padding (scaled by the page zoom).
  const pad = from.closest('.cont') ? 0 : 10 * (Number(document.body.style.zoom) || 1)
  const start = from.closest('.cont') ? r : contain({ left: r.left + pad, top: r.top + pad, width: r.width - 2 * pad, height: r.height - 2 * pad }, aspect)
  const end = contain(target.getBoundingClientRect(), aspect)
  const fly = $('fly')
  const px = (b: Box) => ({ left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` })
  Object.assign(fly.style, px(start), { backgroundImage: `url('${url}')` })
  fly.hidden = false
  target.classList.add('wait')
  from.style.visibility = 'hidden'
  fx.classList.add('on')
  await fly.animate([px(start), px(end)], { duration: FLY_MS, easing: 'cubic-bezier(0.2, 0.75, 0.25, 1)', fill: 'forwards' }).finished.catch(() => undefined)
  // The card now shows the art itself, exactly where the flying copy ended.
  target.classList.remove('wait')
  fly.hidden = true
  from.style.visibility = ''
}

async function play(g: Game, resume = false): Promise<void> {
  if (!$('launching').hidden) return
  sfx('launch')
  holdMusic()
  rumble('play')
  // The curtain draws the same card while still hidden, so its first frame on screen is already the card.
  void api.prepareCurtain(g.id, resume)
  await launchTransition(g, resume)
  try {
    await api.launch(g.id, { resume })
  } catch (e) {
    endTransition()
    status(t('play.failed', { title: g.title, e: (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') }))
  }
}

function activate(): void {
  const g = selected()
  if (!g) return
  void play(g, zone === 'shelf' && shelves[shelfIdx]?.kind === 'continue' && states().has(g.id))
}

async function toggleFavorite(g: Game | null): Promise<void> {
  if (!g) return
  const on = !fav(g)
  sfx('select')
  await api.setOverride(g.id, { favorite: on })
  snap.overrides[g.id] = { ...snap.overrides[g.id], favorite: on }
  status(t(on ? 'fav.added' : 'fav.removed', { title: g.title }))
  if (on) rumble('favorite')
  if (tab === 'fav' || zone === 'shelf') render(true)
  else {
    renderShelves()
    // Only this game's card changes.
    const i = list.indexOf(g)
    const el = document.querySelector(`#grid .card[data-i="${i}"]`)
    if (el) el.outerHTML = cardHtml(g, i)
    markSel()
  }
  if (drawer === 'detail') openDetail(g, drawerSel)
}

// ---------- collections ----------
// Owner-named game lists ("Couch co-op", "Kids"): a home shelf each and a filter. Games are added and removed in the
// details drawer (Collections); a new one is named with the on-screen keyboard. A collection whose last game is
// removed is gone (the main process keeps only non-empty ones).
interface Collection { id: string; name: string; games: string[] }
const collections = (): Collection[] => snap.collections ?? []

async function saveCollections(next: Collection[]): Promise<void> {
  snap.collections = await api.setCollections(next)
}

function openCollections(g: Game, keep = 0): void {
  drawer = 'detail'
  drawerGame = g
  drawerSel = keep
  const reopen = (at = drawerSel) => openCollections(g, at)
  const body: Item[] = collections().map((c) => ({
    label: c.name,
    value: c.games.includes(g.id) ? t('col.in') : t('col.add'),
    // A, left or right: in or out (the row shows ‹ › like other choices).
    cycle: async () => {
      const on = !c.games.includes(g.id)
      await saveCollections(collections().map((x) => (x.id !== c.id ? x : { ...x, games: on ? [...x.games, g.id] : x.games.filter((id) => id !== g.id) })))
      status(t(on ? 'col.added' : 'col.removed', { title: g.title, c: c.name }))
      render(true)
      reopen()
    }
  }))
  let name = ''
  body.push({
    label: t('col.new'),
    run: () =>
      openKeyboard({
        get: () => name,
        set: (v) => void (name = v.slice(0, 40)),
        side: () => t('col.nameIt'),
        words: true,
        done: async (n) => {
          if (!n) return reopen()
          // Same name as one that exists (any case): the game goes into that one.
          const same = collections().find((c) => c.name.toLowerCase() === n.toLowerCase())
          const next = same
            ? collections().map((c) => (c === same ? { ...c, games: [...new Set([...c.games, g.id])] } : c))
            : [...collections(), { id: `c${Date.now().toString(36)}`, name: n, games: [g.id] }]
          await saveCollections(next)
          status(t('col.added', { title: g.title, c: same?.name ?? n }))
          render(true)
          reopen(collections().findIndex((c) => c.name.toLowerCase() === n.toLowerCase()))
        }
      })
  })
  body.push({ label: t('common.back'), run: () => openDetail(g) })
  const head = `<h3>${esc(t('col.title'))}</h3><div class="sub">${esc(g.title)}</div>`
  renderDrawer($('detail'), head, body, t('col.noteHtml'))
  drawerBack = () => openDetail(g)
}

// ---------- drawers ----------
/** sect: a section heading drawn above this row. */
type Item = { label: string; value?: string; primary?: boolean; run?: () => void; cycle?: (dir: number) => void; sect?: string; id?: string }
let drawerItems: Item[] = []

/** B in a sub-list of a drawer (the details drawer's Collections) goes back instead of closing. */
let drawerBack: (() => void) | null = null

function renderDrawer(el: HTMLElement, head: string, body: Item[], foot = ''): void {
  drawerBack = null
  drawerItems = body
  el.innerHTML =
    head +
    body
      .map((it, i) => `${it.sect ? `<div class="sect">${esc(it.sect)}</div>` : ''}<button class="item ${it.primary ? 'primary' : ''} ${i === drawerSel ? 'sel' : ''}" data-d="${i}"><span>${esc(it.label)}</span>${it.value !== undefined ? `<span class="val">${esc(it.value)}</span>` : ''}</button>`)
      .join('') +
    foot
  el.hidden = false
  keepDrawerSelInView()
}

function closeDrawer(): void {
  sfx('back')
  controllersOpen = false
  $('detail').hidden = true
  $('settings').hidden = true
  $('filters').hidden = true
  drawer = null
  applySel(false)
}

function openDetail(g: Game, keep = 0): void {
  drawer = 'detail'
  drawerGame = g
  drawerSel = keep
  const h = snap.history[g.id]
  const opts = TIER_OPTIONS[g.console]
  const cur = snap.overrides[g.id]?.tier ?? ''
  const body: Item[] = [{ label: t('detail.play'), primary: true, run: () => void play(g) }]
  if (states().has(g.id)) body.push({ label: t('detail.resume'), run: () => void play(g, true) })
  if (opts) {
    body.push({
      label: t('detail.widescreen'),
      value: cur === '' ? t('detail.autoBadge', { b: td(g.widescreen.badge) }) : choiceLabel(opts, cur),
      cycle: async (dir) => {
        const next = nextChoice(opts, cur, dir)
        await api.setOverride(g.id, { tier: next || undefined })
        snap.overrides[g.id] = { ...snap.overrides[g.id], tier: next || undefined }
        render(true)
        openDetail(g, drawerSel)
      }
    })
  }
  if (snap.classicScreen?.includes(g.id) && (snap.overrides[g.id]?.tier ?? '') === '') {
    // PC port with a 4:3 option (Link to the Past: its widescreen shows a black bar at map-area edges).
    const classic = snap.overrides[g.id]?.screen === 'classic'
    body.push({
      label: t('detail.portScreen'),
      value: classic ? t('detail.classic') : t('detail.wide'),
      cycle: async () => {
        const next = classic ? undefined : 'classic'
        await api.setOverride(g.id, { screen: next })
        snap.overrides[g.id] = { ...snap.overrides[g.id], screen: next }
        openDetail(g, drawerSel)
      }
    })
  }
  if (g.console === 'n64' && g.widescreen.tier !== 'port') {
    // Per-game controller feel for emulated N64 games (PC ports use their own control settings):
    // stick response and which trigger is Z.
    const o = snap.overrides[g.id] ?? {}
    const cycleOpt = (key: 'n64Stick' | 'n64Z', choices: [string, string][]) => async (dir: number) => {
      const next = nextChoice(choices, o[key] ?? '', dir)
      await api.setOverride(g.id, { [key]: next || undefined })
      snap.overrides[g.id] = { ...snap.overrides[g.id], [key]: next || undefined }
      openDetail(g, drawerSel)
    }
    const globalStick = choiceLabel(QUALITY_OPTIONS.n64Stick, snap.quality.n64Stick ?? 'quick')
    body.push({
      label: t('detail.stick'),
      value: o.n64Stick ? choiceLabel(STICK_OPTIONS, o.n64Stick) : t('detail.defaultStick', { s: globalStick }),
      cycle: cycleOpt('n64Stick', STICK_OPTIONS)
    })
    body.push({ label: t('detail.z'), value: choiceLabel(Z_OPTIONS, o.n64Z ?? ''), cycle: cycleOpt('n64Z', Z_OPTIONS) })
  }
  if ((g.console === 'snes' || g.console === 'n64') && g.widescreen.tier !== 'port' && g.widescreen.tier !== 'recomp') {
    // Then / Now (V4): the 1990s TV look (CRT, 4:3, softer sound). Also switchable in game from the Guide overlay.
    const then = snap.overrides[g.id]?.look === 'then'
    body.push({
      label: t('detail.look'),
      value: then ? t('detail.then') : t('detail.now'),
      cycle: async () => {
        const next = then ? undefined : 'then'
        await api.setOverride(g.id, { look: next })
        snap.overrides[g.id] = { ...snap.overrides[g.id], look: next }
        openDetail(g, drawerSel)
      }
    })
  }
  if (runOn()) {
    // Will it run here? (V5): guess → Smooth → Choppy → back to the guess.
    const r = ratedHere(g)
    body.push({
      label: t('detail.onPc'),
      value: runText(g),
      cycle: async () => {
        await rate(g, !r ? 'smooth' : r === 'smooth' ? 'choppy' : null)
        openDetail(g, drawerSel)
      }
    })
  }
  const mine = collections().filter((c) => c.games.includes(g.id))
  body.push({ label: t('detail.collections'), value: mine.length ? mine.map((c) => c.name).join(', ') : t('common.none'), run: () => openCollections(g) })
  body.push({ label: fav(g) ? t('detail.favRemove') : t('detail.favAdd'), run: () => void toggleFavorite(g) })
  body.push({ label: t('common.close'), run: closeDrawer })
  // Where was I: a game played before shows its last picture instead of the cover.
  const last = h ? lastPicture(g) : null
  const hero = last
    ? `<div class="hero last"><img src="${last}" alt="" /><span class="where">${esc(t('detail.where', { ago: agoText(h!.lastPlayed) }))}</span></div>`
    : art().has(g.id) ? `<div class="hero"><img src="${media('art', encodeURIComponent(g.id))}" alt="" /></div>` : ''
  const head = `${hero}<h3>${esc(g.title)}</h3><div class="sub">${[CONSOLE_NAME[g.console], g.region, g.year, g.genre && td(g.genre)].filter(Boolean).map((x) => esc(x!)).join(' · ')}</div>
    <div class="stats"><div class="stat"><b>${playedText(h?.playSeconds ?? 0)}</b><span>${esc(t('detail.played'))}</span></div>
    <div class="stat"><b>${h?.plays ?? 0}</b><span>${esc(t('detail.sessions'))}</span></div>
    <div class="stat"><b>${h ? agoText(h.lastPlayed) : '—'}</b><span>${esc(t('detail.lastPlayed'))}</span></div></div>`
  const note = g.widescreen.tier === 'recomp'
    ? t('detail.noteRecompHtml')
    : g.console === 'wii' || g.console === 'switch' ? t('detail.noteNativeHtml') : t('detail.noteStatesHtml')
  renderDrawer($('detail'), head, body, note)
}

const BATTERY_TEXT = { wired: 'pad.wired', 0: 'pad.empty', 1: 'pad.low', 2: 'pad.medium', 3: 'pad.full' } as const
/** Settings → Controllers is open (it refreshes when a controller connects or disconnects). */
let controllersOpen = false

/**
 * Settings → Controllers: Player 1–4 in Windows' controller order (the order games use too). A on a connected
 * player rumbles that controller, so each person can see which player they are.
 */
async function openControllers(keep = 0): Promise<void> {
  const pads = await api.pads()
  drawer = 'settings'
  drawerSel = keep
  controllersOpen = true
  const back = (): void => {
    controllersOpen = false
    void openSettings(settingsRow(t('set.controllers')))
  }
  const body: Item[] = [0, 1, 2, 3].map((slot) => {
    const p = pads.find((x) => x.slot === slot)
    return {
      label: t('pad.player', { n: slot + 1 }),
      value: !p ? t('pad.notConnected') : `${t(p.battery === null ? 'pad.connected' : BATTERY_TEXT[p.battery])}${p.current ? ` · ${t('pad.thisOne')}` : ''}`,
      run: p
        ? () => {
            void api.identifyPad(slot)
            status(t('pad.rumbling', { n: slot + 1 }))
          }
        : undefined
    }
  })
  body.push({ label: t('common.back'), run: back })
  const n = pads.length
  const head = `<h3>${esc(t('pad.title'))}</h3><div class="sub">${esc(n === 0 ? t('pad.none') : tn('pad.count', n))}</div>`
  renderDrawer($('settings'), head, body, t('pad.noteHtml'))
  drawerBack = back
}

// ---------- save backup (V1) ----------
// Settings → Back up saves: the drives a backup can go to → one drive: Back up now and its versions (newest first) →
// a version: restore after a confirm. The main process backs the current saves up first ("before restore").
const sizeText = (n: number): string => (n >= 1e12 ? `${(n / 1e12).toFixed(1)} TB` : n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${Math.round(n / 1e6)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`)
const whenText = (iso: string): string => new Date(iso).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })
let backupRunning = false

async function openBackup(keep = 0): Promise<void> {
  drawer = 'settings'
  drawerSel = keep
  const back = (): void => void openSettings(settingsRow(t('set.backup')))
  renderDrawer($('settings'), `<h3>${esc(t('bk.title'))}</h3><div class="sub">${esc(t('bk.looking'))}</div>`, [{ label: t('common.back'), run: back }])
  drawerBack = back
  const targets = await api.backupTargets()
  if (drawer !== 'settings') return
  const list = Array.isArray(targets) ? targets : []
  const body: Item[] = list.map((d) => ({
    label: d.label,
    value: d.versions ? t('bk.last', { v: tn('bk.versions', d.versions), when: whenText(d.last!) }) : t('bk.free', { s: sizeText(d.freeBytes) }),
    run: () => void openBackupDrive(d)
  }))
  if (!body.length) body.push({ label: t('bk.noDrive'), value: t('bk.plugIn') })
  body.push({ label: t('bk.refresh'), run: () => void openBackup(drawerSel) }, { label: t('common.back'), run: back })
  const err = !Array.isArray(targets) && targets.error ? ` · ${esc(targets.error)}` : ''
  renderDrawer($('settings'), `<h3>${esc(t('bk.title'))}</h3><div class="sub">${esc(t('bk.choose'))}${err}</div>`, body, t('bk.noteHtml'))
  drawerBack = back
}

async function openBackupDrive(t_: BackupTarget, keep = 0): Promise<void> {
  drawer = 'settings'
  drawerSel = keep
  const back = (): void => void openBackup()
  const versions = await api.backupList(t_.root)
  if (!Array.isArray(versions)) {
    status(versions.error ?? t('bk.unreadable'))
    return back()
  }
  const body: Item[] = [{
    label: t('bk.now'),
    primary: true,
    run: async () => {
      if (backupRunning) return
      backupRunning = true
      status(t('bk.running', { d: t_.label }))
      const r = await api.backupRun(t_.root)
      backupRunning = false
      status(r.error ? t('bk.failed', { e: r.error }) : t('bk.done', { n: r.files, s: sizeText(r.bytes), d: t_.label }))
      if (!r.error) void api.rumble('favorite')
      void openBackupDrive(t_)
    }
  }]
  for (const b of versions) {
    body.push({
      label: whenText(b.created) + (b.kind === 'before-restore' ? ` · ${t('bk.beforeRestore')}` : ''),
      value: t('bk.files', { n: b.files, s: sizeText(b.bytes) }),
      run: () => confirmRestore(t_, b)
    })
  }
  body.push({ label: t('common.back'), run: back })
  renderDrawer($('settings'), `<h3>${esc(t_.label)}</h3><div class="sub">${esc(versions.length ? t('bk.ofTier', { v: tn('bk.versions', versions.length), tier: info.tier.name }) : t('bk.none'))} · ${esc(t('bk.free', { s: sizeText(t_.freeBytes) }))}</div>`, body, t('bk.driveNoteHtml'))
  drawerBack = back
}

function confirmRestore(d: BackupTarget, b: BackupInfo): void {
  drawerSel = 1
  const back = (): void => void openBackupDrive(d)
  renderDrawer($('settings'), `<h3>${esc(t('bk.restoreTitle'))}</h3><div class="sub">${esc(t('bk.from', { when: whenText(b.created), d: d.label }))}</div>`, [
    {
      label: t('bk.restoreThese'),
      primary: true,
      run: async () => {
        if (backupRunning) return
        backupRunning = true
        status(t('bk.restoring'))
        const r = await api.backupRestore(d.root, b.id)
        backupRunning = false
        if (r.error) status(t('bk.restoreFailed', { e: r.error }))
        else {
          await reload(true)
          status(t('bk.restored', { n: r.restored, id: r.safety.id }))
        }
        void openBackupDrive(d)
      }
    },
    { label: t('common.cancel'), run: back }
  ], t('bk.restoreNoteHtml'))
  drawerBack = back
}

/** Index of a Settings row by its label (rows depend on the consoles in this app). */
let settingsLabels: string[] = []
const settingsRow = (label: string): number => Math.max(0, settingsLabels.indexOf(label))

/** Drops the rows a build hides (api.hiddenSettings); a dropped row's section title moves to the next row shown. */
function keepShown(hidden: Set<string>, items: Item[]): Item[] {
  const out: Item[] = []
  let sect: string | undefined
  for (const it of items) {
    if (it.id && hidden.has(it.id)) {
      sect ??= it.sect
      continue
    }
    out.push(sect && !it.sect ? { ...it, sect } : it)
    sect = undefined
  }
  return out
}

async function openSettings(keep = 0): Promise<void> {
  controllersOpen = false
  const pads = await api.pads()
  drawer = 'settings'
  drawerSel = keep
  const q = snap.quality
  const hidden = new Set(api.hiddenSettings?.() ?? [])
  const opt = <K extends keyof typeof QUALITY_OPTIONS>(key: K, label: string, show: boolean): Item[] => {
    if (!show || hidden.has(key)) return []
    const choices = QUALITY_OPTIONS[key] as readonly (readonly [string, string])[]
    const cur = String(q[key] ?? choices[0][0])
    // Auto names the preset this PC gets (from its hardware profile).
    // Switch graphics on Auto follows Performance; with both on Auto a low-VRAM PC gets Lowest (hardware.ts).
    const perfNow = q.performance === 'auto' ? (info.perf?.lowVram ? 'low' : info.perf?.auto) : q.performance
    const autoValue = key === 'performance' ? info.perf?.auto : key === 'switchGraphics' ? perfNow : undefined
    const auto = cur === 'auto' && autoValue ? ` (${choiceLabel(choices, autoValue)})` : ''
    return [{
      label,
      value: choiceLabel(choices, cur) + auto,
      cycle: async (dir) => {
        const next = nextChoice(choices, cur, dir)
        snap.quality = await api.setQuality({ [key]: BOOL_SETTINGS.has(key) ? next === 'true' : next })
        if (key === 'uiSounds') setSoundsEnabled(snap.quality.uiSounds !== false)
        if (key === 'music') setMusic(snap.quality.music)
        if (key === 'buttonLayout') applyButtonLayout()
        if (key === 'homeShelves' || key === 'runBadges') render()
        void openSettings(drawerSel)
      }
    }]
  }
  const has = (c: string) => consoles.includes(c)
  const lang = langOf(q.language)
  const body: Item[] = keepShown(hidden, [
    {
      sect: t('settings.sect.language'),
      label: t('settings.language'),
      value: LANGS.find(([l]) => l === lang)![1],
      cycle: async (dir) => {
        snap.quality = await api.setQuality({ language: nextLang(lang, dir) })
        applyLanguage()
        render(true)
        void openSettings(drawerSel)
      }
    },
    {
      sect: t('settings.sect.picture'),
      id: 'display',
      label: t('set.display'),
      value: snap.fullscreen ? t('set.fullScreen') : t('set.window'),
      cycle: async () => {
        snap.fullscreen = await api.setFullscreen(!snap.fullscreen)
        void openSettings(drawerSel)
      }
    },
    ...opt('performance', t('set.performance'), true),
    ...opt('switchGraphics', t('set.switchGraphics'), has('switch')),
    // The FPS counter covers the emulated consoles; the label names only the ones this app has.
    ...opt('showFps', t('set.showFps', { consoles: ['snes', 'n64', 'wii'].filter(has).map((c) => CONSOLE_SHORT[c]).join(', ') }), has('snes') || has('n64') || has('wii')),
    ...opt('snesFilter', t('set.snesFilter'), has('snes')),
    ...opt('n64Resolution', t('set.n64Resolution'), has('n64')),
    ...opt('wiiResolution', t(has('switch') && has('wii') ? 'set.wiiSwitchResolution' : has('switch') ? 'set.switchResolution' : 'set.wiiResolution'), has('wii') || has('switch')),
    ...opt('bezel', t('set.bezel'), has('snes') || has('n64')),
    ...opt('n64Stick', t('set.n64Stick'), has('n64')),
    ...opt('n64Deadzone', t('set.n64Deadzone'), has('n64')),
    ...opt('snesRunAhead', t('set.snesRunAhead'), has('snes')),
    ...opt('homeShelves', t('set.homeShelves'), true),
    ...opt('attract', t('set.attract'), true),
    ...opt('autoRescan', t('set.autoRescan'), true),
    ...opt('uiSounds', t('set.uiSounds'), true),
    ...opt('music', t('set.music'), true),
    { label: t('set.controllers'), value: tn('set.padsConnected', pads.length), run: () => void openControllers() },
    ...opt('rumble', t('set.rumble'), true),
    ...opt('buttonLayout', t('set.buttonLayout'), true),
    ...opt('runBadges', t('set.runBadges'), true),
    { id: 'player', label: t('set.player'), value: activeProfile()?.name ?? '', run: () => openWho(true) },
    { id: 'renamePlayer', label: t('set.renamePlayer'), run: renamePlayer },
    { label: t('set.stats'), run: () => void openStats() },
    { id: 'backup', label: t('set.backup'), run: () => void openBackup() },
    {
      id: 'rescan',
      label: t('set.rescan'),
      run: async () => {
        status(t('set.scanning'))
        await api.rescan(false)
        await reload()
        status(t('set.upToDate'))
      }
    },
    ...(api.extraSettings?.() ?? []).map((x) => ({ label: x.label, value: x.value, run: () => { closeDrawer(); x.run() } })),
    { label: t('set.about'), run: openAbout },
    { id: 'exit', label: t('set.exit'), run: openExit },
    { label: t('settings.close'), run: closeDrawer }
  ])
  settingsLabels = body.map((it) => it.label)
  const head = `<h3>${esc(t('settings.title'))}</h3><div class="sub">${esc(info.tier.name)} · v${esc(info.version)} · ${info.consoles.map((c) => CONSOLE_SHORT[c]).join(' / ')}</div>`
  renderDrawer($('settings'), head, body, t('set.noteHtml'))
}

/** Settings → About (R3): version, "free, never sold", the disclaimer and where the licenses are. B goes back. */
function openAbout(): void {
  sfx('select')
  drawer = 'settings'
  drawerSel = 0
  const back = (): void => void openSettings(settingsRow(t('set.about')))
  renderDrawer(
    $('settings'),
    `<h3>${esc(t('about.title'))}</h3><div class="sub">${esc(info.tier.name)} · v${esc(info.version)}</div>`,
    [{ label: t('common.back'), run: back }],
    t('about.noteHtml')
  )
  drawerBack = back
}

/** Guide in the library, or Exit in Settings: A exits LaunchME, B cancels. Uses the Settings drawer. */
function openExit(): void {
  sfx('select')
  $('detail').hidden = true
  $('filters').hidden = true
  drawer = 'exit'
  drawerSel = 0
  renderDrawer(
    $('settings'),
    `<h3>${esc(t('exit.title'))}</h3><div class="sub">${esc(t('exit.sub'))}</div>`,
    [
      { label: t('exit.do'), primary: true, run: () => void api.quit() },
      { label: t('common.cancel'), run: closeDrawer }
    ],
    t('exit.noteHtml')
  )
}

/** R3 (or F4, or the funnel button): sort order and filters for the library list. */
function openFilters(keep = 0): void {
  if (!drawer) sfx('select')
  drawer = 'filters'
  drawerSel = keep
  const genreOpts: [string, string][] = [['', 'flt.anyGenre'], ...genres().map((g): [string, string] => [g, g])]
  const colOpts: [string, string][] = [['', 'flt.any'], ...collections().map((c): [string, string] => [c.id, c.name])]
  // Collection names are the owner's own words: shown as typed, never translated.
  const colName = filters.collection ? (collections().find((c) => c.id === filters.collection)?.name ?? '') : t('flt.any')
  // The transition renders on its own tick; redraw the drawer after it so the count is current.
  const apply = (next: Filters) => {
    filters = next
    transition(() => {
      render()
      openFilters(drawerSel)
    })
  }
  const cycle = (key: keyof Filters, choices: [string, string][]) => (dir: number) => apply({ ...filters, [key]: nextChoice(choices, filters[key], dir) })
  const body: Item[] = [
    { label: t('flt.sort'), value: choiceLabel(SORTS, filters.sort), cycle: cycle('sort', SORTS) },
    { label: t('flt.genre'), value: choiceLabel(genreOpts, filters.genre), cycle: cycle('genre', genreOpts) },
    { label: t('flt.year'), value: choiceLabel(ERAS, filters.era), cycle: cycle('era', ERAS) },
    // Only when the library has PC ports at all (the free Retro build ships none).
    ...((snap.library?.games ?? []).some((g) => consoles.includes(g.console) && g.widescreen.tier === 'port')
      ? [{ label: t('flt.ports'), value: choiceLabel(PORT_FILTER, filters.ports), cycle: cycle('ports', PORT_FILTER) }]
      : []),
    ...(colOpts.length > 1 ? [{ label: t('flt.collection'), value: colName, cycle: cycle('collection', colOpts) }] : []),
    { label: t('flt.clear'), run: () => apply(NO_FILTERS) },
    { label: t('common.close'), run: closeDrawer }
  ]
  const head = `<h3>${esc(t('flt.title'))}</h3><div class="sub">${esc(t('flt.sub', { games: gamesLabel(list.length), tab: tabName(t('list.allConsoles')) }))}</div>`
  renderDrawer($('filters'), head, body, t('flt.noteHtml'))
}

function drawerNav(key: string): void {
  if (['up', 'down', 'left', 'right'].includes(key)) sfx('move')
  if (key === 'up') drawerSel = (drawerSel - 1 + drawerItems.length) % drawerItems.length
  else if (key === 'down') drawerSel = (drawerSel + 1) % drawerItems.length
  else if (key === 'left' || key === 'right') drawerItems[drawerSel]?.cycle?.(key === 'left' ? -1 : 1)
  else if (key === 'a') {
    const it = drawerItems[drawerSel]
    if (!it?.primary) sfx('select')
    if (it?.cycle) it.cycle(1)
    else it?.run?.()
  } else if (key === 'b' && drawerBack) {
    sfx('back')
    drawerBack()
  } else if (key === 'b' || key === 'start' || key === 'back') closeDrawer()
  else if (key === 'y' && drawer === 'detail') void toggleFavorite(drawerGame)
  // Only the open drawer's rows: hidden drawers keep their old rows, which would shift the index.
  document.querySelectorAll('.drawer:not([hidden]) .item').forEach((b, i) => b.classList.toggle('sel', i === drawerSel))
  keepDrawerSelInView()
}

/**
 * The open drawer scrolls with the controller: the selected row stays on screen. The first row also shows the
 * heading above it, and the last row the note below it.
 */
function keepDrawerSelInView(): void {
  const el = document.querySelector<HTMLElement>('.drawer:not([hidden])')
  const row = el?.querySelectorAll<HTMLElement>('.item')[drawerSel]
  if (!el || !row) return
  if (drawerSel === 0) el.scrollTop = 0
  else if (drawerSel === drawerItems.length - 1) el.scrollTop = el.scrollHeight
  else row.scrollIntoView({ block: 'nearest' })
}

// ---------- input ----------
function nav(key: string): void {
  padMode(true)
  // The first press after idle only ends attract mode.
  if (userInput()) return
  if (!$('launching').hidden) return
  if (!$('yv').hidden) return videoNav(key)
  if (!$('stats').hidden) return statsNav(key)
  if (kbOpen) return keyboardNav(key)
  if (whoOpen) return whoNav(key)
  if (pickerOpen) return pickerNav(key)
  if (key === 'guide') return drawer === 'exit' ? closeDrawer() : openExit()
  if (drawer) return drawerNav(key)
  if (['up', 'down', 'left', 'right'].includes(key)) move(key)
  else if (key === 'a') activate()
  else if (key === 'y') void toggleFavorite(selected())
  else if (key === 'x') jumpLetter()
  else if (key === 'xhold') {
    sfx('select')
    openPicker()
  }
  else if (key === 'lt') jumpLetter(undefined, -1)
  else if (key === 'rt') jumpLetter(undefined, 1)
  else if (key === 'pgup') page(-1)
  else if (key === 'pgdn') page(1)
  else if (key === 'ls') openKeyboard()
  else if (key === 'rs') openFilters()
  else if (key === 'lb') switchTab(-1)
  else if (key === 'rb') switchTab(1)
  else if (key === 'start') {
    const g = selected()
    if (g) {
      sfx('select')
      openDetail(g)
    }
  } else if (key === 'back') {
    sfx('select')
    void openSettings()
  } else if (key === 'b' && (query || filtersActive())) {
    // B clears the search, then the filters.
    sfx('back')
    if (!query) {
      filters = NO_FILTERS
      return transition(() => render())
    }
    query = ''
    ;($('search') as HTMLInputElement).value = ''
    render()
  }
}

const KEYMAP: Record<string, string> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'a', Escape: 'b', F2: 'start', F3: 'back', F4: 'rs', PageUp: 'lb', PageDown: 'rb' }
document.addEventListener('keydown', (e) => {
  fromPad = false
  if (userInput()) return e.preventDefault()
  if (e.key === 'F11') {
    e.preventDefault()
    void api.setFullscreen().then((on) => (snap.fullscreen = on))
    return
  }
  // Naming something with the on-screen keyboard open: the physical keyboard types into it too.
  if (kbOpen && kbTarget !== searchTarget) {
    e.preventDefault()
    if (e.key === 'Escape') closeKeyboard()
    else if (e.key === 'Enter') closeKeyboard(true)
    else if (e.key === 'Backspace') kbPress('del')
    else if (e.key.length === 1 && !e.ctrlKey && !e.altKey) {
      if (e.key === ' ') kbPress('space')
      else {
        kbType(e.key)
        updateKeyboard()
      }
    }
    return
  }
  if ((pickerOpen || kbOpen) && e.key === 'Escape') {
    e.preventDefault()
    return pickerOpen ? closePicker() : closeKeyboard()
  }
  const inSearch = document.activeElement === $('search')
  if (inSearch) {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === 'Escape') {
      ;($('search') as HTMLInputElement).blur()
      e.preventDefault()
    }
    return
  }
  if ($('stats').hidden && !whoOpen && (e.key === '/' || (e.key.length === 1 && /[a-z0-9]/i.test(e.key) && !e.ctrlKey && !e.altKey))) {
    ;($('search') as HTMLInputElement).focus()
    return
  }
  const k = KEYMAP[e.key] ?? (e.key === 'f' ? 'y' : undefined)
  if (k) {
    e.preventDefault()
    nav(k)
  }
})

$('search').addEventListener('input', (e) => setQuery((e.target as HTMLInputElement).value))
$('tabs').addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]')?.dataset.tab
  if (t) {
    sfx('tab')
    tab = t
    transition(() => render())
  }
})
$('grid').addEventListener('click', (e) => {
  const c = (e.target as HTMLElement).closest<HTMLElement>('.card')
  if (!c) return
  zone = 'grid'
  sel = Number(c.dataset.i)
  applySel(false)
  activate()
})
$('grid').addEventListener('contextmenu', (e) => {
  const c = (e.target as HTMLElement).closest<HTMLElement>('.card')
  if (!c) return
  e.preventDefault()
  zone = 'grid'
  sel = Number(c.dataset.i)
  applySel(false)
  openDetail(list[sel])
})
function shelfTarget(e: Event): boolean {
  const c = (e.target as HTMLElement).closest<HTMLElement>('[data-i]')
  const sec = (e.target as HTMLElement).closest<HTMLElement>('.shelf')
  if (!c || !sec) return false
  zone = 'shelf'
  shelfIdx = Number(sec.dataset.s)
  sel = Number(c.dataset.i)
  applySel(false)
  return true
}
$('shelves').addEventListener('click', (e) => {
  if (shelfTarget(e)) activate()
})
$('shelves').addEventListener('contextmenu', (e) => {
  if (!shelfTarget(e)) return
  e.preventDefault()
  const g = selected()
  if (g) openDetail(g)
})
$('letters').addEventListener('click', (e) => {
  const l = (e.target as HTMLElement).closest<HTMLElement>('[data-letter]')?.dataset.letter
  if (l) jumpLetter(l)
})
$('open-settings').addEventListener('click', () => {
  sfx('select')
  void openSettings()
})
$('open-filters').addEventListener('click', () => openFilters())
$('picker').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-p]')
  if (b) {
    pickSel = Number(b.dataset.p)
    pickChoose()
  } else if (e.target === $('picker')) closePicker()
})
$('osk').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-k]')
  if (b) {
    kbSel = Number(b.dataset.k)
    kbPress(KEYS[kbSel])
  } else if (e.target === $('osk')) closeKeyboard()
})
for (const id of ['detail', 'settings', 'filters']) {
  $(id).addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-d]')
    if (!b) return
    drawerSel = Number(b.dataset.d)
    drawerNav('a')
  })
}

// ---------- play stats ----------
// Settings → Play stats: a full page (stats.ts) for one year or all time. LB / RB (or left / right) switch the
// period, up / down scroll, B closes.
let statsInput: StatsInput | null = null
let statsPeriods: Period[] = ['all']
let statsPeriod: Period = 'all'

async function openStats(): Promise<void> {
  const sessions = await api.sessions()
  statsInput = {
    sessions,
    history: snap.history,
    games: new Map((snap.library?.games ?? []).map((g) => [g.id, { title: g.title, console: g.console }])),
    consoles,
    hasArt: (id) => art().has(id)
  }
  statsPeriods = periods(sessions)
  const year = new Date().getFullYear()
  statsPeriod = statsPeriods.includes(year) ? year : 'all'
  $('detail').hidden = $('settings').hidden = $('filters').hidden = true
  drawer = null
  renderStatsPage()
  $('stats').hidden = false
  $('stats').scrollTop = 0
}

// ---------- year-in-review video (V6) ----------
// Y on the Stats page films the period shown: 60 s drawn and recorded in real time (the music plays meanwhile), saved
// to data/videos, then played back here. B cancels while it is being made, and closes it afterwards.
let videoAbort: AbortController | null = null
let videoUrl: string | null = null

async function makeVideo(): Promise<void> {
  if (!statsInput || videoAbort) return
  const s = summarize(statsInput, statsPeriod)
  if (!s.total) return status(t('yv.nothing'))
  const byId = new Map((snap.library?.games ?? []).map((g) => [g.id, g]))
  const cover = (id: string) => (art().has(id) ? `${media('art', encodeURIComponent(id))}` : null)
  const top: VideoGame[] = s.top.flatMap((t) => {
    const g = byId.get(t.id)
    return g ? [{ id: g.id, title: g.title, console: g.console, picture: lastPicture(g), cover: cover(g.id), seconds: t.seconds, plays: t.plays }] : []
  })
  // The picture wall: every game played in the period, pictures before covers.
  const played = [...new Set(statsInput.sessions.filter((x) => statsPeriod === 'all' || new Date(x.start).getFullYear() === statsPeriod).map((x) => x.id))]
  const ids = [...new Set([...top.map((t) => t.id), ...played])]
  const wall = [...ids.map((id) => byId.get(id)).map((g) => (g ? lastPicture(g) : null)), ...ids.map(cover)].filter((u): u is string => !!u)
  // The video draws its own words from periodLabel ("All time" or a year; yearVideo.ts, L3); the file name is translated.
  const periodLabel = statsPeriod === 'all' ? 'All time' : String(statsPeriod)
  const periodShown = statsPeriod === 'all' ? t('st.allTime') : String(statsPeriod)
  const player = activeProfile()?.name ?? t('pad.player', { n: 1 })
  const { default: musicUrl } = await import('./assets/music/ambient.ogg?inline')
  const el = $('yv')
  const canvas = $('yv-canvas') as HTMLCanvasElement
  const video = $('yv-video') as HTMLVideoElement
  video.pause()
  video.hidden = true
  canvas.hidden = false
  el.hidden = false
  holdMusic()
  videoAbort = new AbortController()
  const bar = $('yv-bar')
  bar.textContent = t('yv.preparing')
  try {
    const rec = await recordYearVideo(canvas, { periodLabel, player, summary: s, top, wall, longestTitle: s.longest ? byId.get(s.longest.id)?.title ?? null : null, musicUrl }, {
      signal: videoAbort.signal,
      listen: true,
      onTick: (sec) => (bar.innerHTML = `${t('yv.makingHtml', { t: Math.floor(sec), n: VIDEO_SECONDS })} <kbd>B</kbd> ${esc(t('hint.cancel'))}`)
    })
    bar.textContent = t('yv.saving')
    const saved = await api.saveVideo(t('yv.file', { p: periodShown, player }), await rec.blob.arrayBuffer())
    if (saved.error) throw new Error(saved.error)
    if (videoUrl) URL.revokeObjectURL(videoUrl)
    videoUrl = URL.createObjectURL(rec.blob)
    canvas.hidden = true
    video.src = videoUrl
    video.hidden = false
    void video.play().catch(() => undefined)
    const name = saved.path.split(/[\\/]/).pop()
    bar.innerHTML = `${t('yv.savedHtml', { name: esc(name ?? ''), mb: Math.round(saved.bytes / 1e6) })} <kbd>A</kbd> ${esc(t('hint.playAgain'))} <kbd>B</kbd> ${esc(t('hint.close'))}`
    status(t('yv.savedStatus', { name: name ?? '' }))
  } catch (e) {
    if ((e as Error).message !== 'cancelled') status(t('yv.failed', { e: (e as Error).message }))
    closeVideo()
  } finally {
    videoAbort = null
    releaseMusic()
  }
}

function closeVideo(): void {
  const video = $('yv-video') as HTMLVideoElement
  video.pause()
  $('yv').hidden = true
}

function videoNav(key: string): void {
  if (key === 'b' || key === 'back' || key === 'guide') {
    if (videoAbort) {
      videoAbort.abort()
      status(t('yv.cancelled'))
    } else closeVideo()
  } else if (key === 'a' && !videoAbort) {
    const video = $('yv-video') as HTMLVideoElement
    video.currentTime = 0
    void video.play().catch(() => undefined)
  }
}

function renderStatsPage(): void {
  if (statsInput) $('stats').innerHTML = renderStats(statsInput, statsPeriod, statsPeriods)
}

function closeStats(): void {
  sfx('back')
  $('stats').hidden = true
  applySel(false)
}

function statsNav(key: string): void {
  const page = $('stats')
  const step = (dir: number) => {
    const i = statsPeriods.indexOf(statsPeriod)
    statsPeriod = statsPeriods[(i + dir + statsPeriods.length) % statsPeriods.length]
    sfx('tab')
    renderStatsPage()
  }
  if (key === 'y') void makeVideo()
  else if (key === 'b' || key === 'back' || key === 'start' || key === 'guide') closeStats()
  else if (key === 'lb' || key === 'left') step(-1)
  else if (key === 'rb' || key === 'right') step(1)
  else if (key === 'up' || key === 'down') page.scrollBy({ top: key === 'down' ? 160 : -160, behavior: 'smooth' })
  else if (key === 'pgup' || key === 'pgdn') page.scrollBy({ top: (key === 'pgdn' ? 1 : -1) * page.clientHeight * 0.8, behavior: 'smooth' })
}

$('stats').addEventListener('click', (e) => {
  const p = (e.target as HTMLElement).closest<HTMLElement>('[data-p]')?.dataset.p
  if (!p) return
  statsPeriod = p === 'all' ? 'all' : Number(p)
  sfx('tab')
  renderStatsPage()
})

// ---------- attract mode ----------
// Minutes without input in the library (Settings → Attract mode) start a slideshow of the library (attract.ts).
let lastInput = Date.now()
/** A game is starting or running: the launcher window is hidden then, but it does not always say so. */
let gameUp = false
/** Test hook (LAUNCHME_TEST=1): idle time in ms before attract mode, instead of the setting's minutes. */
let idleTestMs: number | null = null

/** Any input: resets the idle clock; true when it ended attract mode (the input is then used up). */
function userInput(): boolean {
  lastInput = Date.now()
  if (!stopAttract()) return false
  sfx('back')
  return true
}

function attractSlides(): AttractSlide[] {
  const st = states()
  const fr = frames()
  const pool = (snap.library?.games ?? []).filter((g) => consoles.includes(g.console) && art().has(g.id))
  // A fresh random order each time; games with a save-state screenshot show it as the moving backdrop.
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  // Games with a screenshot (save state or "where was I" picture) first: a real scene makes the liveliest backdrop.
  const scene = (id: string) => Number(st.has(id) || fr.has(id))
  pool.sort((a, b) => scene(b.id) - scene(a.id))
  return pool.slice(0, 80).map((g) => {
    const id = encodeURIComponent(g.id)
    return {
      title: g.title,
      sub: [CONSOLE_NAME[g.console], g.year, g.genre && td(g.genre)].filter(Boolean).join(' · '),
      accent: ACCENT[g.console],
      cover: `${media('art', id)}`,
      scene: lastPicture(g)
    }
  })
}

setInterval(() => {
  const setting = snap?.quality.attract ?? '5'
  const limit = idleTestMs ?? (setting === 'off' ? 0 : Number(setting) * 60000)
  // Only over the library on screen: not while a game starts or runs (the window is hidden then), nor on the activation screen.
  if (!limit || gameUp || attractRunning() || whoOpen || document.visibilityState !== 'visible' || !$('launching').hidden || !$('yv').hidden) return
  if (Date.now() - lastInput >= limit) startAttract(attractSlides())
}, 1000)
for (const type of ['mousedown', 'wheel', 'touchstart'] as const) {
  document.addEventListener(type, (e) => {
    if (!userInput()) return
    e.preventDefault()
    e.stopPropagation()
  }, { capture: true, passive: false })
}
// Back from a game (or the window shown again): the idle clock starts over.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') lastInput = Date.now()
  else stopAttract()
})

// ---------- player profiles (U8) ----------
// Each player has their own favorites, history, Continue, collections, stats and SNES/N64 saves and states (the main
// process keeps them apart: profiles.ts). "Who's playing?" opens at start when there is more than one player, and from
// the header chip or Settings → Player; its last tile adds a player (named with the on-screen keyboard).
const MAX_PLAYERS = 8
const profiles = (): Profile[] => snap.profiles?.list ?? []
const activeProfile = (): Profile | undefined => profiles().find((p) => p.id === snap.profiles?.active) ?? profiles()[0]
let whoOpen = false
let whoSel = 0
/** False at start: a player must be chosen. */
let whoCanClose = false

const avatar = (p: Profile) => `<span class="avatar" style="--pc:${esc(p.color)}">${esc((p.name.trim()[0] ?? '?').toUpperCase())}</span>`

function renderPlayerChip(): void {
  const p = activeProfile()
  const chip = $('player')
  chip.hidden = !p || profiles().length < 2
  if (p) chip.innerHTML = `${avatar(p)}<span>${esc(p.name)}</span>`
}

function openWho(canClose: boolean): void {
  sfx('select')
  stopAttract()
  $('detail').hidden = $('settings').hidden = $('filters').hidden = true
  drawer = null
  whoOpen = true
  whoCanClose = canClose
  whoSel = Math.max(0, profiles().findIndex((p) => p.id === snap.profiles?.active))
  renderWho()
  $('who').hidden = false
}

function renderWho(): void {
  const list = profiles()
  const add = list.length < MAX_PLAYERS
  const tiles = list.map((p, i) => `<button class="who-tile${i === whoSel ? ' sel' : ''}${p.id === snap.profiles?.active ? ' cur' : ''}" data-w="${i}">${avatar(p)}<b>${esc(p.name)}</b></button>`).join('')
    + (add ? `<button class="who-tile add${whoSel === list.length ? ' sel' : ''}" data-w="${list.length}"><span class="avatar">+</span><b>${esc(t('who.add'))}</b></button>` : '')
  $('who').innerHTML = `<div class="osk-card who-card"><div class="pick-title">${esc(t('who.title'))}</div><div class="who-row">${tiles}</div>
    <div class="pick-hint"><kbd class="a">A</kbd> ${esc(t('hint.choose'))} <kbd>←</kbd><kbd>→</kbd> ${esc(t('hint.move'))}${whoCanClose ? ` <kbd>B</kbd> ${esc(t('hint.back'))}` : ''}</div></div>`
}

function closeWho(): void {
  whoOpen = false
  $('who').hidden = true
  applySel(false)
}

function whoNav(key: string): void {
  const n = profiles().length + (profiles().length < MAX_PLAYERS ? 1 : 0)
  if (key === 'left' || key === 'up') whoSel = (whoSel - 1 + n) % n
  else if (key === 'right' || key === 'down') whoSel = (whoSel + 1) % n
  else if (key === 'a') return void whoPick(whoSel)
  else if ((key === 'b' || key === 'back' || key === 'guide') && whoCanClose) {
    sfx('back')
    return closeWho()
  } else return
  sfx('move')
  renderWho()
}

async function whoPick(i: number): Promise<void> {
  if (i >= profiles().length) return addPlayer()
  const p = profiles()[i]
  sfx('select')
  if (p.id !== snap.profiles?.active) {
    const r = await api.switchProfile(p.id)
    if (r.error) return status(r.error)
    // Collections differ per player: a filter on one of the last player's would show nothing.
    filters = { ...filters, collection: '' }
    zone = 'grid'
    sel = 0
    await reload()
  }
  closeWho()
  status(t('who.playingAs', { name: p.name }))
}

function addPlayer(): void {
  let name = ''
  openKeyboard({
    get: () => name,
    set: (v) => void (name = v.slice(0, 24)),
    side: () => t('who.nameNew'),
    words: true,
    done: async (n) => {
      if (!n) return
      const r = await api.addProfile(n)
      if (r.error) return status(r.error)
      snap.profiles = { active: r.active, list: r.list }
      whoSel = r.list.findIndex((p) => p.id === r.added)
      renderPlayerChip()
      renderWho()
    }
  })
}

function renamePlayer(): void {
  const p = activeProfile()
  if (!p) return
  let name = p.name
  openKeyboard({
    get: () => name,
    set: (v) => void (name = v.slice(0, 24)),
    side: () => t('who.rename'),
    words: true,
    done: async (n) => {
      if (n && n !== p.name) {
        const r = await api.renameProfile(p.id, n)
        if (r.error) status(r.error)
        else snap.profiles = { active: r.active, list: r.list }
        renderPlayerChip()
      }
      void openSettings(drawerSel)
    }
  })
}

$('player').addEventListener('click', () => openWho(true))
$('who').addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-w]')
  if (t) {
    whoSel = Number(t.dataset.w)
    return void whoPick(whoSel)
  }
  if (e.target === $('who') && whoCanClose) closeWho()
})

// ---------- boot ----------
async function reload(keepSel = false): Promise<void> {
  snap = await api.snapshot()
  applyLanguage()
  renderPlayerChip()
  render(keepSel)
}

async function init(): Promise<void> {
  // The Play transition's card is drawn outside the zoomed body (see launch-card.css).
  document.documentElement.append($('launching'))
  applyScale()
  info = await api.info()
  if (info.test) {
    ;(window as unknown as { launchmeTest: unknown }).launchmeTest = { setIdleMs: (ms: number | null) => void (idleTestMs = ms), attractRunning, reload: () => reload(true), setRunPromptMs: (ms: number) => void (runPromptMinMs = ms), openDetail: (id: string) => { const g = snap.library?.games.find((x) => x.id === id); if (g) openDetail(g) } }
  }
  consoles = info.consoles
  $('tier').textContent = info.tier.name.replace(/^LaunchME\s*/, '').replace(/^\((.*)\)$/, '$1')
  document.title = info.tier.name
  await reload()
  // More than one player: ask who is playing before anything else.
  if (profiles().length > 1) openWho(false)
  void initSounds(snap.quality.uiSounds !== false)
  setMusic(snap.quality.music ?? 'off')
  applyButtonLayout()
  // A controller turned on or off while Settings → Controllers is open: the list follows.
  api.onPadsChanged(() => {
    if (controllersOpen && drawer === 'settings') void openControllers(drawerSel)
  })
  api.onPadNav((key) => {
    fromPad = true
    nav(key)
  })
  api.onLibraryUpdated(async (change) => {
    // An auto-rescan keeps the current place in the library; the first scan of a new library starts at the top.
    await reload(!!change)
    if (!change) return
    const parts = [change.added && tn('lib.added', change.added), change.removed && tn('lib.removed', change.removed)].filter(Boolean)
    status(t('lib.updated', { parts: parts.join(', ') }))
  })
  // Laptops on battery run slower (Windows lowers CPU and GPU clocks): say so, quietly.
  api.onBattery((on) => {
    $('power-note').hidden = !on
  })
  api.onBackupProgress((p) => status(t(p.phase === 'backup' ? 'bk.progressBackup' : 'bk.progressRestore', { n: p.files })))
  api.onIngestProgress((p) => status(p.phase === 'done' ? t('set.upToDate') : t('lib.scanProgress', { i: p.done + 1, n: p.total })))
  api.onGameStarted((s) => {
    gameUp = true
    stopAttract()
    status(t('play.via', { b: s.backend }))
  })
  api.onGameExited(async (s) => {
    gameUp = false
    endTransition()
    const mins = Math.round((Date.now() - s.startedAt) / 60000)
    // The game just played is now first in Continue; select it.
    await reload()
    status(s.code === 0 || s.code === null ? t('play.welcome', { m: mins < 1 ? '<1' : mins }) : t('play.crashed', { c: s.code }))
    // Will it run here? (V5): ask once per game and PC, after a real session.
    const g = snap.library?.games.find((x) => x.id === s.gameId)
    if (g && runOn() && !ratedHere(g) && Date.now() - s.startedAt >= runPromptMinMs && !drawer) openRunPrompt(g)
  })
}

void init()
