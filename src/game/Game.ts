import { MeshBasicMaterial, OrthographicCamera, Scene, WebGLRenderer, WebGLRenderTarget } from 'three'
import { World } from '../world/World'
import { Haptics } from '../Haptics'
import { CarModel, vehicleMood } from '../cars'
import { open, UI } from '../ui/UI'
import { Chase } from './Camera'
import { CARS } from './Car'
import type { Car } from './Car'
import { DIRT, Puffs, Rain, SkidMarks, Snow } from './Effects'
import { Input } from './Input'
import { Light } from './Mood'
import { Race, starsFor } from './Race'
import { Sound } from './Sound'
import { Showroom } from './Showroom'
import { loadBest, loadMuted, PODIUM, saveMuted, saveRace } from './Storage'
import { orders } from './Driver'
import { Stage } from './Stage'
import { STAGES, SURFACES } from './Stages'

const STEP = 1 / 120
/** Stages are worked out as they are needed, and kept. */
const known = new Map<number, Stage>()
const stageOf = (i: number) => { let s = known.get(i); if (!s) known.set(i, s = new Stage(STAGES[i])); return s }
const finish = <T>(work: Generator<void, T>) => { for (;;) { const r = work.next(); if (r.done) return r.value } }
/** Vibration, in milliseconds on, off, on… */
const FEEL = { rough: [14, 40], land: [45], splash: [25, 20, 40], boost: [30, 12], knock: [60], crash: [160, 40, 90], go: [70], flag: [30, 40, 60] }
type Mode = 'title' | 'garage' | 'playing' | 'paused' | 'results'

export class Game {
  readonly renderer: WebGLRenderer
  readonly input = new Input()
  readonly ui: UI
  readonly view = new Chase()
  race!: Race
  mode: Mode = 'title'
  private scene = new Scene()
  private light: Light
  private world?: World
  /** The next one, going up a few milliseconds at a time so that nothing stutters. */
  private site?: { stage: Stage; work: Generator<void, World>; world?: World }
  private showroom?: Showroom
  private cars: CarModel[] = []
  private skids = new SkidMarks()
  private puffs = new Puffs()
  private rain = new Rain()
  private snow = new Snow()
  private haptics: Haptics
  private sound?: Sound
  private muted = loadMuted()
  private accumulator = 0
  private last = 0
  private time = 0
  private ending = 0
  private home = 0
  private lamps = -1
  private flags = 0
  private wrecks = 0
  private low = false
  private told = new Set<string>()
  private ratio = Math.min(devicePixelRatio, 2)
  private slow = 0
  private controller = new AbortController()
  private canvas: HTMLCanvasElement

  constructor(canvas: HTMLCanvasElement, parent: HTMLElement) {
    this.canvas = canvas
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.light = new Light(this.scene, this.renderer)
    this.scene.add(this.skids.mesh, this.puffs.mesh, this.rain.mesh, this.snow.mesh)
    this.ui = new UI(parent, this.input, {
      start: () => this.start(), next: () => { this.ui.advance(); this.start() }, resume: () => this.pause(), restart: () => this.start(), menu: () => this.title(),
      pause: () => this.pause(), mute: () => this.mute(), garage: () => this.garage(), turn: by => { this.showroom!.angle += by },
      choose: what => { this.sound?.play('tap'); if (what === 'stage') this.plan(stageOf(this.ui.choice.stage)); else if (this.mode === 'garage') this.dress() },
    })
    this.ui.muted(this.muted)
    this.haptics = new Haptics(...this.ui.thumbs)
    const { signal } = this.controller, sizer = new ResizeObserver(() => this.resize())
    sizer.observe(canvas); signal.addEventListener('abort', () => sizer.disconnect())
    addEventListener('blur', () => { if (this.mode === 'playing') this.pause() }, { signal })
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'playing') this.pause() }, { signal })
    // Sound needs a tap or key press first, which ?stage= skips.
    const wake = () => { if (this.mode === 'playing') this.wake() }
    addEventListener('pointerdown', wake, { signal }); addEventListener('keydown', wake, { signal })
    this.title()
    this.resize()
    this.renderer.setAnimationLoop(() => this.frame())
  }
  private resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight
    if (!w || !h) return
    this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h, false)
    this.view.resize(w, h); this.frameUp()
    this.view.update(this.race.player.car, 0, true)
    if (this.mode === 'garage') this.show(0); else this.draw()
  }
  /** On the title screen the car goes where the menu isn't. */
  private frameUp() {
    const wide = this.canvas.clientWidth > this.canvas.clientHeight, title = this.mode === 'title'
    this.view.aside = title && wide ? -0.09 : 0; this.view.raise = wide ? title ? -0.36 : 0 : 0.1
  }
  private wake() { try { this.sound ??= new Sound(this.muted); this.sound.setActive(true) } catch { /* sound is optional */ } }

  /** Starts building a stage, unless it's the one that is already here. */
  private plan(stage: Stage) {
    if (this.site?.stage === stage) return
    this.site?.world?.dispose()
    this.site = this.world?.stage === stage ? undefined : { stage, work: this.raise(stage) }
  }
  /** Builds everything on a stage, then sends it to the graphics card a piece at a time by drawing each on one unseen dot. */
  private *raise(stage: Stage): Generator<void, World> {
    for (const f of [...stage.flags, stage.finish, stage.pumps]) { stage.way(f); yield } // the rivals read their maps
    orders(stage); yield
    const world = yield* World.build(stage), dot = new WebGLRenderTarget(1, 1), scene = new Scene(), all = new OrthographicCamera(-2e3, 2e3, 2e3, -2e3, -2e3, 2e3)
    scene.overrideMaterial = new MeshBasicMaterial()
    for (const piece of world.root.children) {
      scene.children = [piece] // borrowed, not moved
      this.renderer.setRenderTarget(dot); this.renderer.render(scene, all); this.renderer.setRenderTarget(null)
      yield
    }
    dot.dispose(); scene.overrideMaterial.dispose()
    return world
  }
  /** Carries on building for a few milliseconds. */
  private build(ms: number) {
    const { site } = this, end = performance.now() + ms
    while (site && !site.world && performance.now() < end) { const r = site.work.next(); if (r.done) site.world = r.value }
  }
  private load(race: Race) {
    this.race = race
    const { def } = race.stage
    this.plan(race.stage)
    if (this.site) {
      this.world?.root.removeFromParent(); this.world?.dispose()
      this.world = this.site.world ?? finish(this.site.work); this.site = undefined
      this.scene.add(this.world.root)
      const m = this.light.set(def.light)
      this.world.mood(m.glow)
      this.rain.mesh.visible = def.light === 'rain'; this.snow.mesh.visible = def.look === 'winter'
    }
    vehicleMood(this.light.current.glow)
    this.cars.forEach(c => { c.root.removeFromParent(); c.dispose() })
    this.cars = race.racers.map(r => new CarModel(r.car.def, r.colour, r.number))
    this.scene.add(...this.cars.map(c => c.root))
    this.skids.clear(); this.ui.load(race)
    this.accumulator = 0; this.ending = 0; this.lamps = -1; this.flags = 0; this.wrecks = 0; this.low = false; this.last = performance.now()
    this.input.clear()
  }
  private get mine() { const { car } = this.ui.choice; return { car: CARS[car], colour: this.ui.colours[car], number: this.ui.numbers[car] } }
  /** The computer races itself behind the title. */
  private demo() {
    this.load(new Race(stageOf(this.ui.choice.stage), { ...this.mine, manners: 1, auto: true }))
    for (let t = 0; t < 9; t += STEP) this.race.step(STEP) // start in the thick of it
    this.frameUp(); this.view.update(this.race.player.car, 0, true)
  }
  title() { this.mode = 'title'; this.haptics.stop(); this.sound?.setActive(false); this.ui.lights(-1); this.ui.title(); this.demo() }
  garage() { this.mode = 'garage'; this.wake(); this.sound?.setActive(false); this.sound?.play('tap'); this.showroom ??= new Showroom(); this.dress(); this.ui.garage(); this.last = performance.now() }
  /** Makes the garage while the title is up. */
  private prepare() { this.showroom = new Showroom(); this.dress(); vehicleMood(this.light.current.glow); void this.showroom.warm(this.renderer) }
  private dress() { this.showroom!.dress(this.ui.colours, this.ui.numbers) }
  private show(dt: number) { this.showroom!.render(this.renderer, this.canvas, this.ui.stage, this.ui.windows, this.ui.choice.car, this.ui.spinning ? dt : 0) }
  start() {
    const { stage, manners } = this.ui.choice
    this.mode = 'playing'; this.wake(); this.sound?.play('tap')
    this.load(new Race(stageOf(stage), { ...this.mine, manners }))
    this.ui.toast(''); this.ui.play()
    this.frameUp(); this.view.update(this.race.player.car, 0, true); this.ui.update(this.race, this.view.heading)
  }
  pause() {
    if (this.mode === 'playing') { this.mode = 'paused'; this.ui.pause(this.race); this.sound?.setActive(false); this.haptics.stop() }
    else if (this.mode === 'paused') { this.mode = 'playing'; this.ui.play(); this.sound?.setActive(true); this.last = performance.now() }
    this.input.clear()
  }
  private mute() { this.muted = !this.muted; saveMuted(this.muted); this.sound?.setMuted(this.muted); this.ui.muted(this.muted) }
  /** Says something once, the first time it matters. */
  private tip(id: string, text: string) { if (this.told.has(id)) return; this.told.add(id); this.ui.toast(text) }

  private finish() {
    const { race } = this, { place, player, manners } = race, { id } = race.stage.def, before = (loadBest(id)?.place ?? 9) <= PODIUM, next = this.ui.choice.stage + 1, more = next < STAGES.length
    const { best, record } = saveRace(id, starsFor(place, manners), place, player.finish)
    this.mode = 'results'; this.haptics.stop(); this.sound?.setActive(false); this.input.clear()
    if (place <= PODIUM && more) this.plan(stageOf(next)) // most likely what's next
    this.ui.results(race, best.stars, record, !before && more && !open(next, false) && place <= PODIUM, i => this.sound?.play('star', i))
  }

  private frame() {
    const now = performance.now(), raw = (now - this.last) / 1000, dt = Math.min(0.1, raw)
    this.last = now
    if (this.input.consume('mute')) this.mute()
    if (this.input.consume('pause')) { if (this.mode === 'garage') this.title(); else if (this.mode === 'playing' || this.mode === 'paused') this.pause() }
    if (this.mode === 'paused' || document.hidden) return
    if (this.mode !== 'playing') this.build(6)
    if (this.mode === 'garage') { this.show(dt); return }
    if (!this.showroom && this.mode === 'title' && this.time > 0.6) this.prepare()
    if (this.mode === 'title' && this.site?.world) { this.demo(); if (!matchMedia('(prefers-reduced-motion: reduce)').matches) this.canvas.animate({ opacity: [0.3, 1] }, 260) }
    if (this.mode === 'title' && this.race.player.finish && this.race.time > this.race.player.finish + 2) this.demo()
    const { race } = this, { player } = race, { car } = player
    if (this.input.consume('reset') && this.mode === 'playing' && !race.countdown && !player.finish) { race.recover(); this.view.update(car, 0, true) }
    this.time += dt; this.accumulator += dt
    while (this.accumulator >= STEP) { this.input.update(STEP); race.step(STEP, this.input); this.accumulator -= STEP }

    race.racers.forEach((r, i) => {
      this.cars[i].update(r.car, dt, this.time); this.skids.update(r.car, i); this.knocks(r.car, !i && this.mode === 'playing'); this.smoke(r.car, dt)
    })
    this.puffs.update(dt)
    this.view.update(car, dt)
    const { x, y, z } = this.view.focus
    this.world!.update(this.time, player.got, this.view.car, player.got.every(Boolean) && !player.finish); this.snow.update(dt, x, y - 8, z); this.rain.update(dt, x, y - 8, z)
    if (this.mode === 'playing') {
      this.announce()
      this.sound?.update(car, race.filling, race.mending); this.ui.update(race, this.view.heading)
      this.haptics.loop(car.boosting ? FEEL.boost : SURFACES[car.surface].drag > 0.3 && Math.abs(car.v) > 6 && car.air < 0.05 ? FEEL.rough : undefined)
      if (player.finish && (this.ending += dt) > 2.2) this.finish()
    }
    if (this.mode === 'results' && this.home !== (this.home = race.racers.reduce((n, r) => n + r.flags + (r.finish ? 1 : 0), 0))) this.ui.order(race)
    this.draw()
    this.adapt(raw)
  }
  /** The start lights, the flags, the finish, and a word of advice. */
  private announce() {
    const { race } = this, { player, stage } = race, { car } = player, touch = document.body.classList.contains('touch')
    const lamps = race.countdown > 0 ? Math.max(0, Math.min(3, Math.ceil(3 - race.countdown / 0.9))) : -1 // a light every 0.9 s, and go on the next beat
    if (lamps !== this.lamps) {
      if (lamps > 0) this.sound?.play('light')
      if (lamps < 0) { this.sound?.play('go'); this.haptics.play(FEEL.go); this.ui.toast('Go! Any order you like') }
      this.lamps = lamps; this.ui.lights(lamps)
    }
    if (race.countdown) return
    if (player.flags > this.flags) {
      const left = stage.flags.length - player.flags, latest = stage.flags.reduce((a, f) => Math.hypot(f.x - car.x, f.z - car.z) < Math.hypot(a.x - car.x, a.z - car.z) ? f : a)
      this.flags = player.flags; this.sound?.play('flag'); this.haptics.play(FEEL.flag); this.ui.toast(left ? `${latest.name}! ${left} to go` : 'That’s the lot. Find the finish!')
      this.puffs.burst(latest.x, latest.y + 5, latest.z, [0xff9447, 0xfff6e4, 0xffbe3d], 24, 0.24, 8)
    }
    if (player.finish && !this.ending) { this.ui.toast(['', 'You won!', 'Second. Hmm', 'Third! Podium!'][race.place] ?? 'Home. Eventually'); this.sound?.play('finish'); this.puffs.burst(car.x, car.y + 2, car.z, [0xffbe3d, 0xfff6e4, 0xff9447, 0x37b78c], 40, 0.3, 12) }
    if (race.wrecks > this.wrecks) { this.wrecks = race.wrecks; this.sound?.play('wreck'); this.haptics.play(FEEL.crash); this.ui.toast('Roadside repairs. Won’t be a minute', true) }
    const low = car.fuel < 0.25
    if (low && !this.low) { this.sound?.play('low'); this.ui.toast('Running low. Find a pump', true) }
    this.low = low
    if (!car.fuel) this.tip('dry', 'Out of fuel! Limp to a pump')
    else if (car.damage > 0.6 && !car.fixing) this.tip('hurt', 'That doesn’t sound right. Find a tent')
    else if (race.time > 5) this.tip('boost', touch ? 'Boost is quick, and thirsty' : 'Hold B to boost. It’s thirsty')
  }
  private knocks(c: Car, mine: boolean) {
    const { hit, landed, splash, y } = c, { bits, cloud } = DIRT[c.surface]
    c.hit = 0; c.landed = 0; c.splash = 0
    if (landed > 7) {
      for (let i = 0; i < 8; i++) { const a = i * 0.785, u = Math.cos(a), v = Math.sin(a); this.puffs.add(c.x + u * 1.4, y + 0.3, c.z + v * 1.4, cloud, 0.4 + Math.random() * 0.4, 0.6, u * 3.5, 0.6, v * 3.5) }
      if (mine) { this.sound?.play('land', landed); this.haptics.play(FEEL.land); this.view.shake(Math.min(0.5, (landed - 5) * 0.04)) }
    }
    if (splash > 6) {
      this.puffs.burst(c.x + Math.sin(c.yaw) * 1.6, y + 0.4, c.z + Math.cos(c.yaw) * 1.6, bits, 18, 0.24, 4 + splash * 0.15, 13)
      if (mine) { this.sound?.play('splash', splash); this.haptics.play(FEEL.splash) }
    }
    if (hit < 1.5) return
    if (hit > 3) this.puffs.burst(c.x, y + 0.6, c.z, [0xffe3a6, 0xffbe3d, ...bits], Math.min(12, hit), 0.14, 6)
    if (!mine) return
    this.sound?.play('bump', hit); this.haptics.play(hit > 9 ? FEEL.crash : FEEL.knock); if (hit > 3) this.view.shake(hit * 0.055)
  }
  /** Whatever comes off the wheels: smoke on tarmac, dust and stones where it's loose, a trail of spray in water, and splats in the mud. */
  private smoke(c: Car, dt: number) {
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), { cloud, bits } = DIRT[c.surface], { loose } = SURFACES[c.surface], wet = c.surface === 'mud' || c.surface === 'lava', y = c.y, any = Math.random, down = c.air < 0.05
    if (down) for (const side of [-0.9, 0.9]) {
      const x = c.x - fx * 1.5 - fz * side, z = c.z - fz * 1.5 + fx * side, speed = Math.abs(c.v)
      if (c.surface === 'water') { for (const at of [0, 2.8]) if (speed > 3 && any() < dt * speed * 0.9) this.puffs.add(x + fx * at, y + 0.2, z + fz * at, cloud, 0.4 + any() * 0.5, 0.9, fx * c.v * 0.1, 0.6, fz * c.v * 0.1) }
      else if (wet) for (let n = speed * 2.4 * dt; n > any(); n--) { // out to the side, and a little forwards
        const at = any() < 0.5 ? 2.8 : 0, out = Math.sign(side) * (2.5 + any() * 4)
        this.puffs.add(x + fx * at, y + 0.25, z + fz * at, bits[Math.floor(any() * bits.length)], 0.12 + any() * 0.2, 0.55, -fz * out + fx * speed * 0.35, 2.4 + any() * 3, fx * out + fz * speed * 0.35, 13)
      } else if (loose < 0.2) { if (c.slide > 0.25 && any() < dt * 30 * c.slide) this.puffs.add(x, y + 0.3, z, cloud, 0.3 + any() * 0.45, 0.7, 0, 0.7, 0) }
      else {
        if (speed > 5 && any() < dt * speed * loose * (0.45 + c.slide * 0.9)) this.puffs.add(x, y + 0.25, z, cloud, 0.24 + any() * 0.4 + c.slide * 0.35, 0.55 + any() * 0.4, fx * speed * 0.2, 0.9, fz * speed * 0.2)
        if (any() < dt * 34 * c.slide) this.puffs.add(x, y + 0.15, z, bits[Math.floor(any() * bits.length)], 0.07 + any() * 0.09, 0.5, (any() - 0.5) * 5 - fx * 3, 2 + any() * 2.5, (any() - 0.5) * 5 - fz * 3, 12)
      }
    }
    if (c.damage > 0.45 && any() < dt * 26 * c.damage) this.puffs.add(c.x + fx * 1.4, y + 1.3, c.z + fz * 1.4, c.damage > 0.75 ? 0x3a3a40 : 0x8f8f96, 0.24 + any() * 0.4 * c.damage, 0.9, 0, 2.2, 0)
    if (c.fixing && any() < dt * 12) this.puffs.burst(c.x + (any() - 0.5) * 2, y + 1, c.z + (any() - 0.5) * 3, [0xffe3a6, 0xffbe3d], 2, 0.1, 4)
    if (c.boosting && any() < dt * 40) this.puffs.add(c.x - fx * 3, y + 0.5, c.z - fz * 3, any() < 0.5 ? 0xffb35a : 0xfff0d0, 0.28, 0.35, 0, 0.5, 0)
  }
  private draw() { this.light.follow(this.view.focus, this.view.reach, this.view.ahead, this.race.player.car); this.renderer.render(this.scene, this.view.camera); this.skids.drawn() }
  /** Lowers the resolution, a step at a time, if the device can't keep up. */
  private adapt(raw: number) {
    this.slow = raw > 0.2 ? this.slow : this.slow * 0.98 + raw * 0.02
    if (this.slow > 1 / 45 && this.ratio > 1) { this.ratio = Math.max(1, this.ratio - 0.25); this.slow = 1 / 60; this.renderer.setPixelRatio(this.ratio); this.draw() }
  }
  /** For development and the artwork: draws this moment, and stops. */
  hold() { this.renderer.setAnimationLoop(null); this.last = performance.now() }
  dispose() { this.controller.abort(); this.renderer.setAnimationLoop(null); this.input.dispose(); this.sound?.dispose(); this.world?.dispose(); this.renderer.dispose(); this.ui.root.remove() }
}
