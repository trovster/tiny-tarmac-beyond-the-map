import { clamp, EDGE, wrap } from './Stage.ts'
import type { Stage } from './Stage.ts'
import { SURFACES } from './Stages.ts'
import type { Surface } from './Stages.ts'

export interface Drive { steer: number; throttle: number; brake: number; boost: number; handbrake: number }
export const COAST: Drive = { steer: 0, throttle: 0, brake: 0, boost: 0, handbrake: 0 }

/** What every vehicle shares. */
export const CAR = {
  halfWidth: 1.05, halfLength: 2.25,
  top: 36, // m/s
  accel: 17, // m/s² from rest, falling to nothing at top speed
  braking: 32,
  reverse: 9,
  corner: 23, // the most the tyres turn the car (m/s²)
  steer: 2.9, // the most the nose turns (rad/s)
  /** A tank is `tank` seconds with the pedal down. Boost gives more push and more speed, and drinks `burn` times as much. */
  tank: 48, boost: { push: 15, top: 1.24, burn: 3.6 },
  /** Damage: knocks and landings harder than `from` (m/s) do `each` for every m/s over it, and lava does its own every second. A wreck takes `fix` seconds to patch up, to `patched`. */
  hurt: { hit: { from: 5, each: 0.013 }, land: { from: 15, each: 0.022 }, lava: 0.2, fix: 4, patched: 0.6 },
  /** Wheels hang down this far before the car is off the ground (m). */
  hang: 0.24,
  gravity: 23,
}
export type Model = 'dustin' | 'clementine' | 'gladys' | 'tiny'
export interface CarDef { id: Model; name: string; note: string; colour: number; number: number; top: number; accel: number; corner: number; /** How much of a beating it takes. */ tough: number; /** How far a tank goes. */ tank: number }
/** Each as a share of an ordinary car, if there were one. */
export const CARS: CarDef[] = [
  { id: 'clementine', name: 'Clementine', note: 'Good at everything, and knows it', colour: 0xf08a2c, number: 26, top: 1, accel: 1, corner: 1, tough: 1, tank: 1 },
  { id: 'dustin', name: 'Dustin', note: 'Quick, light, mostly fresh air', colour: 0xffc23d, number: 7, top: 1.05, accel: 1.08, corner: 1.04, tough: 0.66, tank: 0.86 },
  { id: 'gladys', name: 'Gladys', note: 'Has been everywhere. Twice', colour: 0x7ccbd6, number: 51, top: 0.955, accel: 0.97, corner: 0.98, tough: 1.35, tank: 1.4 },
  { id: 'tiny', name: 'Tiny', note: 'Isn’t', colour: 0x3f7fd0, number: 90, top: 0.985, accel: 0.94, corner: 0.93, tough: 1.9, tank: 0.8 },
]

/** What the garage has in stock. */
export const PAINTS: [name: string, colour: number][] = [
  ['Post box', 0xd8352c], ['Marmalade', 0xf08a2c], ['Custard', 0xffc23d], ['Pistachio', 0x37b78c],
  ['Duck egg', 0x7ccbd6], ['Council blue', 0x3f7fd0], ['Plum', 0x8d5bd1], ['Clotted cream', 0xf3ead6],
]

/** How far sideways a car has to be before its tyres pull as hard as they can (radians). */
export const bend = (loose: number) => 0.03 + 0.4 * loose
/** The fastest the nose turns with the wheel hard over, when that much grip is to be had (rad/s). */
export const turnRate = (speed: number, grip: number, loose: number) => Math.min(CAR.steer * clamp(speed / 5, 0, 1), grip * (1.32 + loose * 0.45) / Math.max(speed, 1))

/**
 * An arcade car, loose in the countryside. It has a speed, a way it is going and a way it is pointing: the tyres pull the first of
 * those round to the second, but only so hard. The ground pushes it up, and lets go of it where it drops away.
 */
export class Car {
  readonly stage: Stage
  readonly def: CarDef
  x = 0; z = 0
  /** Where the nose points, and which way the car is going. They differ in a slide. */
  yaw = 0; way = 0
  v = 0
  /** Height of the wheels (m), how fast that is changing, how far that is off the ground, and how long it has been (s). */
  y = 0; vy = 0; height = 0; air = 0
  /** How steep the ground is, the way the car is pointing, and across it. */
  slope = 0; lean = 0
  surface: Surface = 'tarmac'
  steer = 0; throttle = 0
  braking = false; boosting = false
  /** How hard the tyres are sliding, 0 to 1. */
  slide = 0
  /** Hardest knock, landing and splash since the game last read them (m/s). */
  hit = 0; landed = 0; splash = 0
  /** Share of the standard power: how rivals are made slower. */
  power = 1
  /** Whether it burns fuel and breaks. Rivals have people for that. */
  wears = false
  /** Both 0 to 1. */
  fuel = 1; damage = 0
  /** Seconds of roadside repairs still to go. */
  fixing = 0

  constructor(stage: Stage, def: CarDef) { this.stage = stage; this.def = def }

  reset(x: number, z: number, yaw: number) {
    Object.assign(this, { x, z, y: this.stage.ground(x, z), vy: 0, height: 0, air: 0, yaw, way: yaw, v: 0, steer: 0, throttle: 0, slide: 0, hit: 0, landed: 0, splash: 0, braking: false, boosting: false })
    this.surface = this.stage.surface(x, z); this.feel(1)
  }
  /** How fast it can go here, as it is (m/s). */
  get top() { return CAR.top * this.def.top * this.power * SURFACES[this.surface].top * (1 - 0.3 * this.damage ** 2) * (this.fuel > 0 ? 1 : 0.4) }
  gripOn(on: Surface) { return CAR.corner * this.def.corner * SURFACES[on].grip }

  step(dt: number, drive: Drive) {
    if (this.fixing > 0) {
      this.fixing = Math.max(0, this.fixing - dt); drive = { ...COAST, handbrake: 1 }
      if (!this.fixing) this.damage = CAR.hurt.patched
    }
    const { steer, throttle, brake, boost, handbrake } = drive, on = SURFACES[this.surface], flying = this.air > 0.05
    this.steer = steer; this.throttle = throttle
    this.boosting = boost > 0 && this.fuel > 0 && this.v > 2
    this.braking = brake > 0 && this.v > 0.5
    if (this.wears) this.fuel = Math.max(0, this.fuel - dt * (0.2 + 0.8 * throttle) * (this.boosting ? CAR.boost.burn : 1) / (CAR.tank * this.def.tank))

    // Pedals, which only work through the tyres.
    const top = this.top * (this.boosting ? CAR.boost.top : 1), bite = 0.45 + 0.55 * on.grip
    if (flying) this.v -= this.v * 0.05 * dt
    else {
      if (brake > 0) this.v = this.v > 0.3 ? Math.max(0, this.v - CAR.braking * bite * brake * dt) : Math.max(-CAR.reverse, this.v - CAR.accel * 0.6 * dt)
      else if ((throttle > 0 || this.boosting) && !handbrake) {
        const push = CAR.accel * bite * this.def.accel * (0.55 + 0.45 * this.power) * throttle * Math.max(0, 1 - (Math.max(0, this.v) / top) ** 2) * 1.3 + (this.boosting ? CAR.boost.push * Math.max(0, 1 - this.v / top) * 2 : 0)
        this.v += (this.v < 0 ? CAR.braking : push) * dt
      } else this.v -= Math.sign(this.v) * Math.min(Math.abs(this.v), 5 * dt)
      if (handbrake > 0) this.v -= Math.sign(this.v) * Math.min(Math.abs(this.v), 11 * dt)
      if (this.v > 12 || !throttle) this.v -= this.v * on.drag * dt // mud and water never quite stop a car that is trying
      if (Math.abs(this.v) > 0.5 || throttle || brake) this.v -= clamp(this.slope, -0.7, 0.7) * 9 * dt
    }
    if (this.v > top) this.v = Math.max(top, this.v - 9 * dt)

    // Steering turns the nose. The tyres then turn the car, as hard as they can and no harder.
    const speed = Math.abs(this.v), loose = handbrake > 0 && speed > 6, hold = this.gripOn(this.surface), grip = hold * (flying ? 0.06 : 1)
    const slip = wrap(this.yaw - this.way), most = loose ? 1.05 : 0.42 + on.loose * 0.3, turning = -steer * Math.sign(this.v || 1)
    let turn = turning * (loose ? Math.min(CAR.steer, hold * 2.3 / speed) : turnRate(speed, hold, on.loose)) * (flying ? 0.35 : 1)
    if (turn * slip > 0) turn *= Math.max(0, 1 - Math.abs(slip) / most) // the further out the tail, the less it turns
    if (Math.abs(steer) < 0.2 && !flying) turn -= slip * 2.2 * on.loose // let go of the wheel, and the nose comes back into line
    this.yaw = wrap(this.yaw + turn * dt)
    // On tarmac the tyres pull as hard as they can almost at once. Where it's loose, the car has to be sideways first.
    const pull = Math.min(grip * (loose ? 0.75 : 1) * Math.min(1, Math.abs(wrap(this.yaw - this.way)) / bend(on.loose) + 0.04) / Math.max(speed, 1), 9)
    const off = wrap(this.yaw - this.way), fix = clamp(off, -pull * dt, pull * dt)
    this.way = wrap(this.way + fix)
    if (speed < 3) this.way = this.yaw
    if (!flying) this.v -= this.v * Math.sin(off - fix) ** 2 * (1.5 - on.loose) * dt // tyres going sideways slow it down, and less where it's loose
    this.slide = speed < 5 || flying ? 0 : clamp((Math.abs(slip) - 0.16) * 3.4, 0, 1)
    if (loose && !flying) this.slide = Math.max(this.slide, 0.45)
    if (this.braking && speed > 20 && brake > 0.7 && !flying) this.slide = Math.max(this.slide, 0.35)

    const { x, z } = this
    this.x += Math.sin(this.way) * this.v * dt; this.z += Math.cos(this.way) * this.v * dt
    this.fly(dt, x, z)
    this.solids()
    this.feel(1 - Math.exp(-22 * dt))

    const before = this.surface
    this.surface = this.stage.surface(this.x, this.z, this.y)
    if (this.surface !== before && (this.surface === 'water' || this.surface === 'mud' || this.surface === 'lava') && !flying) this.splash = Math.max(this.splash, speed)
    if (this.surface === 'lava' && !flying) this.hurt(CAR.hurt.lava * dt)
  }

  /** Follows the ground up and down, and leaves it where it drops away faster than the car can fall. `x` and `z` are where it was. */
  private fly(dt: number, x: number, z: number) {
    const ground = this.stage.ground(this.x, this.z, this.y)
    if (ground - this.y > 0.7) { // the side of a ramp
      this.x = x; this.z = z; this.knocked(Math.abs(this.v)); this.v *= -0.25
      return
    }
    this.vy -= CAR.gravity * dt
    const free = this.y + this.vy * dt
    if (free > ground + 0.002) {
      this.y = free; this.height = free - ground
      this.air = this.height > CAR.hang ? this.air + dt : 0
      return
    }
    const was = this.stage.ground(x, z, this.y), climb = Math.min(12, (ground - was) / dt)
    if (this.air > 0.12) { const hard = climb - this.vy; this.landed = Math.max(this.landed, hard); this.hurt((hard - CAR.hurt.land.from) * CAR.hurt.land.each) }
    this.y = ground; this.vy = climb; this.height = 0; this.air = 0
  }
  /** The ground under each end and each side. */
  private feel(ease: number) {
    const { stage, x, z } = this, sin = Math.sin(this.yaw), cos = Math.cos(this.yaw), y = this.y - this.height
    const at = (u: number, v: number) => clamp(stage.ground(x + sin * u - cos * v, z + cos * u + sin * v, this.y) - y, -0.9, 0.9)
    this.slope += ((at(1.4, 0) - at(-1.4, 0)) / 2.8 - this.slope) * ease; this.lean += ((at(0, 0.9) - at(0, -0.9)) / 1.8 - this.lean) * ease
  }
  /** Trees, rocks, the things people have come to see, the rails of bridges, and the edge of the map. The car is two circles, nose and tail. */
  private solids() {
    const { stage } = this, d = Math.hypot(this.x, this.z), over = d - (EDGE + 4)
    if (over > 0) this.push(-this.x / d, -this.z / d, over, 0)
    const rail = stage.rail(this.x, this.z, this.y)
    if (rail) this.push(rail.x, rail.z, rail.deep, 0)
    for (const s of stage.around(this.x, this.z)) {
      if (this.y > s.y + s.high) continue
      for (const end of [1.15, -1.15]) {
        const dx = this.x + Math.sin(this.yaw) * end - s.x, dz = this.z + Math.cos(this.yaw) * end - s.z, far = Math.hypot(dx, dz) || 1e-6, deep = s.r + CAR.halfWidth - far
        if (deep > 0) this.push(dx / far, dz / far, deep, end)
      }
    }
  }
  /** Moved out of something, bouncing off it a little. A graze costs little, and head-on costs nearly everything. */
  private push(nx: number, nz: number, deep: number, end: number) {
    this.x += nx * deep; this.z += nz * deep
    const [vx, vz] = this.velocity, into = -(vx * nx + vz * nz)
    if (into <= 0) return
    this.knocked(into)
    this.head(vx + nx * into * 1.3, vz + nz * into * 1.3)
    this.v *= 1 - Math.min(0.35, into * 0.018)
    this.yaw = wrap(this.yaw + clamp((nx * Math.cos(this.yaw) - nz * Math.sin(this.yaw)) * end * into * 0.02, -0.25, 0.25)) // and turned by it
  }
  private knocked(speed: number) { this.hit = Math.max(this.hit, speed); this.hurt((speed - CAR.hurt.hit.from) * CAR.hurt.hit.each) }
  private hurt(by: number) {
    if (!this.wears || this.fixing || by <= 0) return
    this.damage = Math.min(1, this.damage + by / this.def.tough)
    if (this.damage >= 1) this.fixing = CAR.hurt.fix
  }
  /** Sets the speed and direction from a velocity, keeping reverse as reverse. */
  private head(vx: number, vz: number) {
    const back = vx * Math.sin(this.yaw) + vz * Math.cos(this.yaw) < 0 ? -1 : 1
    this.v = Math.hypot(vx, vz) * back
    if (Math.abs(this.v) > 0.5) this.way = Math.atan2(vx * back, vz * back)
  }
  get velocity(): [number, number] { return [Math.sin(this.way) * this.v, Math.cos(this.way) * this.v] }
  /** A bump from another car: moved apart by (px, pz), and its velocity changed by (dx, dz). */
  knock(px: number, pz: number, dx: number, dz: number) {
    const [vx, vz] = this.velocity
    this.x += px; this.z += pz
    this.knocked(Math.hypot(dx, dz) * 0.8)
    this.head(vx + dx, vz + dz)
    if (this.air < 0.05) this.y = this.stage.ground(this.x, this.z, this.y)
  }
}
