// Controls card (V3) drawing, shared by the launch curtain and the Guide overlay: a controller in the player's
// button layout with the buttons this game uses lit, and two legends (left half and right half of the pad) saying
// what each one does in the console's terms. The card's content comes from the main process (controlsCard.ts).
import { t } from '../i18n'

export type Slot = 'face0' | 'face1' | 'face2' | 'face3' | 'lb' | 'rb' | 'lt' | 'rt' | 'back' | 'start' | 'ls' | 'rs' | 'l3' | 'r3' | 'dpad'
export interface ControlsCard {
  title: string
  layout: 'xbox' | 'nintendo'
  buttons: Partial<Record<Slot, string>>
  note?: string
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** Letters printed on the face buttons, by position (0 bottom, 1 right, 2 left, 3 top). */
const FACE_LETTERS = { xbox: ['A', 'B', 'X', 'Y'], nintendo: ['B', 'A', 'Y', 'X'] }
/** Xbox face colours by letter; Nintendo-style pads print them all alike. */
const XBOX_COLOR: Record<string, string> = { A: '#3fb950', B: '#e5534b', X: '#4493f8', Y: '#d29922' }

/** The glyph for a position, as the legend and the drawing show it. */
function glyph(slot: Slot, layout: ControlsCard['layout']): { text: string; color?: string } {
  if (slot.startsWith('face')) {
    const letter = FACE_LETTERS[layout][Number(slot.slice(4))]
    return { text: letter, color: layout === 'xbox' ? XBOX_COLOR[letter] : undefined }
  }
  const nin = layout === 'nintendo'
  const names: Record<string, string> = {
    lb: nin ? 'L' : 'LB', rb: nin ? 'R' : 'RB', lt: nin ? 'ZL' : 'LT', rt: nin ? 'ZR' : 'RT',
    back: nin ? '−' : t('ctl.view'), start: nin ? '+' : t('ctl.menu'), ls: t('ctl.ls'), rs: t('ctl.rs'), l3: t('ctl.l3'), r3: t('ctl.r3'), dpad: t('ctl.dpad')
  }
  return { text: names[slot] }
}

const LEFT: Slot[] = ['lt', 'lb', 'ls', 'l3', 'dpad', 'back']
const RIGHT: Slot[] = ['rt', 'rb', 'face3', 'face2', 'face1', 'face0', 'rs', 'r3', 'start']

function legend(card: ControlsCard, slots: Slot[], side: 'l' | 'r'): string {
  return `<ul class="ctl-legend ${side}">${slots
    .filter((s) => card.buttons[s])
    .map((s) => {
      const g = glyph(s, card.layout)
      const chip = `<span class="ctl-chip${s.startsWith('face') ? ' face' : ''}"${g.color ? ` style="--c:${g.color}"` : ''}>${esc(g.text)}</span>`
      return `<li data-slot="${s}">${chip}<span class="ctl-what">${esc(card.buttons[s]!)}</span></li>`
    })
    .join('')}</ul>`
}

/** The pad itself: lit parts are the ones this game uses. */
function pad(card: ControlsCard): string {
  const on = (s: Slot) => (card.buttons[s] ? ' on' : '')
  const letters = FACE_LETTERS[card.layout]
  const faceAt: [number, number][] = [[300, 128], [328, 100], [272, 100], [300, 72]]
  const faces = faceAt
    .map(([x, y], i) => {
      const s = `face${i}` as Slot
      const color = card.layout === 'xbox' ? XBOX_COLOR[letters[i]] : '#c9ced8'
      return `<g class="p${on(s)}" data-slot="${s}"><circle cx="${x}" cy="${y}" r="15" style="--c:${color}"/><text x="${x}" y="${y + 5}">${letters[i]}</text></g>`
    })
    .join('')
  return `<svg class="ctl-pad" viewBox="0 0 400 250" aria-hidden="true">
    <g class="p${on('lt')}" data-slot="lt"><rect x="70" y="6" width="56" height="20" rx="8"/></g>
    <g class="p${on('rt')}" data-slot="rt"><rect x="274" y="6" width="56" height="20" rx="8"/></g>
    <g class="p${on('lb')}" data-slot="lb"><rect x="62" y="30" width="78" height="14" rx="7"/></g>
    <g class="p${on('rb')}" data-slot="rb"><rect x="260" y="30" width="78" height="14" rx="7"/></g>
    <path class="body" d="M92 48 H308 C352 48 372 74 382 118 C394 172 392 226 356 238 C326 248 300 222 282 196 C270 180 258 174 240 174 H160 C142 174 130 180 118 196 C100 222 74 248 44 238 C8 226 6 172 18 118 C28 74 48 48 92 48 Z"/>
    <g class="p${on('ls') || on('l3')}" data-slot="ls"><circle cx="100" cy="100" r="24"/><circle class="cap" cx="100" cy="100" r="14"/></g>
    <g class="p${on('rs') || on('r3')}" data-slot="rs"><circle cx="246" cy="150" r="24"/><circle class="cap" cx="246" cy="150" r="14"/></g>
    <g class="p${on('dpad')}" data-slot="dpad"><path d="M146 128 h14 v14 h14 v14 h-14 v14 h-14 v-14 h-14 v-14 h14 z"/></g>
    <g class="p${on('back')}" data-slot="back"><rect x="168" y="86" width="22" height="12" rx="6"/></g>
    <g class="p${on('start')}" data-slot="start"><rect x="210" y="86" width="22" height="12" rx="6"/></g>
    ${faces}
  </svg>`
}

export function controlsCardHtml(card: ControlsCard): string {
  return `<div class="ctl-card">
    <div class="ctl-head"><span class="ctl-kicker">${esc(t('ov.controls'))}</span><span class="ctl-title">${esc(card.title)}</span></div>
    <div class="ctl-body">${legend(card, LEFT, 'l')}${pad(card)}${legend(card, RIGHT, 'r')}</div>
    ${card.note ? `<div class="ctl-note">${esc(card.note)}</div>` : ''}
  </div>`
}
