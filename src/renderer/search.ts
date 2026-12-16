// Library search: forgiving matching for typing with a controller.
//   smw → Super Mario World, oot → Legend of Zelda, The - Ocarina of Time, mk64 → Mario Kart 64 (initials)
//   street fighter 2 → Street Fighter II (roman numerals II–IX count as numbers; X stays a letter: Mega Man X)
//   zelad → Zelda (one typo per word of 4+ letters), kart mario → Mario Kart (any word order)
// Titles are No-Intro style ("Legend of Zelda, The - Ocarina of Time"): each " - " or ":" part is also matched on
// its own, and a ", The" / ", A" inside a part is dropped.

/** Score of a title for a query: higher is a better match, 0 is no match. */
export type Scorer = (title: string) => number

const ROMAN: Record<string, string> = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9' }
const ARTICLES = new Set(['the', 'a', 'an'])

/** Lower case, accents and punctuation removed, roman numerals as digits (unless `roman` is false): a list of words. */
function words(s: string, roman = true): string[] {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/'/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((w) => (roman ? (ROMAN[w] ?? w) : w))
}

/** Initials of a word list; a number counts whole (Mario Kart 64 → mk64). */
const initials = (ws: string[]) => ws.map((w) => (/^\d+$/.test(w) ? w : w[0])).join('')

interface Prepared {
  /** All words, title order. */
  all: string[]
  joined: string
  /** Initials of the whole title and of each part, with and without a leading article. */
  acronyms: string[]
}

const cache = new Map<string, Prepared>()

function prepare(title: string): Prepared {
  const hit = cache.get(title)
  if (hit) return hit
  const parts = title
    .split(/\s+-\s+|:\s*/)
    .map((p) => words(p.replace(/,\s*(the|a|an)\b/i, '')))
    .filter((p) => p.length)
  const all = parts.flat()
  const acronyms = new Set<string>()
  for (const ws of [all, ...parts]) {
    acronyms.add(initials(ws))
    if (ws.length > 1 && ARTICLES.has(ws[0])) acronyms.add(initials(ws.slice(1)))
  }
  // Later parts joined (Legend of Zelda - A Link to the Past: "alttp" and "lttp" both name the subtitle).
  for (let i = 1; i < parts.length; i++) {
    const rest = parts.slice(i).flat()
    acronyms.add(initials(rest))
    if (ARTICLES.has(rest[0]) && rest.length > 1) acronyms.add(initials(rest.slice(1)))
  }
  const p = { all, joined: all.join(' '), acronyms: [...acronyms].filter((a) => a.length >= 2) }
  cache.set(title, p)
  return p
}

/** Damerau-Levenshtein distance capped at 2 (anything further is 2). */
function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 1) return 2
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return Math.min(2, d[a.length][b.length])
}

/** How one query word meets one title word: 3 whole word, 2 start of the word, 1 one typo, 0 not at all. */
function wordMatch(q: string, w: string, last: boolean): number {
  if (q === w) return 3
  // The word being typed may be unfinished; a finished one must be the whole word or its start.
  if (w.startsWith(q)) return last || q.length >= 3 ? 2 : 0
  if (q.length >= 4 && (distance(q, w) <= 1 || (last && distance(q, w.slice(0, q.length)) <= 1))) return 1
  return 0
}

/**
 * A scorer for `query`, or null when the query is empty (no search). A query word that looks like a roman numeral is
 * tried both ways: "ii" as 2, and "v" as typed (the start of "vampire").
 */
export function scorer(query: string): Scorer | null {
  const roman = words(query)
  if (!roman.length) return null
  const asTyped = words(query, false)
  const a = scoreWords(roman)
  if (asTyped.join(' ') === roman.join(' ')) return a
  const b = scoreWords(asTyped)
  return (title) => Math.max(a(title), b(title))
}

function scoreWords(qw: string[]): Scorer {
  const qj = qw.join(' ')
  const compact = qw.join('')
  return (title) => {
    const t = prepare(title)
    if (t.joined === qj) return 1000
    if (t.joined.startsWith(qj)) return 900
    // Query at the start of a later word ("ocarina of" in "legend of zelda ocarina of time").
    if ((' ' + t.joined).includes(' ' + qj)) return 800
    if (qw.length === 1 || /^[a-z]+\d*$/.test(compact)) {
      if (t.acronyms.includes(compact)) return 750
      if (compact.length >= 3 && t.acronyms.some((a) => a.startsWith(compact))) return 650
    }
    if (t.joined.includes(qj)) return 600
    // Every query word somewhere in the title, any order; the score drops with typos.
    let total = 0
    for (let i = 0; i < qw.length; i++) {
      let best = 0
      for (const w of t.all) best = Math.max(best, wordMatch(qw[i], w, i === qw.length - 1))
      if (!best) return 0
      total += best
    }
    return 100 + Math.round((total / (3 * qw.length)) * 400)
  }
}
