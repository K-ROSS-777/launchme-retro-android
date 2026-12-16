// Attract mode: after a few idle minutes in the library, a full-screen slideshow of the library: each slide shows a
// game's cover over a slow pan of its last save-state screenshot (or of the blurred cover when there is none), with
// title and console. Any input ends it and the library is exactly as it was (nothing in it changes meanwhile).
// The overlay lives under <html>, outside the zoomed body, like the Play transition.

import { t } from '../i18n'
export interface AttractSlide {
  title: string
  /** Console, year, genre. */
  sub: string
  /** Accent colour of the console. */
  accent: string
  /** Cover image URL. */
  cover: string
  /** Save-state screenshot URL, or null (the blurred cover fills the screen instead). */
  scene: string | null
}

const SLIDE_MS = 8000
const FADE_MS = 1400

let root: HTMLElement | null = null
let timer: number | null = null
let running = false
let slides: AttractSlide[] = []
let next = 0
let front = 0

function build(): HTMLElement {
  const el = document.createElement('section')
  el.className = 'attract'
  el.hidden = true
  el.setAttribute('aria-label', t('aria.attract'))
  const slide = `<div class="at-slide"><div class="at-bg"></div><div class="at-shade"></div>
    <div class="at-main"><img class="at-cover" alt="" /><div class="at-info"><div class="at-con"></div><div class="at-title"></div><div class="at-sub"></div></div></div></div>`
  el.innerHTML = `${slide}${slide}<div class="at-brand"><img src="${(document.querySelector('.logo') as HTMLImageElement | null)?.src ?? ''}" alt="" /><span>Launch<b>ME</b></span></div>
    <div class="at-hint">Press any button</div>`
  document.documentElement.append(el)
  return el
}

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Mean brightness (0–255) of an image, from a 16×9 sample; null when it cannot be read. */
function brightness(img: HTMLImageElement): number | null {
  try {
    const c = document.createElement('canvas')
    c.width = 16
    c.height = 9
    const g = c.getContext('2d', { willReadFrequently: true })!
    g.drawImage(img, 0, 0, 16, 9)
    const d = g.getImageData(0, 0, 16, 9).data
    let sum = 0
    for (let i = 0; i < d.length; i += 4) sum += (d[i] + d[i + 1] + d[i + 2]) / 3
    return sum / (d.length / 4)
  } catch {
    return null
  }
}

/** Loads both images of a slide before it shows, so it never fades in half-decoded. A screenshot that is nearly
 *  black (a state saved on a fade or an intro) is dropped: the blurred cover makes the better backdrop then. */
async function preload(s: AttractSlide): Promise<AttractSlide> {
  const load = async (u: string, cors = false): Promise<HTMLImageElement> => {
    const img = new Image()
    // CORS mode, so the canvas in brightness() may read the pixels (the protocol allows it for screenshots).
    if (cors) img.crossOrigin = 'anonymous'
    img.src = u
    await img.decode().catch(() => undefined)
    return img
  }
  const [, scene] = await Promise.all([load(s.cover), s.scene ? load(s.scene, true) : null])
  if (scene && (!scene.naturalWidth || (brightness(scene) ?? 255) < 24)) return { ...s, scene: null }
  return s
}

function fill(el: HTMLElement, s: AttractSlide): void {
  const bg = el.querySelector<HTMLElement>('.at-bg')!
  bg.style.backgroundImage = `url('${s.scene ?? s.cover}')`
  bg.classList.toggle('blurred', !s.scene)
  el.querySelector<HTMLImageElement>('.at-cover')!.src = s.cover
  el.querySelector<HTMLElement>('.at-con')!.textContent = s.sub.split(' · ')[0]
  el.querySelector<HTMLElement>('.at-con')!.style.color = s.accent
  el.querySelector<HTMLElement>('.at-title')!.textContent = s.title
  el.querySelector<HTMLElement>('.at-sub')!.textContent = s.sub.split(' · ').slice(1).join(' · ')
  if (reducedMotion()) return
  // Ken Burns: a slow zoom and drift in a random direction over the slide's whole time on screen.
  const dx = (Math.random() - 0.5) * 6
  const dy = (Math.random() - 0.5) * 4
  bg.animate([{ transform: `scale(1.08) translate(${dx}%, ${dy}%)` }, { transform: `scale(1.2) translate(${-dx}%, ${-dy}%)` }], { duration: SLIDE_MS + FADE_MS * 2, easing: 'linear', fill: 'forwards' })
  el.querySelector<HTMLElement>('.at-main')!.animate([{ transform: 'translateY(12px)' }, { transform: 'translateY(-12px)' }], { duration: SLIDE_MS + FADE_MS * 2, easing: 'ease-in-out', fill: 'forwards' })
}

async function advance(): Promise<void> {
  if (!running || !root) return
  const s = await preload(slides[next++ % slides.length])
  if (!running) return
  const layers = root.querySelectorAll<HTMLElement>('.at-slide')
  const incoming = layers[1 - front]
  fill(incoming, s)
  incoming.classList.add('on')
  layers[front].classList.remove('on')
  front = 1 - front
  timer = window.setTimeout(() => void advance(), SLIDE_MS)
}

/** Starts the slideshow with these slides (shuffled by the caller); does nothing without slides. */
export function startAttract(list: AttractSlide[]): void {
  if (running || !list.length) return
  root ??= build()
  slides = list
  next = 0
  running = true
  root.querySelectorAll('.at-slide').forEach((l) => l.classList.remove('on'))
  root.hidden = false
  root.getBoundingClientRect()
  root.classList.add('shown')
  void advance()
}

/** Ends the slideshow; true when it was running (the input that ended it is then used up). */
export function stopAttract(): boolean {
  if (!running || !root) return false
  running = false
  if (timer !== null) clearTimeout(timer)
  timer = null
  const el = root
  el.classList.remove('shown')
  // Fade out, then drop the images so nothing keeps decoding in the background.
  setTimeout(() => {
    if (running) return
    el.hidden = true
    el.querySelectorAll<HTMLElement>('.at-bg').forEach((b) => (b.style.backgroundImage = ''))
  }, 400)
  return true
}

export const attractRunning = (): boolean => running
