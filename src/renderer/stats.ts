// Play stats ("year in review"): totals, hours per console, most played and hours per month, for one year or all time.
// Per-session detail comes from data/sessions.jsonl (kept since 2026-11-30); all-time totals also count earlier play
// from history.json. Sessions under 10 s are starts that failed or were cancelled and do not count.
//
// Colours (validated with the dataviz skill's validator on the app's dark surface, adjacent pairs): consoles keep one
// fixed slot each, in console order, so a console has the same colour in every view and tier; hours per month is a
// single series in one blue.

import { media } from './media'
import { locale, monthShort, t, tn } from '../i18n'

export interface SessionLine { id: string; console: string; start: number; seconds: number }
export interface StatsInput {
  sessions: SessionLine[]
  history: Record<string, { lastPlayed: number; playSeconds: number; plays: number }>
  games: Map<string, { title: string; console: string }>
  /** Consoles of this app. */
  consoles: string[]
  hasArt: (id: string) => boolean
}
export type Period = 'all' | number

const MIN_SESSION = 10
/** Chart consoles in fixed order; Switch recompilations count as Switch. */
const CHART_CONSOLES: [string, string, string][] = [
  ['snes', 'Super Nintendo', '#3987e5'],
  ['n64', 'Nintendo 64', '#d95926'],
  ['wii', 'Wii', '#199e70'],
  ['switch', 'Nintendo Switch', '#c98500'],
  ['switch2', 'Nintendo Switch 2', '#d55181']
]
const MONTH_BAR = '#3987e5'
const group = (c: string) => (c === 'switchrecomp' ? 'switch' : c)

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** 42 min, 3.4 h, 128 h. */
export function hours(sec: number): string {
  if (sec < 3600) return `${Math.max(sec > 0 ? 1 : 0, Math.round(sec / 60))} min`
  const h = sec / 3600
  return `${h < 100 ? h.toFixed(1) : Math.round(h)} h`
}
/** 2 h 05 min, 48 min. */
const duration = (sec: number) => (sec < 3600 ? `${Math.round(sec / 60)} min` : `${Math.floor(sec / 3600)} h ${String(Math.round((sec % 3600) / 60)).padStart(2, '0')} min`)
const dayKey = (t: number) => {
  const d = new Date(t)
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000
}

/** Years that have sessions, newest first. */
export function periods(sessions: SessionLine[]): Period[] {
  const years = [...new Set(sessions.filter((s) => s.seconds >= MIN_SESSION).map((s) => new Date(s.start).getFullYear()))].sort((a, b) => b - a)
  return ['all', ...years]
}

export interface Summary {
  total: number
  sessions: number
  games: number
  longest: SessionLine | null
  streak: number
  perConsole: { id: string; name: string; color: string; seconds: number }[]
  top: { id: string; seconds: number; plays: number }[]
  months: { label: string; seconds: number; sessions: number }[]
  monthsTitle: string
  note: string
}

export function summarize(input: StatsInput, period: Period): Summary {
  const all = input.sessions.filter((s) => s.seconds >= MIN_SESSION)
  const ss = period === 'all' ? all : all.filter((s) => new Date(s.start).getFullYear() === period)
  // Per game: all time from history (it has the play from before the session log); a year from its sessions.
  const perGame = new Map<string, { seconds: number; plays: number }>()
  if (period === 'all') {
    for (const [id, h] of Object.entries(input.history)) if (h.playSeconds > 0 && input.games.has(id)) perGame.set(id, { seconds: h.playSeconds, plays: h.plays })
  } else {
    for (const s of ss) {
      const e = perGame.get(s.id) ?? { seconds: 0, plays: 0 }
      e.seconds += s.seconds
      e.plays++
      perGame.set(s.id, e)
    }
  }
  const total = [...perGame.values()].reduce((a, e) => a + e.seconds, 0)
  const longest = ss.reduce<SessionLine | null>((best, s) => (!best || s.seconds > best.seconds ? s : best), null)
  // Longest run of days in a row with play.
  const days = [...new Set(ss.map((s) => dayKey(s.start)))].sort((a, b) => a - b)
  let streak = days.length ? 1 : 0
  for (let i = 1, run = 1; i < days.length; i++) {
    run = days[i] === days[i - 1] + 1 ? run + 1 : 1
    streak = Math.max(streak, run)
  }
  const present = new Set(input.consoles.map(group))
  const perConsole = CHART_CONSOLES.filter(([id]) => present.has(id)).map(([id, name, color]) => ({
    id,
    name,
    color,
    seconds: [...perGame].filter(([g]) => group(input.games.get(g)?.console ?? '') === id).reduce((a, [, e]) => a + e.seconds, 0)
  }))
  const top = [...perGame].map(([id, e]) => ({ id, ...e })).sort((a, b) => b.seconds - a.seconds).slice(0, 5)
  // Months: the year's twelve, or (all time) the last twelve up to this month.
  const now = new Date()
  const slots =
    period === 'all'
      ? Array.from({ length: 12 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - 11 + i, 1))
      : Array.from({ length: 12 }, (_, i) => new Date(period, i, 1))
  const months = slots.map((d) => {
    const inMonth = ss.filter((s) => {
      const t = new Date(s.start)
      return t.getFullYear() === d.getFullYear() && t.getMonth() === d.getMonth()
    })
    return { label: monthShort(d.getMonth()) + (period === 'all' && d.getMonth() === 0 ? ` ${d.getFullYear()}` : ''), seconds: inMonth.reduce((a, s) => a + s.seconds, 0), sessions: inMonth.length }
  })
  const logged = all.reduce((a, s) => a + s.seconds, 0)
  const since = all.length ? new Date(Math.min(...all.map((s) => s.start))).toLocaleDateString(locale()) : null
  const note =
    period !== 'all' || total - logged < 60
      ? ''
      : since
        ? t('st.noteSince', { since })
        : t('st.noteNext')
  return {
    total,
    sessions: period === 'all' ? [...perGame.values()].reduce((a, e) => a + e.plays, 0) : ss.length,
    games: perGame.size,
    longest,
    streak,
    perConsole,
    top,
    months,
    monthsTitle: period === 'all' ? t('st.monthsAll') : t('st.monthsYear', { p: period }),
    note
  }
}

export function renderStats(input: StatsInput, period: Period, list: Period[]): string {
  const s = summarize(input, period)
  const title = (id: string) => input.games.get(id)?.title ?? id
  const chips = list.map((p) => `<span class="st-chip${p === period ? ' on' : ''}" data-p="${p}" role="button">${p === 'all' ? esc(t('st.allTime')) : p}</span>`).join('')
  const head = `<header class="st-head"><div><div class="st-kicker">LaunchME</div><h2>${esc(period === 'all' ? t('st.headAll') : t('st.headYear', { p: period }))}</h2></div>
    <div class="st-periods">${chips}</div></header>`
  if (!s.total) {
    return `${head}<div class="st-empty">${esc(period === 'all' ? t('st.nothingYet') : t('st.nothingIn', { p: period }))}</div>${foot()}`
  }
  const tile = (value: string, label: string, sub = '') => `<div class="st-tile"><b>${esc(value)}</b><span>${esc(label)}</span>${sub ? `<i>${esc(sub)}</i>` : ''}</div>`
  const tiles = [
    tile(hours(s.total), t('st.played')),
    tile(String(s.sessions), tn('st.sessions', s.sessions)),
    tile(String(s.games), tn('st.games', s.games)),
    s.longest ? tile(duration(s.longest.seconds), t('st.longest'), title(s.longest.id)) : '',
    s.streak ? tile(tn('st.days', s.streak), t('st.streak'), t('st.streakSub')) : ''
  ].join('')
  // Hours per console: thin bars from the left, every bar labelled with its console and value (no legend needed).
  const maxC = Math.max(...s.perConsole.map((c) => c.seconds), 1)
  const consoles = s.perConsole
    .map(
      (c) => `<div class="st-row"><span class="st-name">${esc(c.name)}</span><span class="st-track">${c.seconds ? `<span class="st-bar" style="width:${Math.max(1.5, (c.seconds / maxC) * 100)}%;background:${c.color}"></span>` : ''}</span><span class="st-val">${c.seconds ? hours(c.seconds) : '—'}</span></div>`
    )
    .join('')
  const top = s.top
    .map(
      (g, i) => `<div class="st-game"><span class="st-rank">${i + 1}</span>${input.hasArt(g.id) ? `<img src="${media('thumb', encodeURIComponent(g.id))}" alt="" />` : '<span class="st-noart"></span>'}
      <span class="st-gt">${esc(title(g.id))}</span><span class="st-gv">${hours(g.seconds)}<small>${esc(tn('st.nSessions', g.plays))}</small></span></div>`
    )
    .join('')
  // Hours per month: one series, one colour; only the busiest month carries a value label, every column has a tooltip.
  const maxM = Math.max(...s.months.map((m) => m.seconds))
  const peak = s.months.findIndex((m) => m.seconds === maxM && maxM > 0)
  const months = s.months
    .map(
      (m, i) => `<div class="st-col" aria-label="${esc(m.label)}: ${m.seconds ? hours(m.seconds) : esc(t('st.noPlay'))}">
        <span class="st-tip">${esc(m.label)} · ${m.seconds ? `${hours(m.seconds)} · ${esc(tn('st.nSessions', m.sessions))}` : esc(t('st.noPlay'))}</span>
        <span class="st-colbar-wrap">${i === peak ? `<span class="st-peak">${hours(m.seconds)}</span>` : ''}${m.seconds ? `<span class="st-colbar" style="height:${Math.max(2, (m.seconds / (maxM || 1)) * 100)}%;background:${MONTH_BAR}"></span>` : ''}</span>
        <span class="st-ml">${esc(m.label)}</span></div>`
    )
    .join('')
  return `${head}<div class="st-tiles">${tiles}</div>
    <div class="st-grid">
      <section class="st-card"><h3>${esc(t('st.perConsole'))}</h3>${consoles}</section>
      <section class="st-card"><h3>${esc(t('st.mostPlayed'))}</h3>${top}</section>
    </div>
    <section class="st-card"><h3>${esc(s.monthsTitle)}</h3><div class="st-months">${months}</div></section>
    ${s.note ? `<p class="st-note">${esc(s.note)}</p>` : ''}${foot()}`
}

const foot = () => `<div class="pick-hint st-hint"><kbd>LB</kbd><kbd>RB</kbd> ${esc(t('hint.year'))} <kbd>Y</kbd> ${esc(t('hint.makeVideo'))} <kbd>B</kbd> ${esc(t('hint.close'))}</div>`
