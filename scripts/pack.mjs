// npm run pack — the game pack of LaunchME Retro for Android: its four homebrew SNES games.
//
// Source: homebrew/ (homebrew.json lists each game with its SHA-256; art/ holds the cover screenshots). Writes:
//   android/app/src/free/assets/games/<gameId>.sfc   the ROM, checked against homebrew.json
//   build/public/media/<art|thumb|blur>/<gameId>.jpg   covers (needs ffmpeg)
//   build/public/data/library.json   the library
//   build/public/licenses/NOTICES.txt   THIRD-PARTY-NOTICES.md and every file of licenses/, shown in the app under
//                                       Settings → Licenses
// build/public is Vite's public folder (vite.config.js). Both outputs are rebuilt from scratch on every run and are
// not in Git.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const homebrew = resolve(root, 'homebrew')
const manifest = JSON.parse(readFileSync(join(homebrew, 'homebrew.json'), 'utf8'))

const romDir = join(root, 'android/app/src/free/assets/games')
const pub = join(root, 'build/public')
const kinds = ['art', 'thumb', 'blur']

function fail(msg) {
  console.error(`pack: ${msg}`)
  process.exit(1)
}

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf) {
  let c = 0xffffffff
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8)
  return ((c ^ 0xffffffff) >>> 0).toString(16).toUpperCase().padStart(8, '0')
}

// Check everything before writing anything.
const games = manifest.games
if (games.length !== 4) fail(`homebrew.json lists ${games.length} games; the free edition ships exactly the four SNES ones.`)
const problems = []
const roms = new Map()
for (const g of games) {
  if (g.console !== 'snes') problems.push(`${g.title}: ${g.console} is not in the free edition (SNES only)`)
  const file = join(homebrew, 'games', g.folder, g.file)
  const cover = join(homebrew, 'art', `${g.key}.png`)
  if (!existsSync(file)) problems.push(`${g.title}: ROM missing at ${file}`)
  else {
    const bytes = readFileSync(file)
    if (sha256(bytes) !== g.sha256) problems.push(`${g.title}: SHA-256 does not match homebrew.json`)
    else roms.set(g.key, bytes)
  }
  if (!existsSync(cover)) problems.push(`${g.title}: cover missing at ${cover}`)
}
if (problems.length) fail(`cannot pack:\n  ${problems.join('\n  ')}`)

for (const d of [romDir, pub]) rmSync(d, { recursive: true, force: true })
mkdirSync(romDir, { recursive: true })
mkdirSync(join(pub, 'data'), { recursive: true })
for (const k of kinds) mkdirSync(join(pub, 'media', k), { recursive: true })

const ffmpeg = (inp, out, vf, q) =>
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', inp, '-vf', vf, '-q:v', String(q), '-frames:v', '1', '-update', '1', '-f', 'image2', '-c:v', 'mjpeg', out], { stdio: 'pipe' })

const packed = []
let romBytes = 0
let mediaBytes = 0
for (const g of games) {
  const bytes = roms.get(g.key)
  const rom = `games/${g.gameId}.sfc`
  writeFileSync(join(romDir, `${g.gameId}.sfc`), bytes)
  romBytes += bytes.length

  const cover = join(homebrew, 'art', `${g.key}.png`)
  ffmpeg(cover, join(pub, 'media', 'art', `${g.gameId}.jpg`), "scale='min(1000,iw)':-2", 3)
  ffmpeg(cover, join(pub, 'media', 'thumb', `${g.gameId}.jpg`), "scale='min(480,iw)':-2", 4)
  ffmpeg(cover, join(pub, 'media', 'blur', `${g.gameId}.jpg`), 'scale=10:-2,scale=40:-2', 6)
  for (const k of kinds) mediaBytes += statSync(join(pub, 'media', k, `${g.gameId}.jpg`)).size

  packed.push({
    id: g.gameId,
    console: 'snes',
    path: rom,
    title: g.title,
    region: null,
    year: null,
    genre: null,
    hash: { crc32: crc32(bytes) },
    weight: 'light',
    widescreen: { tier: 'classic', badge: '4:3' }
  })
}
packed.sort((a, b) => a.title.localeCompare(b.title))

const library = {
  consoles: [{ id: 'snes', name: 'Super Nintendo', shortName: 'SNES' }],
  games: packed,
  // Fixed (or SOURCE_DATE_EPOCH), so the same source always builds the same APK.
  generatedAt: new Date(Number(process.env.SOURCE_DATE_EPOCH ?? 0) * 1000).toISOString(),
  art: packed.map((g) => g.id)
}
writeFileSync(join(pub, 'data', 'library.json'), JSON.stringify(library, null, 1))

// Notices and license texts (F3): one text file the Licenses screen shows. Every bundled game's license must be there.
const freeDocs = root
const licenseFiles = readdirSync(join(freeDocs, 'licenses'), { recursive: true }).map(String).filter((f) => f.endsWith('.txt')).sort()
for (const g of games) {
  if (!licenseFiles.some((f) => f.replace(/\\/g, '/') === `homebrew/${g.title} - license.txt`)) fail(`licenses/homebrew/${g.title} - license.txt is missing`)
}
const rule = '='.repeat(78)
/** The notices are Markdown wrapped at 117 columns; the screen wraps text itself, so paragraphs and list items become
 *  one line each, and ** and ` marks go. Headings, their underlines and table rows stay as they are. */
function reflow(md) {
  const out = []
  for (const line of md.replace(/\r\n/g, '\n').split('\n')) {
    const prev = out[out.length - 1]
    const joins = prev && line.trim() && !/^\s*([-|=]|#)/.test(line) && !/^[-=]+$/.test(prev) && !prev.startsWith('|') && !/^\s*$/.test(prev)
    if (joins) out[out.length - 1] = `${prev} ${line.trim()}`
    else out.push(line)
  }
  return out.join('\n').replace(/\*\*/g, '').replace(/`/g, '')
}
const notices = [reflow(readFileSync(join(freeDocs, 'THIRD-PARTY-NOTICES.md'), 'utf8').trim())]
for (const f of licenseFiles) notices.push(`${rule}\nlicenses/${f.replace(/\\/g, '/')}\n${rule}\n\n${readFileSync(join(freeDocs, 'licenses', f), 'utf8').replace(/\r\n/g, '\n').trim()}`)
mkdirSync(join(pub, 'licenses'), { recursive: true })
writeFileSync(join(pub, 'licenses', 'NOTICES.txt'), notices.join('\n\n\n') + '\n')

const kb = (n) => (n / 1024).toFixed(0)
console.log(`Packed ${packed.length} homebrew SNES games for LaunchME Retro: ${packed.map((g) => g.title).join(', ')}`)
console.log(`ROMs ${kb(romBytes)} KB, pictures ${kb(mediaBytes)} KB, notices and ${licenseFiles.length} license files`)
