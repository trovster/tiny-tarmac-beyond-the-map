import { CAR, Car, CARS, COAST } from './Car.ts'
import type { CarDef, Drive } from './Car.ts'
import { Driver, orders } from './Driver.ts'
import { REACH } from './Stage.ts'
import type { Spot, Stage } from './Stage.ts'

export type Manners = 'polite' | 'pushy' | 'rude'
/** `power` is a rival's engine, and `pace` its speed in the corners, both as a share of what the player's car can do. `waits` is how much a rival who is well ahead eases off. */
export const MANNERS: { id: Manners; name: string; power: number; pace: number; nerve: number; waits: number }[] = [
  { id: 'polite', name: 'Polite', power: 0.66, pace: 0.8, nerve: 0, waits: 0.16 },
  { id: 'pushy', name: 'Pushy', power: 0.78, pace: 0.9, nerve: 0.5, waits: 0.07 },
  { id: 'rude', name: 'Rude', power: 0.88, pace: 0.98, nerve: 1, waits: 0 },
]
/** The regulars. They all have the same map, and none of them agree about it. */
export const RIVALS = [
  { name: 'Marjorie', car: 2, colour: 0x8d5bd1, number: 21 }, { name: 'Tunde', car: 1, colour: 0xf27fb2, number: 8 }, { name: 'Clive', car: 3, colour: 0x9fd13f, number: 42 },
  { name: 'Priya', car: 0, colour: 0x37b78c, number: 13 }, { name: 'Baz', car: 1, colour: 0xf3ead6, number: 99 },
]
/** What a rival has instead when the player has picked the same. */
const SPARE = { colour: 0x5d6b7d, number: 1 }
const COUNTDOWN = 3.6
/** How much of a tank or a repair comes in a second beside a pump or a tent. */
export const PUMP = 0.42, SPANNER = 0.3

export class Racer {
  readonly name: string
  readonly colour: number
  readonly number: number
  readonly car: Car
  readonly driver: Driver
  /** The order it means to go in. The player's is only a suggestion. */
  readonly route: number[]
  /** Which flags it has, how many, and when it got the last one (s). */
  readonly got: boolean[]
  flags = 0; last = 0
  /** When it finished (s), or 0. */
  finish = 0
  constructor(name: string, colour: number, number: number, car: Car, driver: Driver, route: number[]) { this.name = name; this.colour = colour; this.number = number; this.car = car; this.driver = driver; this.route = route; this.got = car.stage.flags.map(() => false) }
}
export interface Options { manners: number; car?: CarDef; colour?: number; number?: number; /** The computer drives the player's car as well: the title screen and the tests. */ auto?: boolean }

const near = (a: Spot, b: Spot, r = REACH) => Math.abs(a.x - b.x) < r && Math.abs(a.z - b.z) < r && Math.hypot(a.x - b.x, a.z - b.z) < r

/** Everybody has to visit every flag, in whatever order they like, and then find the finish. */
export class Race {
  readonly stage: Stage
  readonly racers: Racer[]
  readonly manners: number
  readonly auto: boolean
  countdown = COUNTDOWN
  time = 0
  /** What the player is beside at the moment. */
  filling = false; mending = false
  /** How many times the player's car has been patched up beside the road. */
  wrecks = 0

  constructor(stage: Stage, { manners, car = CARS[0], colour: paint = car.colour, number: own = car.number, auto = false }: Options) {
    this.stage = stage; this.manners = manners; this.auto = auto
    const { power, pace, nerve } = MANNERS[manners], all = orders(stage)
    // The five of them take five different good ideas of the way round, and spread out from the first corner if they can.
    const good = all.filter(o => o[0] < all[0][0] * 1.22), routes: number[][] = []
    for (const o of good) if (routes.length < RIVALS.length && routes.every(r => r[1] !== o[1] || r[2] !== o[2])) routes.push(o)
    for (const o of all) if (routes.length < RIVALS.length && !routes.includes(o)) routes.push(o)
    this.racers = [{ name: 'You', colour: paint, number: own, def: car }, ...RIVALS.map(r => ({ name: r.name, colour: r.colour === paint ? SPARE.colour : r.colour, number: r.number === own ? SPARE.number : r.number, def: CARS[r.car] }))].map(({ name, colour, number, def }, i) => {
      const c = new Car(stage, def), driver = new Driver(c), route = i ? routes[i - 1] : all[0]
      if (i) { // a longer way round comes with a slightly better engine, which keeps it close
        c.power = power * (1.02 - 0.012 * (i - 1)) * (0.75 + 0.25 * route[0] / all[0][0]); driver.pace = pace; driver.nerve = nerve
      }
      const { start } = stage, slot = [2, 0, 4, 1, 5, 3][i], across = (slot % 3 - 1) * 5.4 + (slot > 2 ? 2.7 : 0) - 1.35, behind = slot > 2 ? -6.5 : 0
      c.reset(start.x + Math.sin(start.yaw) * behind - Math.cos(start.yaw) * across, start.z + Math.cos(start.yaw) * behind + Math.sin(start.yaw) * across, start.yaw)
      return new Racer(name, colour, number, c, driver, route.slice(1))
    })
    this.player.car.wears = true
  }
  get player() { return this.racers[0] }
  /** Everyone in order: home first, then most flags, then whoever got their last one first. */
  get order() { return [...this.racers].sort((a, b) => (a.finish || Infinity) - (b.finish || Infinity) || b.flags - a.flags || a.last - b.last) }
  get place() { return this.order.indexOf(this.player) + 1 }

  /** Puts a car back on its wheels at the nearest sensible place, pointing at whatever it was going to. */
  recover(racer = this.player) {
    const { car, driver } = racer, p = this.stage.safe(car.x, car.z), to = this.stage.ahead(p.x, p.z, this.goals(racer)[0], 20)
    car.reset(p.x, p.z, racer === this.player && !this.auto || Math.hypot(to.x - p.x, to.z - p.z) < 1 ? car.yaw : Math.atan2(to.x - p.x, to.z - p.z))
    driver.found()
  }
  /** Where a computer driver is going, and where after that. */
  private goals(r: Racer): [Spot | Spot[], Spot?] {
    const { stage } = this, left = r.route.filter(i => !r.got[i]).map((i): Spot => stage.flags[i]), all = [...left, stage.finish]
    const { car } = r, flag = left.length ? Math.hypot(car.x - left[0].x, car.z - left[0].z) : 0
    if (car.wears && car.fuel < 0.3 && !(left.length < 2 && stage.far(car, all[0]) < 240) && flag > 14) return [stage.pumps, all[0]]
    return [all[0], all[1]]
  }

  step(dt: number, input: Drive = COAST) {
    if (this.countdown > 0) { this.countdown = Math.max(0, this.countdown - dt); return }
    this.time += dt
    const cars = this.racers.map(r => r.car), { power, waits } = MANNERS[this.manners]
    this.racers.forEach((r, i) => {
      if (i && waits && !this.auto && !r.finish) { // a kind rival with a long lead eases off
        const ahead = Math.max(0, Math.min(1, (r.flags - this.player.flags - 1) / 2))
        r.car.power = power * (1.02 - 0.012 * (i - 1)) * (1 - waits * ahead)
      }
      const auto = i > 0 || this.auto
      let drive = input
      if (r.finish) drive = { ...COAST, handbrake: r.car.v > 1 ? 0.6 : 0, brake: r.car.v > 8 ? 0.4 : 0 }
      else if (auto) { drive = r.driver.drive(dt, cars, ...this.goals(r)); if (r.car === this.player.car && this.filling && r.car.fuel < 0.9) drive = { ...drive, throttle: 0, brake: r.car.v > 4 ? 0.7 : 0 } }
      const wrecked = r.car.fixing
      r.car.step(dt, drive)
      if (r.car.fixing && !wrecked) this.wrecks++
      if (auto && !r.finish && r.driver.lost) this.recover(r)
      this.visit(r)
    })
    this.bump()
    const { car } = this.player
    this.filling = this.stage.pumps.some(p => near(car, p)); this.mending = this.stage.garages.some(p => near(car, p))
    if (this.filling) car.fuel = Math.min(1, car.fuel + PUMP * dt)
    if (this.mending && !car.fixing) car.damage = Math.max(0, car.damage - SPANNER * dt)
  }
  private visit(r: Racer) {
    if (r.finish) return
    this.stage.flags.forEach((f, i) => { if (!r.got[i] && near(r.car, f)) { r.got[i] = true; r.flags++; r.last = this.time } })
    if (r.flags === this.stage.flags.length && near(r.car, this.stage.finish)) r.finish = this.time
  }
  /** Each car is two circles, nose and tail. */
  private bump() {
    const end = CAR.halfLength - CAR.halfWidth, r = CAR.halfWidth
    for (let i = 1; i < this.racers.length; i++) for (let j = 0; j < i; j++) {
      const a = this.racers[i].car, b = this.racers[j].car
      if (Math.abs(a.x - b.x) > 5 || Math.abs(a.z - b.z) > 5 || Math.abs(a.y - b.y) > 1.6) continue // one can be in the air
      let deep = 0, nx = 0, nz = 0
      for (const p of [-end, end]) for (const q of [-end, end]) {
        const dx = a.x + Math.sin(a.yaw) * p - b.x - Math.sin(b.yaw) * q, dz = a.z + Math.cos(a.yaw) * p - b.z - Math.cos(b.yaw) * q, gap = Math.hypot(dx, dz) || 1e-6
        if (2 * r - gap > deep) { deep = 2 * r - gap; nx = dx / gap; nz = dz / gap }
      }
      if (!deep) continue
      // Something the size of a house moves less than something the size of a shed.
      const [ax, az] = a.velocity, [bx, bz] = b.velocity, closing = Math.max(0, (bx - ax) * nx + (bz - az) * nz) * 1.24, share = b.def.tough / (a.def.tough + b.def.tough)
      a.knock(nx * deep * share, nz * deep * share, nx * closing * share, nz * closing * share); b.knock(-nx * deep * (1 - share), -nz * deep * (1 - share), -nx * closing * (1 - share), -nz * closing * (1 - share))
    }
  }
}

/** Winning earns the star for that difficulty and every easier one. */
export const starsFor = (place: number, manners: number) => MANNERS.map((_, i) => place === 1 && i <= manners)
export const ordinal = (n: number) => n + (['', 'st', 'nd', 'rd'][n] ?? 'th')
