import { bend, CAR, turnRate } from './Car.ts'
import type { Car, Drive } from './Car.ts'
import { clamp, wrap } from './Stage.ts'
import type { Spot, Stage } from './Stage.ts'
import { SURFACES } from './Stages.ts'

const THINK = 0.1 // seconds between looks at the map

/** Every order that a stage's flags can be visited in, shortest first, as [metres, ...flags]. */
const known = new WeakMap<Stage, number[][]>()
export function orders(stage: Stage) {
  let all = known.get(stage)
  if (all) return all
  const { flags, finish, start } = stage, n = flags.length
  const from = flags.map(f => stage.far(start, f)), home = flags.map(f => stage.far(f, finish)), between = flags.map(a => flags.map(b => stage.far(a, b)))
  all = []
  const visit = (path: number[], left: number, d: number) => {
    if (!left) { all!.push([d + home[path[path.length - 1]], ...path]); return }
    for (let i = 0; i < n; i++) if (left >> i & 1) visit([...path, i], left & ~(1 << i), d + (path.length ? between[path[path.length - 1]][i] : from[i]))
  }
  visit([], (1 << n) - 1, 0) // ponytail: every order there is. Fine for 7 flags (5,040), and not for 10
  all.sort((a, b) => a[0] - b[0]); known.set(stage, all)
  return all
}

/** Drives one car across country to wherever it's told, round whatever is in the way. */
export class Driver {
  readonly car: Car
  /** 0 keeps out of the way, 1 doesn't move over for anyone. */
  nerve = 0.5
  /** Multiplies its speed in the corners. */
  pace = 1
  private wait = 0
  private aim = { x: 0, z: 0 }
  private limit = 90
  /** Backing out of trouble (s), and for how long it has been in it. */
  private back = 0; private stuck = 0; private tries = 0
  constructor(car: Car) { this.car = car }

  /** Where to steer for, and how fast. `next` is where it's going after that. */
  private think(goal: Spot | Spot[], next?: Spot) {
    const { car } = this, { stage } = car, grip = car.gripOn(car.surface) * 0.9, brakes = CAR.braking * 0.5 * (0.45 + 0.55 * SURFACES[car.surface].grip)
    this.aim = stage.ahead(car.x, car.z, goal, 16 + Math.max(0, car.v) * 1.25)
    const { aim } = this, far = Math.hypot(aim.x - car.x, aim.z - car.z), there = [goal].flat().some(g => Math.hypot(g.x - aim.x, g.z - aim.z) < 6)
    const on = there ? next ? stage.ahead(aim.x, aim.z, next, 24) : undefined : stage.ahead(aim.x, aim.z, goal, 24)
    const speed = (turn: number, room: number) => Math.sqrt(grip * room / Math.max(0.08, 2 * Math.sin(Math.min(Math.PI / 2, Math.abs(turn)))))
    const bearing = Math.atan2(aim.x - car.x, aim.z - car.z), now = speed(wrap(bearing - car.way), Math.max(far, 6))
    const then = on && Math.hypot(on.x - aim.x, on.z - aim.z) > 2 ? speed(wrap(Math.atan2(on.x - aim.x, on.z - aim.z) - bearing), 17) : 90
    this.limit = Math.min(now, Math.sqrt(then ** 2 + 2 * brakes * Math.max(0, far - 6))) * this.pace
  }

  drive(dt: number, others: readonly Car[], goal: Spot | Spot[], next?: Spot): Drive {
    const { car } = this
    if ((this.wait -= dt) <= 0) { this.wait = THINK; this.think(goal, next) }
    // Stuck: back out of it, a bit further each time.
    if (Math.abs(car.v) > 4) { this.stuck = 0; if (this.back <= 0) this.tries = Math.max(0, this.tries - dt * 0.4) } else this.stuck += dt
    const bearing = wrap(Math.atan2(this.aim.x - car.x, this.aim.z - car.z) - car.yaw)
    if (this.back > 0) { this.back -= dt; return { steer: clamp(bearing * 2, -1, 1), throttle: 0, brake: 1, boost: 0, handbrake: 0 } }
    if (this.stuck > 0.9) { this.stuck = 0; this.tries++; this.back = 0.7 + this.tries * 0.3 }

    // Round the outside of anything close, and past anybody slower.
    let want = Math.atan2(this.aim.x - car.x, this.aim.z - car.z), limit = this.limit
    const dodge = (x: number, z: number, r: number, reach: number) => {
      const far = Math.hypot(x - car.x, z - car.z), off = wrap(Math.atan2(x - car.x, z - car.z) - car.way), side = Math.sin(off) * far, ahead = Math.cos(off) * far
      if (ahead < 0 || ahead > reach || Math.abs(side) > r) return false
      want += -(Math.sign(side) || 1) * (r - Math.abs(side)) / Math.max(5, ahead) * 1.3
      return true
    }
    const look = 6 + Math.max(0, car.v) * 0.45, sin = Math.sin(car.way) * look * 0.6, cos = Math.cos(car.way) * look * 0.6
    for (const s of car.stage.around(car.x + sin, car.z + cos)) if (s.r < 4) dodge(s.x, s.z, s.r + CAR.halfWidth + 0.5, look)
    for (const o of others) if (o !== car && Math.abs(o.y - car.y) < 3 && o.v < car.v + 1 && dodge(o.x, o.z, CAR.halfWidth * 2 + 0.7 - this.nerve * 0.5, 12) && Math.hypot(o.x - car.x, o.z - car.z) < 6) limit = Math.min(limit, Math.max(5, o.v * (0.96 + this.nerve * 0.08)))

    // How hard the car has to be pulled round to get there, how far sideways that takes, and so which way to turn the nose.
    const slip = wrap(car.yaw - car.way), far = Math.max(5, Math.min(Math.hypot(this.aim.x - car.x, this.aim.z - car.z), 6 + Math.max(0, car.v) * 0.42)), speed = Math.max(car.v, 4), grip = car.gripOn(car.surface), { loose } = SURFACES[car.surface]
    const turn = wrap(want - car.way), pull = clamp(2 * speed ** 2 * Math.sin(clamp(turn, -1.5, 1.5)) / far / grip, -1, 1)
    const steer = car.v < 5 ? wrap(want - car.yaw) * 3 : pull * grip / speed / turnRate(speed, grip, loose) + (pull * bend(loose) * 1.05 - slip) * 3.2
    const over = car.v - limit
    return { steer: clamp(-steer, -1, 1), throttle: over < 0 ? clamp(0.35 - over * 0.5, 0, 1) : 0, brake: over > 1.4 && car.v > 6 ? clamp(over * 0.2, 0.15, 1) : 0, boost: 0, handbrake: 0 }
  }
  /** Whether it has given up backing out by itself. */
  get lost() { return this.tries > 3 }
  found() { this.tries = this.stuck = this.back = this.wait = 0 }
}
