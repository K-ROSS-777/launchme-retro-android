// Translation module shared by the renderer and the main process. One active language per process:
// the renderer sets it from settings at start and when the player changes it in Settings.
import { en } from './en'
import { es, esData } from './es'

export type Lang = 'en' | 'es'
export type Key = keyof typeof en

/** Choices for the Language setting. Each name is written in its own language. */
export const LANGS: readonly (readonly [Lang, string])[] = [
  ['en', 'English'],
  ['es', 'Español']
]

const tables: Record<Lang, Record<Key, string>> = { en, es }
let lang: Lang = 'en'

/** A stored or unknown value as a supported language (anything else is English). */
export const langOf = (v: unknown): Lang => (v === 'es' ? 'es' : 'en')

/** First-run default from a system locale such as "es-419" or "en-US". */
export const langFromLocale = (locale: string): Lang => (locale.toLowerCase().startsWith('es') ? 'es' : 'en')

/** The language after l in LANGS, going forward (dir 1) or back (dir -1), wrapping round. */
export function nextLang(l: Lang, dir: number): Lang {
  const i = LANGS.findIndex(([x]) => x === l)
  return LANGS[(i + (dir < 0 ? -1 : 1) + LANGS.length) % LANGS.length][0]
}

export function setLang(l: Lang): void {
  lang = l
}

export const currentLang = (): Lang => lang

/** BCP 47 tag for dates and numbers in the active language. */
export const locale = (): string => (lang === 'es' ? 'es-419' : 'en-US')

/** Strings another build swaps in (the Android app says "device" where Windows says "PC"): set
 *  globalThis.launchmeText = { en: { key: text }, es: { … } } before the first t() call. */
const override = (key: Key): string | undefined =>
  (globalThis as { launchmeText?: Partial<Record<Lang, Partial<Record<Key, string>>>> }).launchmeText?.[lang]?.[key]

const fill = (s: string, vars?: Record<string, string | number>): string =>
  vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s

/** The string for key in the active language, with {name} placeholders filled from vars. */
export function t(key: Key, vars?: Record<string, string | number>): string {
  return fill(override(key) ?? tables[lang][key] ?? en[key], vars)
}

/** A plural string ("one|other"): the form for n, with {n} and vars filled. */
export function tn(key: Key, n: number, vars?: Record<string, string | number>): string {
  const [one, other = one] = (override(key) ?? tables[lang][key] ?? en[key]).split('|')
  return fill(n === 1 ? one : other, { n, ...vars })
}

/** A choice label that may be a key (translated) or plain text such as "1080p" or a genre (shown as is, or as data). */
export function tl(label: string): string {
  return label in en ? t(label as Key) : td(label)
}

/** A word from library data (genre, widescreen badge) in the active language; unknown words stay as they are. */
export function td(word: string): string {
  return lang === 'es' ? (esData[word] ?? word) : word
}

/** Short month name, 0 = January. */
export const monthShort = (m: number): string => (tables[lang]['months.short'] ?? en['months.short']).split('|')[m]

/**
 * Renderer pages only: fills static HTML text in the active language. data-i18n sets the text, data-i18n-ph the
 * placeholder, data-i18n-aria the aria-label; <html lang> follows too.
 */
export function applyStaticText(root: ParentNode = document): void {
  document.documentElement.lang = lang
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n]')) el.textContent = t(el.dataset.i18n as Key)
  for (const el of root.querySelectorAll<HTMLInputElement>('[data-i18n-ph]')) el.placeholder = t(el.dataset.i18nPh as Key)
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria as Key))
}
