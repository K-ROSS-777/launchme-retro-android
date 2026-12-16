// npm run dist — the release APK of LaunchME Retro for Android.
//  1. checks the game pack is in place (npm run pack writes it)
//  2. builds the launcher (Vite), syncs it into the Android project (Capacitor), runs gradlew assembleFreeRelease
//  3. checks the signature with apksigner (the key is read by android/app/build.gradle, see BUILDING.md)
//  4. copies the APK to release/LaunchME-Retro-Android-<version>.apk and writes its SHA-256 next to it
// --unsigned lets an unsigned APK through (a test of the build only; Android does not install it).
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const android = join(root, 'android')
const allowUnsigned = process.argv.includes('--unsigned')
const win = process.platform === 'win32'
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

function fail(msg) {
  console.error(`\ndist: ${msg}`)
  process.exit(1)
}

function run(cmd, args, cwd) {
  console.log(`\n> ${cmd} ${args.join(' ')}`)
  const r = win
    ? spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${[cmd, ...args].join(' ')}"`], { cwd, stdio: 'inherit', windowsVerbatimArguments: true })
    : spawnSync(cmd, args, { cwd, stdio: 'inherit' })
  if (r.status !== 0) fail(`${cmd} failed (exit ${r.status})`)
}

// 1. game pack
const libFile = join(root, 'build', 'public', 'data', 'library.json')
if (!existsSync(libFile)) fail('build/public/data/library.json is missing. Run "npm run pack" first.')
const lib = JSON.parse(readFileSync(libFile, 'utf8'))
const assets = join(android, 'app', 'src', 'free', 'assets')
const missing = lib.games.filter((g) => !existsSync(join(assets, g.path)))
if (missing.length) fail(`${missing.length} game files are missing from the APK assets. Run "npm run pack" first.`)
console.log(`Game pack: ${lib.games.length} games`)

// 2. build
run('npm', ['run', 'build'], root)
run('npx', ['cap', 'sync', 'android'], root)
const out = join(android, 'app', 'build', 'outputs', 'apk', 'free', 'release')
const signed = join(out, 'app-free-release.apk')
const unsigned = join(out, 'app-free-release-unsigned.apk')
// Remove the last APK first: Gradle then always packages a new one.
for (const f of [signed, unsigned]) rmSync(f, { force: true })
run(win ? `"${join(android, 'gradlew.bat')}"` : './gradlew', ['assembleFreeRelease'], android)
let apk
if (existsSync(signed)) apk = signed
else if (existsSync(unsigned)) {
  if (!allowUnsigned) fail('the APK is unsigned: no release key found (see BUILDING.md), or pass --unsigned for a build test.')
  apk = unsigned
} else fail(`no new APK in ${out}`)

// 3. signature
if (apk === signed) {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT ||
    (readFileSync(join(android, 'local.properties'), 'utf8').match(/^sdk\.dir=(.*)$/m)?.[1] ?? '').replace(/\\\\/g, '\\').replace(/\\:/g, ':')
  const tools = join(sdk, 'build-tools')
  const newest = readdirSync(tools).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).pop()
  run(`"${join(tools, newest, win ? 'apksigner.bat' : 'apksigner')}"`, ['verify', '--print-certs', `"${apk}"`], root)
}

// 4. copy, size, SHA-256
const name = `LaunchME-Retro-Android-${version}${apk === unsigned ? '-unsigned' : ''}.apk`
const dest = join(root, 'release', name)
mkdirSync(dirname(dest), { recursive: true })
copyFileSync(apk, dest)
const sha = createHash('sha256').update(readFileSync(dest)).digest('hex')
writeFileSync(`${dest}.sha256`, `${sha}  ${name}\n`)
console.log(`\nRelease APK: ${dest}\nVersion ${version} · ${(statSync(dest).size / 1e6).toFixed(1)} MB\nSHA-256 ${sha}`)
