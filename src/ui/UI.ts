import { CARS, PAINTS } from '../game/Car'
import type { Control, Input } from '../game/Input'
import { MANNERS, ordinal } from '../game/Race'
import type { Race } from '../game/Race'
import { loadBest, loadChoice, PODIUM, saveChoice, unlocked } from '../game/Storage'
import type { Spot } from '../game/Stage'
import { STAGES } from '../game/Stages'
import type { StageDef, XZ } from '../game/Stages'
import { digits } from '../roundel'
import { LETTERS } from '../world/World'
import { icons } from './icons'
import { LOGO } from './logo'

export const clock = (s: number) => { const t = Math.floor(s * 100 + 1e-6); return `${Math.floor(t / 6000)}:${String(Math.floor(t / 100) % 60).padStart(2, '0')}.${String(t % 100).padStart(2, '0')}` }
const IDS = STAGES.map(t => t.id)
/** ?unlock opens every stage. Never saved. */
export const open = (i: number, cheat = true) => cheat && new URLSearchParams(location.search).has('unlock') || unlocked(IDS, i)
export interface Choice { stage: number; manners: number; car: number }
export interface Actions { start(): void; next(): void; resume(): void; restart(): void; menu(): void; pause(): void; mute(): void; garage(): void; choose(what: keyof Choice | 'look'): void; turn(by: number): void }

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0')
const starRow = (stars: boolean[]) => `<span class="stars" aria-label="${stars.filter(Boolean).length} of 3 stars">${stars.map(s => `<i class="${s ? 'on' : ''}">${icons.star}</i>`).join('')}</span>`
const pad = (control: Control, label: string, icon: string, text = '') => `<button class="pad ${control}" data-control="${control}" aria-label="${label}">${icon}${text && `<span>${text}</span>`}</button>`
/** A stage as a paper map. Whoever drew it stopped at the edge of the paper. `letters` marks what to look for. */
function chart(def: StageDef, letters = false, extra = '') {
  const line = (p: XZ[]) => p.map(([x, z], i) => `${i ? 'L' : 'M'}${x} ${z}`).join(''), [sx, sz, turn] = def.start, [fx, fz] = def.finish
  const hills = [...(def.hills ?? []).flatMap(([x, z, r]) => [1, 0.72, 0.46, 0.22].map(k => `<circle cx="${x}" cy="${z}" r="${r * k}"/>`)), ...(def.crags ?? []).flatMap(([x, z, r]) => r ? [1.25, 0.8, 0.4].map(k => `<circle cx="${x}" cy="${z}" r="${r * k}"/>`) : [])].join('')
  return `<svg class="chart ${def.look}" viewBox="${letters ? '-300 -300 600 600' : '-262 -262 524 524'}" aria-hidden="true"><g class="hills">${hills}</g><g class="wet">${(def.rivers ?? []).map(r => `<path d="${line(r.line)}" stroke-width="${r.wide * 1.4}"/>`).join('')}${(def.pools ?? []).map(([x, z, r]) => `<circle cx="${x}" cy="${z}" r="${r}"/>`).join('')}</g>
    <g class="ways">${def.tracks.map(t => `<path d="${line(t)}"/>`).join('')}</g>${letters ? [...def.pumps.map(p => ['pump', p] as const), ...def.garages.map(p => ['tent', p] as const)].map(([k, [x, z]]) => `<rect class="${k}" x="${x - 9}" y="${z - 9}" width="18" height="18" rx="4"/>`).join('') : ''}
    ${letters ? '' : def.flags.map(([x, z]) => `<circle class="flag" cx="${x}" cy="${z}" r="19"/>`).join('')}<path class="start" d="M0-24L18 18 0 9-18 18z" transform="translate(${sx} ${sz}) rotate(${turn})"/><g class="home" transform="translate(${fx} ${fz})"><rect x="-19" y="-19" width="38" height="38"/><path d="M-19-19H0V19H19V0H-19z"/></g>
    ${letters ? def.flags.map(([x, z], i) => `<g class="flag" data-flag="${i}" transform="translate(${x} ${z})"><circle r="21"/><text y="10">${LETTERS[i]}</text></g>`).join('') : ''}${extra}</svg>`
}
/** How a car compares with the others, from a short bar for the worst to a full one for the best. */
const STATS = ([['Speed', 'top'], ['Grip', 'corner'], ['Toughness', 'tough'], ['Fuel tank', 'tank']] as const).map(([name, key]) => {
  const all = CARS.map(c => c[key]), least = Math.min(...all), most = Math.max(...all)
  return { name, share: all.map(v => 0.3 + 0.7 * (v - least) / (most - least)) }
})
const HEADLINES = ['', 'Found your way', 'So close', 'On the podium']
/** Part of the edge of the compass, between two angles clockwise from the top. */
const arc = (r: number, from: number, to: number) => { const at = (d: number) => `${(Math.sin(d * Math.PI / 180) * r).toFixed(1)} ${(-Math.cos(d * Math.PI / 180) * r).toFixed(1)}`; return `<path pathLength="100" d="M${at(from)}A${r} ${r} 0 0 ${to > from ? 1 : 0} ${at(to)}"/>` }
const COMPASS = `<svg viewBox="-100 -100 200 200" aria-hidden="true">
  <circle class="case" r="98"/><circle class="face" r="77"/>
  <g class="tank">${arc(88, -146, -28)}${arc(88, -146, -28)}</g><g class="body">${arc(88, 146, 28)}${arc(88, 146, 28)}</g>
  <g class="rose">${Array.from({ length: 24 }, (_, i) => `<path class="${i % 6 ? '' : 'main'}" d="M0-75V${i % 6 ? -70 : -66}" transform="rotate(${i * 15})"/>`).join('')}${['N', 'E', 'S', 'W'].map((l, i) => `<g transform="rotate(${i * 90})"><text class="${l}" y="-33">${l}</text></g>`).join('')}<g class="marks"></g></g>
  <path class="nose" d="M0-99L11-79H-11z"/><text class="metres" y="12"></text></svg>`

export class UI {
  readonly root = document.createElement('div')
  readonly choice: Choice = { stage: loadChoice('stage', STAGES.length), manners: loadChoice('manners', MANNERS.length), car: loadChoice('car', CARS.length) }
  /** Which paint each car has on, and its number. */
  private paints = CARS.map(c => loadChoice(`paint:${c.id}`, PAINTS.length, PAINTS.findIndex(([, colour]) => colour === c.colour)))
  readonly numbers = CARS.map(c => loadChoice(`number:${c.id}`, 100, c.number))
  /** Whether the turntable is turning by itself. */
  spinning = !matchMedia('(prefers-reduced-motion: reduce)').matches
  /** The parts that players hold, for vibration. */
  readonly thumbs: HTMLElement[]
  /** Where the garage's cars are drawn: the big one, and one for each card. */
  readonly stage: Element
  readonly windows: Element[]
  private $ = <T extends Element = HTMLElement>(s: string) => this.root.querySelector<T>(s)!
  private actions: Actions
  private toastTimer = 0
  private marks: { el: SVGGElement; x: number; z: number; name: string; on: () => boolean }[] = []
  private shown: Record<string, string> = {}

  constructor(parent: HTMLElement, input: Input, actions: Actions) {
    this.actions = actions
    if (!open(this.choice.stage)) this.choice.stage = 0
    this.root.className = 'ui'
    this.root.innerHTML = `
      <section class="title" aria-label="Title screen">
        <h1 class="lockup">${LOGO}</h1>
        <div class="setup">
          <div class="tracks" role="group" aria-label="Stage"></div>
          <div class="rivals" role="radiogroup" aria-label="Rivals"><b>Rivals</b>${MANNERS.map((m, i) => `<label class="pill"><input type="radio" name="manners" value="${i}"><span>${m.name}</span></label>`).join('')}</div>
          <button class="big to-garage"><span>Choose your vehicle</span> ${icons.right}</button>
        </div>
        <p class="keys"><span><kbd>← → ↑ ↓</kbd> or <kbd>WASD</kbd> Drive</span><span><kbd>Space</kbd> Handbrake</span><span><kbd>B</kbd> Boost</span><span><kbd>R</kbd> Rescue</span></p>
      </section>
      <section class="garage" aria-label="Garage">
        <button class="back" aria-label="Back to the stages">${icons.back}</button>
        <div class="stage"><div class="grab" tabindex="0" role="group" aria-label="Turntable: drag it, or use the left and right arrow keys"></div><button class="spin"></button></div>
        <div class="lineup" role="radiogroup" aria-label="Vehicle">${CARS.map((c, i) => `<label class="bay"><input type="radio" name="car" value="${i}"><i class="window"></i><span>${c.name}</span></label>`).join('')}</div>
        <div class="spec">
          <h2></h2><p class="about"></p>
          <label class="number">Number<select name="number">${Array.from({ length: 100 }, (_, i) => `<option value="${i}">${digits(i)}</option>`).join('')}</select></label>
          <dl class="stats">${STATS.map(s => `<div><dt>${s.name}</dt><dd role="meter" aria-label="${s.name}" aria-valuemin="0" aria-valuemax="100"><i></i></dd></div>`).join('')}</dl>
          <div class="paints" role="radiogroup" aria-label="Colour">${PAINTS.map(([name, colour], i) => `<label style="--paint:${hex(colour)}" title="${name}"><input type="radio" name="paint" value="${i}" aria-label="${name}"><span></span></label>`).join('')}</div>
        </div>
        <button class="big go">${icons.play} <span>Set off</span></button>
      </section>
      <section class="hud" aria-label="Race">
        <div class="card place"><b></b><span class="flags"></span></div>
        <div class="card time"><b>0:00.00</b></div>
        <div class="compass"><p class="bearing"><b></b><span></span></p>${COMPASS}<i class="fuel" role="meter" aria-label="Fuel" aria-valuemin="0" aria-valuemax="100">${icons.fuel}</i><i class="health" role="meter" aria-label="Condition" aria-valuemin="0" aria-valuemax="100">${icons.mend}</i></div>
        <div class="lights" aria-hidden="true"><i></i><i></i><i></i></div>
        <div class="toast" role="status" aria-live="polite"></div>
      </section>
      <nav class="tools" aria-label="Game controls"><button class="mute"></button><button class="pause" aria-label="Pause and look at the map">${icons.pause}</button></nav>
      <div class="touch-controls">
        <div class="steer">${pad('left', 'Steer left', icons.left)}${pad('right', 'Steer right', icons.right)}</div>
        <div class="pedals">${pad('handbrake', 'Handbrake', icons.skid, 'Skid')}${pad('boost', 'Boost', icons.boost, 'Boost')}${pad('brake', 'Brake and reverse', icons.stop, 'Brake')}${pad('throttle', 'Drive', icons.up, 'Drive')}</div>
        <div class="rescue">${pad('reset', 'Rescue: back to somewhere sensible', icons.reset)}</div>
      </div>
      <section class="sheet paused" aria-label="Paused" hidden><div>
        <h2>Where are we?</h2>
        <div class="paper"></div>
        <button class="big resume">${icons.play} <span>Carry on</span></button>
        <button class="big plain restart">${icons.reset} <span>Start again</span></button>
        <button class="link menu">Go home</button>
      </div></section>
      <section class="sheet results" aria-label="Results" hidden><div>
        <h2></h2>
        <ol class="order"></ol>
        <div class="summary">
          <ul class="won"></ul>
          <dl></dl>
          <p class="opened"></p>
          <button class="big next">${icons.play} <span></span></button>
          <button class="big plain restart">${icons.reset} <span>Go again</span></button>
          <button class="link menu">Stages and vehicles</button>
        </div>
      </div></section>`
    parent.append(this.root)
    this.root.querySelectorAll<HTMLElement>('.touch-controls > div').forEach(el => input.bind(el))
    this.thumbs = [...this.root.querySelectorAll<HTMLElement>('.steer .pad, .pedals .pad')]
    const on = (s: string, f: () => void) => this.root.querySelectorAll(s).forEach(el => el.addEventListener('click', f))
    on('.go', actions.start); on('.next', actions.next); on('.resume', actions.resume); on('.restart', actions.restart); on('.menu', actions.menu); on('.pause', actions.pause); on('.mute', actions.mute); on('.to-garage', actions.garage); on('.back', actions.menu)
    for (const what of ['manners', 'car'] as const) this.root.querySelectorAll<HTMLInputElement>(`[name=${what}]`).forEach(el => {
      el.checked = +el.value === this.choice[what]
      el.addEventListener('change', () => this.pick(what, +el.value))
    })
    this.root.querySelectorAll<HTMLInputElement>('[name=paint]').forEach(el => el.addEventListener('change', () => {
      const { car } = this.choice
      this.paints[car] = +el.value; saveChoice(`paint:${CARS[car].id}`, +el.value); this.spec(); actions.choose('look')
    }))
    const number = this.$<HTMLSelectElement>('[name=number]')
    number.addEventListener('change', () => { const { car } = this.choice; this.numbers[car] = +number.value; saveChoice(`number:${CARS[car].id}`, +number.value); actions.choose('look') })
    this.turntable()
    this.stage = this.$('.stage'); this.windows = [...this.root.querySelectorAll('.window')]
    const touch = () => document.body.classList.add('touch')
    if (matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).get('touch') === '1') touch()
    addEventListener('touchstart', touch, { once: true, passive: true })
    this.root.addEventListener('contextmenu', e => e.preventDefault())
  }
  get colours() { return this.paints.map(i => PAINTS[i][1]) }
  private pick(what: keyof Choice, i: number) { this.choice[what] = i; saveChoice(what, i); this.spec(); this.actions.choose(what) }
  /** Drag the turntable round, or stop it. Turning it yourself stops it too, so that it stays where you leave it. */
  private turntable() {
    const grab = this.$('.grab'), button = this.$('.spin'), spin = (on: boolean) => { this.spinning = on; button.innerHTML = on ? icons.pause : icons.play; button.ariaLabel = on ? 'Stop the turntable' : 'Start the turntable' }
    let last: number | undefined, moved = 0
    grab.addEventListener('pointerdown', e => { if (e.isPrimary && !e.button) { last = e.clientX; moved = 0; grab.setPointerCapture(e.pointerId) } })
    grab.addEventListener('pointermove', e => {
      if (last === undefined || !e.isPrimary) return
      const by = e.clientX - last; last = e.clientX; moved += Math.abs(by)
      if (moved > 4) { spin(false); this.actions.turn(by / Math.min(grab.clientWidth, grab.clientHeight * 1.8) * 2.4) }
    })
    for (const end of ['pointerup', 'pointercancel']) grab.addEventListener(end, () => { last = undefined })
    grab.addEventListener('keydown', e => { const by = { ArrowLeft: -0.15, ArrowRight: 0.15 }[e.key]; if (by) { spin(false); this.actions.turn(by) } })
    button.addEventListener('click', () => spin(!this.spinning)); spin(this.spinning)
  }
  /** The chosen car's name, figures, paint and number. */
  private spec() {
    const { car } = this.choice
    this.$('.spec h2').textContent = CARS[car].name; this.$('.about').textContent = CARS[car].note
    this.$('.garage').style.setProperty('--paint', hex(this.colours[car]))
    this.root.querySelectorAll<HTMLElement>('.stats dd').forEach((el, i) => { const share = STATS[i].share[car]; el.style.setProperty('--share', String(share)); el.ariaValueNow = String(Math.round(share * 100)) })
    this.root.querySelectorAll<HTMLInputElement>('[name=paint]').forEach(el => { el.checked = +el.value === this.paints[car] })
    this.$<HTMLSelectElement>('[name=number]').value = String(this.numbers[car])
  }
  private text(s: string, value: string) { if (this.shown[s] !== value) this.$(s).textContent = this.shown[s] = value }

  private screen(name: 'title' | 'garage' | 'playing' | 'paused' | 'results') {
    document.body.dataset.screen = name
    this.$('.paused').hidden = name !== 'paused'; this.$('.results').hidden = name !== 'results'
    this.$('.title').inert = name !== 'title'; this.$('.garage').inert = name !== 'garage'
  }
  title() {
    this.screen('title'); this.toast('')
    const list = this.$('.tracks')
    list.innerHTML = STAGES.map((t, i) => {
      const best = loadBest(t.id), free = open(i)
      return `<button class="track" ${free ? '' : 'disabled'} aria-pressed="${i === this.choice.stage}">${chart(t)}<b>${t.name}</b>${free ? `${starRow(best?.stars ?? [false, false, false])}<small>${best ? clock(best.time) : `${t.flags.length} flags`}</small>` : `<span class="lock">${icons.lock}</span><small>Top ${PODIUM} in ${STAGES[i - 1].name}</small>`}</button>`
    }).join('')
    list.querySelectorAll('button').forEach((el, i) => el.addEventListener('click', () => {
      list.querySelectorAll('button').forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)))
      this.pick('stage', i)
    }))
  }
  garage() { this.screen('garage'); this.spec() }
  /** Chooses the next stage, from the results. */
  advance() { this.choice.stage++; saveChoice('stage', this.choice.stage) }
  load(race: Race) {
    const { stage, player } = race, { def } = stage
    this.$('.paper').innerHTML = chart(def, true, '<path class="you" d="M0-22L16 16 0 7-16 16z"/>')
    const flag = (s: Spot, i: number) => ({ ...s, kind: 'flag', name: stage.flags[i].name, face: `<circle r="13.5"/><text y="6.4">${LETTERS[i]}</text>`, on: () => !player.got[i] }), place = (kind: string, name: string, icon: string, on = () => true) => (s: Spot) => ({ ...s, kind, name, face: `<rect x="-9" y="-9" width="18" height="18" rx="4"/><g transform="translate(-6 -6) scale(.5)">${icon.replace(/<svg[^>]*>|<\/svg>/g, '')}</g>`, on })
    const nearest = (all: Spot[]) => (s: Spot) => all.every(o => Math.hypot(o.x - player.car.x, o.z - player.car.z) >= Math.hypot(s.x - player.car.x, s.z - player.car.z) - 1e-6)
    const list = [...stage.pumps.map(s => place('pump', 'Fuel', icons.fuel, () => nearest(stage.pumps)(s))(s)), ...stage.garages.map(s => place('tent', 'Repairs', icons.mend, () => nearest(stage.garages)(s))(s)), ...stage.flags.map(flag), { ...stage.finish, kind: 'home', name: 'Finish', face: '<rect x="-13" y="-13" width="26" height="26" rx="4"/><path d="M-10-10H0V10H10V0H-10z"/>', on: () => player.flags === stage.flags.length }]
    const box = this.$('.marks'); box.innerHTML = list.map(m => `<g class="mark ${m.kind}">${m.face}</g>`).join('')
    this.marks = list.map((m, i) => ({ el: box.children[i] as SVGGElement, x: m.x, z: m.z, name: m.name, on: m.on }))
    this.shown = {}
  }
  play() { this.screen('playing'); if (document.activeElement instanceof HTMLElement) document.activeElement.blur() }
  pause(race: Race) {
    const { car, got } = race.player
    this.$('.paper .you').setAttribute('transform', `translate(${car.x.toFixed(0)} ${car.z.toFixed(0)}) rotate(${(180 - car.yaw * 180 / Math.PI).toFixed(0)})`)
    this.root.querySelectorAll<SVGElement>('.paper [data-flag]').forEach((el, i) => el.classList.toggle('got', got[i]))
    this.screen('paused'); this.$('.resume').focus({ preventScroll: true })
  }
  muted(on: boolean) { const b = this.$('.mute'); b.innerHTML = on ? icons.muted : icons.sound; b.setAttribute('aria-label', on ? 'Unmute' : 'Mute') }

  results(race: Race, stars: boolean[], record: boolean, opened: boolean, onStar: (i: number) => void) {
    this.screen('results')
    const { place, manners, wrecks } = race, last = this.choice.stage >= STAGES.length - 1, el = this.$('.results')
    el.querySelector('h2')!.textContent = HEADLINES[place] ?? 'Took the scenic route'
    this.order(race)
    el.querySelector('.won')!.innerHTML = MANNERS.map((m, i) => `<li class="${stars[i] ? 'on' : ''}" style="--i:${i}"><i>${icons.star}</i>${i === manners ? `<u>${m.name}</u>` : m.name}</li>`).join('')
    el.querySelector('dl')!.innerHTML = [['Your time', `${clock(race.player.finish)}${record ? ' <mark>New best</mark>' : ''}`], ['Roadside repairs', wrecks ? String(wrecks) : 'None']].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')
    const on = !last && open(this.choice.stage + 1)
    this.$('.opened').textContent = opened ? `${STAGES[this.choice.stage + 1].name} is open` : !on && !last ? `Finish in the top ${PODIUM} to open ${STAGES[this.choice.stage + 1].name}` : ''
    this.$('.next').toggleAttribute('hidden', !on)
    if (on) this.$('.next span').textContent = STAGES[this.choice.stage + 1].name
    stars.forEach((s, i) => { if (s) setTimeout(() => { if (document.body.dataset.screen === 'results') onStar(i) }, 350 + i * 260) })
    el.querySelector<HTMLElement>(on ? '.next' : '.restart')!.focus({ preventScroll: true })
  }
  /** Who came where. Called again as the rest come in. */
  order({ order, player, stage }: Race) {
    this.$('.order').innerHTML = order.map((r, i) => `<li class="${r === player ? 'you' : ''}" style="--paint:${hex(r.colour)}"><b>${ordinal(i + 1)}</b><i></i><span>${r.name}</span><span>${!r.finish ? `${r.flags} of ${stage.flags.length} flags` : r.finish <= player.finish ? clock(r.finish) : `+${(r.finish - player.finish).toFixed(2)}`}</span></li>`).join('')
  }
  toast(text: string, warn = false) {
    const el = this.$('.toast')
    clearTimeout(this.toastTimer)
    el.className = 'toast'; void el.offsetWidth
    el.textContent = text; if (!text) return
    el.classList.add('show'); el.classList.toggle('warn', warn)
    this.toastTimer = window.setTimeout(() => el.classList.remove('show'), 2400)
  }
  /** How many of the three start lights are on, or -1 for none and out of sight. */
  lights(n: number) { const el = this.$('.lights'); el.classList.toggle('show', n >= 0); el.querySelectorAll('i').forEach((l, i) => l.classList.toggle('on', i < n)) }
  private meter(s: string, share: number) { const v = String(Math.round(share * 20) * 5), el = this.$(s); if (el.ariaValueNow !== v) el.ariaValueNow = v }
  /** Called every frame. `heading` is the way the camera faces, so that up on the compass is up on the screen. */
  update(race: Race, heading: number) {
    const { player, stage } = race, { car } = player, degrees = (a: number) => (Math.PI - a) * 180 / Math.PI, up = degrees(heading), el = this.$('.compass')
    this.text('.place b', ordinal(race.place)); this.text('.flags', player.flags < stage.flags.length ? `${player.flags}/${stage.flags.length} flags` : 'Finish!')
    this.text('.time b', clock(player.finish || race.time))
    this.$('.rose').setAttribute('transform', `rotate(${(-up).toFixed(1)})`)
    // Whatever is nearest to straight ahead is what the compass reads out.
    let best = Infinity, read: { name: string; far: number } | undefined
    for (const m of this.marks) {
      const on = m.on(), dx = m.x - car.x, dz = m.z - car.z, at = degrees(Math.atan2(dx, dz)), far = Math.hypot(dx, dz)
      m.el.style.display = on ? '' : 'none'; if (!on) continue
      m.el.setAttribute('transform', `rotate(${at.toFixed(1)}) translate(0 -58) rotate(${(up - at).toFixed(1)}) scale(${(far < 60 ? 1.18 : 1).toFixed(2)})`)
      const off = Math.abs(((at - up) % 360 + 540) % 360 - 180) + (/pump|tent/.test(m.el.getAttribute('class')!) ? 12 : 0); if (off < best) { best = off; read = { name: m.name, far } }
    }
    if (read) { this.text('.bearing b', read.name); this.text('.bearing span', `${Math.round(read.far / 5) * 5} m`) }
    const [tank, body] = [car.fuel, 1 - car.damage]
    el.style.setProperty('--tank', (tank * 100).toFixed(1)); el.style.setProperty('--body', (body * 100).toFixed(1))
    el.classList.toggle('dry', tank < 0.25); el.classList.toggle('hurt', body < 0.35); el.classList.toggle('on', car.boosting); el.classList.toggle('filling', race.filling && tank < 1); el.classList.toggle('mending', car.fixing > 0 || race.mending && body < 1)
    this.meter('.fuel', tank); this.meter('.health', body)
  }
}
