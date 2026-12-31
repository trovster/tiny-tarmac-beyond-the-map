const FONT = 'font-family="Barlow, sans-serif" font-weight="900" font-style="italic"'
/** A waving chequered flag, 5 squares by 3: `at` is a point on the cloth, from 0 to 1 each way. */
const at = (u: number, v: number) => `${(-17 + 122 * u - 9 * v).toFixed(1)} ${(46 + 72 * v - 8 * Math.sin(2 * Math.PI * u)).toFixed(1)}`
const cloth = (u0: number, u1: number, v0: number, v1: number) => {
  const across = Array.from({ length: 9 }, (_, i) => u0 + (u1 - u0) * i / 8)
  return `M${[...across.map(u => at(u, v0)), ...across.reverse().map(u => at(u, v1))].join('L')}z`
}
const SQUARES = Array.from({ length: 15 }, (_, i) => [i % 5, Math.floor(i / 5)]).filter(([x, y]) => (x + y) % 2 === 0).map(([x, y]) => cloth(x / 5, (x + 1) / 5, y / 3, (y + 1) / 3)).join('')
const POLE = 'M-35 168L-16 42'
/** The Flat Out flag, the same on every game in the series. */
export const FLAG = `<path d="${POLE}" stroke="#1d1e23" stroke-width="18" stroke-linecap="round"/><path d="${POLE}" stroke="#7b8594" stroke-width="7" stroke-linecap="round"/>
    <path fill="#fff" d="${cloth(0, 1, 0, 1)}"/><path fill="#1d1e23" d="${SQUARES}"/><path fill="none" stroke="#1d1e23" stroke-width="7" stroke-linejoin="round" d="${cloth(0, 1, 0, 1)}"/>`
/** The app icon: a desert pickup coming over the top of a dune, about 260 × 200 from the origin. */
const BODY = 'M4 140V98q0-10 11-10h62l24-34q6-8 16-8h40q10 0 16 8l22 32 42 7q20 4 20 20v27z', DUNE = 'M-24 216q30-32 92-34 60-2 96 8 46 13 96 7 13 6 14 19z'
const wheel = (x: number) => `<circle cx="${x}" cy="148" r="37" fill="#2f3138"/><circle cx="${x}" cy="148" r="15" fill="#fff6e4"/>`
const DUST = [[-22, 160, 20], [-2, 178, 15], [-28, 130, 11]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')
/** The pickup on its own, without the flag or the ground, and the white border that goes behind it: for the icon and the logo. */
const CAR = `
    <path fill="#ff9447" d="${BODY}"/><path fill="#26272d" stroke-width="6" d="M10 74h54v14H10z"/><circle cx="26" cy="64" r="16" fill="#2f3138" stroke-width="6"/>
    <path fill="#9fd0d8" stroke-width="7" d="M94 86l18-25h20v25zM142 61h12q6 0 10 5l14 20h-36z"/>
    <path fill="#fff6e4" stroke="none" d="M8 108h238v14H8z"/>
    <circle cx="247" cy="106" r="12" fill="#ffe08a" stroke-width="6"/>${wheel(56)}${wheel(200)}`
const OUTLINE = `<path d="${BODY}"/><circle cx="56" cy="148" r="37"/><circle cx="200" cy="148" r="37"/>`
export const ICON = `
  <g fill="#fff" stroke="#fff" stroke-width="26" stroke-linejoin="round"><path d="${DUNE}"/>${DUST}<g transform="rotate(-7 130 158)">${OUTLINE}</g><path transform="translate(120 -26) scale(1.02)" d="${cloth(0, 1, 0, 1)}"/><path stroke-linecap="round" d="M87 20l20 60"/></g>
  <g transform="translate(120 -26) scale(1.02)">${FLAG}</g>
  <g stroke="#1d1e23" stroke-width="8" stroke-linejoin="round">
    <path fill="#e9b968" d="${DUNE}"/>
    <g transform="rotate(-7 130 158)">${CAR}</g>
    <g fill="#f3dcae" stroke-width="7">${DUST}</g>
  </g>`
/** Where they stand on the logo: the flag is in the same place on every Flat Out game, and stays inside the end of the slab under it. */
const CAR_AT = 'translate(538 6) scale(1.03)', FLAG_AT = 'translate(860 34) scale(.95)'
/** The tagline, and again with a narrower outline: the wide one alone leaves see-through specks inside letters like o. */
const outlined = (text: string) => text + text.replace('stroke-width="14"', 'stroke-width="7"')
/** The title lockup: Tiny Tarmac's road-sign slabs with the car and the Flat Out flag, and a plate for the game's name. */
export const LOGO = `<svg class="logo-art" viewBox="0 -4 1000 604" role="img" aria-label="Tiny Tarmac: Beyond the Map">
  <g transform="rotate(-3 500 300)">
    <g fill="#fff" stroke="#fff" stroke-width="34" stroke-linejoin="round"><path d="M78 66h432l-22 146H56zM52 200h922l-34 224H18z"/><g transform="${FLAG_AT}"><path d="${cloth(0, 1, 0, 1)}"/><path d="${POLE}" stroke-width="50" stroke-linecap="round"/></g><g transform="${CAR_AT}">${OUTLINE}<path d="M10 74h54v14H10z"/><circle cx="26" cy="64" r="16"/><path d="M56 111h144v24h64v50H56z"/></g><path d="M196 414h610l-14 102H182z"/></g>
    <path fill="#26272d" d="M78 66h432l-22 146H56zM52 200h922l-34 224H18z"/>
    <path fill="#34353d" d="M66 372h880l-8 52H18l4-24z"/>
    <g fill="#f3ead6"><path d="M66 387h70l-2 12H64zM186 387h70l-2 12h-70zM306 387h70l-2 12h-70zM426 387h70l-2 12h-70zM546 387h70l-2 12h-70zM666 387h70l-2 12h-70zM786 387h70l-2 12h-70z"/></g>
    <g ${FONT}>
      <text x="92" y="190" font-size="156" fill="#ffbe3d" textLength="372" lengthAdjust="spacingAndGlyphs">TINY</text>
      <text x="58" y="364" font-size="216" fill="#fff" textLength="872" lengthAdjust="spacingAndGlyphs">TARMAC</text>
    </g>
    <g transform="${FLAG_AT}">${FLAG}</g>
    <g transform="${CAR_AT}"><g stroke="#1d1e23" stroke-width="8" stroke-linejoin="round">${CAR}</g></g>
    <path fill="#ff9447" stroke="#26272d" stroke-width="10" stroke-linejoin="round" d="M196 416h610l-14 100H182z"/>
    <text x="494" y="497" text-anchor="middle" ${FONT} font-size="90" fill="#26272d" textLength="490" lengthAdjust="spacingAndGlyphs">BEYOND THE MAP</text>
    ${outlined(`<text x="494" y="578" text-anchor="middle" ${FONT} font-size="44" fill="#fff6e4" stroke="#26272d" stroke-width="14" stroke-linejoin="round" paint-order="stroke">The road ends. Keep going.</text>`)}
  </g></svg>`
