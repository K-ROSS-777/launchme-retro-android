// Free edition (LaunchME Retro for Android) only: its About text and the Licenses screen (plan.md F3).
// The notices and license texts are packed by scripts/free-pack.mjs into build/free-public/licenses/NOTICES.txt
// (free/THIRD-PARTY-NOTICES.md followed by every file of free/licenses).
import { closeNotice, esc, showNotice } from './hwcheck'

const REPO = 'https://github.com/K-ROSS-777/launchme-retro-android'

/** Overrides for the shared renderer's About text (Settings → About LaunchME), in both languages. */
export const FREE_TEXT = {
  en: {
    'about.noteHtml':
      '<p class="note">LaunchME is free and will never be sold.</p>' +
      '<p class="note">LaunchME is an independent game library organizer and launcher. No commercial games, copyrighted ROMs, or proprietary console BIOS files are included with this software.</p>' +
      '<p class="note">It plays Super Nintendo games with the bsnes core through LibretroDroid, and is built with RadialGamePad, Capacitor, Android Jetpack and Kotlin. It includes four homebrew games by undisbeliever and Luciano C. Siqueira. Each keeps its own license: see Settings → Licenses.</p>' +
      `<p class="note">LaunchME Retro for Android is free software under the GNU General Public License v3.0. Its source: ${REPO}</p>` +
      '<p class="note">Nintendo, Super Nintendo and SNES are trademarks of Nintendo. LaunchME is not made, endorsed or sponsored by Nintendo.</p>'
  },
  es: {
    'about.noteHtml':
      '<p class="note">LaunchME es gratuito y nunca se venderá.</p>' +
      '<p class="note">LaunchME es un organizador y lanzador independiente de bibliotecas de juegos. Este software no incluye juegos comerciales, ROM con derechos de autor ni archivos BIOS propietarios de consolas.</p>' +
      '<p class="note">Juega los juegos de Super Nintendo con el núcleo bsnes a través de LibretroDroid, y está hecho con RadialGamePad, Capacitor, Android Jetpack y Kotlin. Incluye cuatro juegos homebrew de undisbeliever y Luciano C. Siqueira. Cada uno conserva su propia licencia: ver Ajustes → Licencias.</p>' +
      `<p class="note">LaunchME Retro para Android es software libre bajo la Licencia Pública General de GNU v3.0. Su código fuente: ${REPO}</p>` +
      '<p class="note">Nintendo, Super Nintendo y SNES son marcas comerciales de Nintendo. LaunchME no está hecho, respaldado ni patrocinado por Nintendo.</p>'
  }
}

/** Settings → Licenses: the notices and every license text, scrollable by touch or with the controller's up/down. */
export async function openLicenses(lang: 'en' | 'es'): Promise<void> {
  const es = lang === 'es'
  let text: string
  try {
    const r = await fetch('./licenses/NOTICES.txt')
    if (!r.ok) throw new Error(String(r.status))
    text = await r.text()
  } catch {
    text = es ? `No se encontraron las licencias. Están en ${REPO}` : `The licenses were not found. They are at ${REPO}`
  }
  const intro = es
    ? 'Los textos están en inglés, como los publican sus autores.'
    : 'The texts are in English, as their authors publish them.'
  showNotice(
    `<h2>${es ? 'Licencias' : 'Licenses'}</h2><p class="hw-dim">${esc(intro)}</p>` +
      `<div class="hw-scroll" tabindex="-1" style="white-space:pre-wrap;text-align:left;font:13px/1.45 ui-monospace,Consolas,monospace;max-height:58vh;overflow:auto;padding:12px;border-radius:10px;background:rgba(255,255,255,.04)">${esc(text)}</div>`,
    [{ label: es ? 'Cerrar' : 'Close', primary: true, run: closeNotice }]
  )
}
