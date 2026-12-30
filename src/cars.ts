import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial, SphereGeometry, TorusGeometry, Vector2 } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { roundel } from './roundel'
import { Batch, flat, shade } from './Shapes'
import type { Material } from 'three'
import type { Colour, Place } from './Shapes'
import type { Car, CarDef, Model } from './game/Car'
import type { Surface } from './game/Stages'

const DARK = 0x26272d, BLACK = 0x15161a, CHROME = 0xd3d8dd, STEEL = 0x8f959d, CREAM = 0xf3ead6, YELLOW = 0xffbe3d, SMOKE = 0x223240, LEATHER = 0x8a5533, RED = 0xd8352c
const BODY = 0xffffff // in the painted parts, white is whatever colour the car is
const AXLES = [-1.4, 1.42], WELL = 0.55 // where the wheels are, and how deep the holes that they sit in go (m from the middle)

type V = [x: number, y: number, z: number]
type Keys = number | [at: number, value: number][]
type Line = (at: number) => number
const pair = (f: (side: number) => void) => { f(-1); f(1) }
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const steps = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => mix(a, b, i / n))
/** A smooth line through some points that never overshoots them. */
function line(keys: Keys): Line {
  if (typeof keys === 'number') return () => keys
  const n = keys.length, d = keys.slice(1).map(([x, y], i) => (y - keys[i][1]) / (x - keys[i][0]))
  const m = keys.map((_, i) => i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]))
  return at => {
    if (at <= keys[0][0]) return keys[0][1]
    if (at >= keys[n - 1][0]) return keys[n - 1][1]
    const i = keys.findIndex(([x]) => x > at) - 1, w = keys[i + 1][0] - keys[i][0], t = (at - keys[i][0]) / w, u = 1 - t
    return keys[i][1] * (1 + 2 * t) * u * u + m[i] * w * t * u * u + keys[i + 1][1] * t * t * (3 - 2 * t) - m[i + 1] * w * t * t * u
  }
}

/** The lines a body is drawn from, each along the car from back to front (m). */
interface Lines {
  z: [back: number, front: number]
  /** Half the width at its widest, the sill, where the sides turn into the top, and the height along the middle. */
  waist: Keys; low: Keys; shoulder: Keys; deck: Keys
  /** How square the shoulders are, how far the sides lean in, and how much the arches swell. */
  square: number; lean: number; flare?: number
  /** Raised front wings, and how far out they are. */
  wing?: [x: number, height: Keys]
  /** The cockpit, from back to front, and how high its floor is. */
  pit?: [number, number]; floor?: number
  /** Where the wheels are, back and front, and how far out, if not in the usual places. */
  axles?: number[]; track?: number
  /** The size of the wheels, and half how wide they are. `bare` ones stick out at the sides, with nothing over them. */
  tyre: [radius: number, half: number]; bare?: boolean
}
/** The glass and roof on top. `sides`, `rear` and `screen` are where the windows are. */
interface Top { z: [number, number]; height: Keys; base: Keys; edge: Keys; rear?: [number, number]; screen: [number, number]; sides: [number, number][]; /** A roof that isn't the colour of the car. */ cap?: number }
type Pick = (k: number, j: number) => [Batch, Colour]

/** Everything that goes into a car, sorted by what it is made of. */
class Kit {
  /** Painted, matt, shiny, and see-through. */
  paint = new Batch(); trim = new Batch(); shine = new Batch(); glass = new Batch()
  head = new Batch(); tail = new Batch()
  badges: { p: number[]; uv: number[] } = { p: [], uv: [] }
  axles = AXLES; track = 0.84; end = -2.1; wheel = 0.39; arch = 0.455; tyre: [number, number] = [0.39, 0.158]
  private lines!: Lines
  private waist!: Line; private low!: Line; private shoulder!: Line; private deck!: Line; private wing!: Line
  private roof?: { height: Line; base: Line; edge: Line }

  /** Half the width of the body at a height. */
  side = (y: number, z: number) => {
    const lo = this.low(z), hi = this.shoulder(z), mid = mix(lo, hi, 0.58), w = this.waist(z) + (this.lines.flare ?? 0) * this.axles.reduce((n, a) => n + Math.exp(-(((z - a) / 0.42) ** 2)), 0)
    return w - (y < mid ? 0.07 * ((mid - y) / (mid - lo)) ** 2 : this.lines.lean * Math.min(1, (y - mid) / (hi - mid)) ** 2)
  }
  /** Height of the bodywork, without the roof. */
  top = (x: number, z: number) => {
    const s = this.shoulder(z), edge = this.side(s, z), u = Math.min(1, Math.abs(x) / edge), p = this.lines.square
    return s + (this.deck(z) - s) * (1 - u ** p) ** (1 / p) + this.wing(z) * Math.exp(-(((Math.abs(x) - (this.lines.wing?.[0] ?? 0)) / 0.17) ** 2))
  }
  /** Height of the roof and windows. */
  over = (x: number, z: number) => {
    const { height, base, edge } = this.roof!, foot = this.top(base(z), z) - 0.03, rim = mix(foot, height(z), 0.84), u = Math.min(1, Math.abs(x) / edge(z))
    return rim + (height(z) - rim) * (1 - u ** 3) ** (1 / 3)
  }

  /** Joins rings of points into a surface, on both sides of the car. Each ring goes from the middle underneath, out and up to the middle on top. */
  private skin(rings: V[][], pick: Pick) {
    const lots = new Map<Batch, Map<Colour, number[]>>()
    const lot = ([b, c]: [Batch, Colour]) => { let m = lots.get(b); if (!m) lots.set(b, m = new Map()); let p = m.get(c); if (!p) m.set(c, p = []); return p }
    for (let k = 0; k < rings.length - 1; k++) for (let j = 0; j < rings[k].length - 1; j++) {
      const a = rings[k][j], b = rings[k][j + 1], c = rings[k + 1][j + 1], d = rings[k + 1][j], p = lot(pick(k, j))
      for (const [q, r, s] of [[a, b, c], [a, c, d]]) { p.push(...q, ...r, ...s); p.push(-q[0], q[1], q[2], -s[0], s[1], s[2], -r[0], r[1], r[2]) }
    }
    for (const [b, m] of lots) for (const [c, p] of m) b.add(solid(p), c)
  }
  body(l: Lines) {
    this.lines = l; this.tyre = l.tyre; this.wheel = l.tyre[0]; this.arch = this.wheel + 0.09; this.axles = l.axles ?? AXLES; this.track = l.track ?? this.track; this.end = l.z[0]; [this.waist, this.low, this.shoulder, this.deck] = [l.waist, l.low, l.shoulder, l.deck].map(line); this.wing = line(l.wing?.[1] ?? 0)
    const WHEEL = this.wheel, ARCH = this.arch, holes = l.bare ? [] : this.axles, pit = l.pit ?? [9, 9], [z0, z1] = l.z, across = [0.985, 0.95, 0.89, 0.8, 0.7, 0.62, 0.62, 0.45, 0.25, 0], FIRST = 10 + 6
    // Slices are closer round the arches. There are two in the same place where an arch or the cockpit starts, one each side of the step.
    const cuts: { z: number; arch: number; pit: boolean }[] = [], inPit = (z: number) => z > pit[0] && z < pit[1]
    for (const a of holes) for (const t of steps(0, Math.PI, 14)) cuts.push({ z: a - Math.cos(t) * ARCH, arch: a, pit: false })
    for (const a of holes) for (const s of [-1, 1]) cuts.push({ z: a + s * (ARCH + 1e-5), arch: NaN, pit: false })
    l.pit?.forEach((z, i) => { for (const s of [-1, 1]) cuts.push({ z: z + s * 1e-5, arch: NaN, pit: i ? s < 0 : s > 0 }) })
    for (const z of steps(z0, z1, 40)) if (cuts.every(c => Math.abs(c.z - z) > 0.025)) cuts.push({ z, arch: holes.find(a => Math.abs(a - z) < ARCH) ?? NaN, pit: inPit(z) })
    cuts.sort((a, b) => a.z - b.z)
    const slice = ({ z, arch, pit }: typeof cuts[number]): V[] => {
      const lo = this.low(z), hi = this.shoulder(z), e = Number.isNaN(arch) ? lo : Math.max(lo, WHEEL + Math.sqrt(Math.max(0, ARCH ** 2 - (z - arch) ** 2))), out = this.side(hi, z), well = Math.min(WELL, this.side(lo, z) * 0.8)
      return [[0, lo, z], [well, lo, z], [well, e > lo ? Math.min(e, this.top(well, z) - 0.03) : e, z], ...steps(e, hi, 6).map((y): V => [this.side(y, z), y, z]), ...across.map((u, i): V => [u * out, pit && i > 5 ? l.floor ?? 0.5 : this.top(u * out, z), z])]
    }
    const rings = cuts.map(slice), ends = (at: number, way: number) => steps(0, Math.PI / 2, 5).slice(1).map(t => { // the nose and tail are rounded off
      const r = 0.1, cy = (this.low(at) + this.deck(at)) / 2, pull = r * (1 - Math.cos(t)), w = this.waist(at), h = (this.deck(at) - this.low(at)) / 2
      return slice({ z: at, arch: NaN, pit: false }).map(([x, y]): V => [x * (1 - pull / w), cy + (y - cy) * (1 - pull / h), at + way * r * Math.sin(t)])
    })
    const back = ends(z0, -1).reverse(), front = ends(z1, 1), flat = (r: V[]): V[] => r.map(([, , z]) => [0, (this.low(z) + this.deck(z)) / 2, z])
    const all = [flat(back[0]), ...back, ...rings, ...front, flat(front[front.length - 1])], skip = back.length + 1
    this.skin(all, (k, j) => j < 3 && k > back.length && k < all.length - front.length - 1 ? [this.trim, BLACK] : j >= FIRST - 1 && (cuts[k - skip]?.pit || cuts[k + 1 - skip]?.pit) ? [this.trim, 0x33343c] : [this.paint, BODY])
    for (const a of holes) this.onSide(steps(0.08, Math.PI - 0.08, 18).map(t => [a - Math.cos(t) * (ARCH + 0.02), WHEEL + Math.sin(t) * (ARCH + 0.02)]), 0.04, this.paint, shade(BODY, 0.72), 0.01)
    return this
  }
  cabin(t: Top) {
    const height = line(t.height), base = line(t.base), edge = line(t.edge), within = (r: [number, number] | undefined, z: number) => !!r && z > r[0] && z < r[1]
    this.roof = { height, base, edge }
    const marks = [...t.z, ...t.screen, ...(t.rear ?? []), ...t.sides.flat()], cuts = [...marks, ...steps(...t.z, 30).filter(z => marks.every(m => Math.abs(m - z) > 0.03))].sort((a, b) => a - b)
    const rings = cuts.map(z => {
      const foot = this.top(base(z), z) - 0.03, rim = this.over(edge(z), z)
      return [...[0, 0.1, 0.3, 0.6, 0.88, 1].map((v): V => [mix(base(z), edge(z), v) + 0.025 * Math.sin(v * Math.PI), mix(foot, rim, v), z]), ...[0.985, 0.95, 0.88, 0.74, 0.6, 0.45, 0.3, 0].map((u): V => [u * edge(z), this.over(u * edge(z), z), z])]
    })
    this.skin(rings, (k, j) => {
      const z = (cuts[k] + cuts[k + 1]) / 2
      return j > 0 && j < 4 && t.sides.some(s => within(s, z)) || j > 7 && (within(t.screen, z) || within(t.rear, z)) ? [this.glass, SMOKE] : t.cap !== undefined && j > 4 ? [this.shine, t.cap] : [this.paint, BODY]
    })
    // Black rubber round the windscreen, and two wipers.
    const [a, b] = t.screen, up = (x: number, z: number, lift = 0.02): V => [x, this.over(x, z) + lift, z]
    pair(s => this.rod(up(s * 0.22 + 0.2, b - 0.04), up(s * 0.22 - 0.2, mix(a, b, 0.74)), 0.011, this.trim, BLACK))
    return this
  }

  /** A strip of paint or a gap between panels that follows the bodywork, through [z, y] on both sides. */
  onSide(path: [number, number][], wide: number, b = this.trim, colour: Colour = BLACK, lift = 0.009) {
    this.strip(path, wide, (z, y, s) => [s * (this.side(y, z) + lift), y, z], b, colour); return this
  }
  /** The same on top, through [x, z]. `both` repeats it on the other side. */
  onTop(path: [number, number][], wide: number, b = this.trim, colour: Colour = BLACK, both = true, height = this.top) {
    const lift = b === this.shine ? 0.007 : 0.011 // gaps between panels go over stripes
    this.strip(path, wide, (x, z, s) => [s * x, height(x, z) + lift, z], b, colour, both); return this
  }
  private strip(path: [number, number][], wide: number, at: (u: number, v: number, side: number) => V, b: Batch, colour: Colour, both = true) {
    const fine = path.flatMap(([u, v], i) => { if (!i) return [[u, v]]; const [a, c] = path[i - 1], n = Math.ceil(Math.hypot(u - a, v - c) / 0.07); return steps(0, 1, n).slice(1).map(t => [mix(a, u, t), mix(c, v, t)]) })
    const across = Math.max(1, Math.ceil(wide / 0.08))
    for (const s of both ? [-1, 1] : [1]) {
      const rows = fine.map(([u, v], i) => { const [a, c] = fine[Math.max(0, i - 1)], [e, f] = fine[Math.min(fine.length - 1, i + 1)], l = Math.hypot(e - a, f - c) || 1; return steps(-wide / 2, wide / 2, across).map(o => at(u - (f - c) / l * o, v + (e - a) / l * o, s)) })
      b.add(sheet(rows), colour)
    }
  }
  /** White circles for the number: one lying on top, read from behind, and one on each door. */
  number(top: [z: number, r: number, on: 'roof' | 'body'], door: [z: number, y: number, r: number]) {
    const { p, uv } = this.badges, n = 8, [tz, tr, on] = top, [dz, dy, dr] = door, up = on === 'roof' ? this.over : this.top
    const patch = (at: (u: number, v: number) => V) => { for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (const [a, b] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) { p.push(...at(a / n * 2 - 1, b / n * 2 - 1)); uv.push(a / n, b / n) } }
    patch((u, v) => [-u * tr, up(u * tr, tz + v * tr) + 0.018, tz + v * tr])
    pair(s => patch((u, v) => [s * (this.side(dy + v * dr, dz - s * u * dr) + 0.014), dy + v * dr, dz - s * u * dr]))
    return this
  }

  /** A box with soft edges. Its `y` is the middle, unlike Batch's boxes. */
  soft(b: Batch, colour: Colour, w: number, h: number, d: number, place: Place = {}, r = Math.min(w, h, d) * 0.32) { b.add(new RoundedBoxGeometry(w, h, d, 2, r), colour, place); return this }
  ring(b: Batch, colour: Colour, r: number, thick: number, place: Place = {}) { b.add(new TorusGeometry(r, thick, 8, 22), colour, place); return this }
  ball(b: Batch, colour: Colour, r: number, place: Place = {}) { b.add(new SphereGeometry(r, 18, 12), colour, place); return this }
  rod(a: V, b: V, r: number, to = this.shine, colour: Colour = CHROME) {
    const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], flat = Math.hypot(x, z)
    to.add(new CylinderGeometry(r, r, Math.hypot(flat, y), 8).translate(0, Math.hypot(flat, y) / 2, 0), colour, { x: a[0], y: a[1], z: a[2], ry: Math.atan2(x, z), rx: Math.atan2(flat, y) }); return this
  }
  /** A round lamp in a chrome ring, facing forwards or (`way` -1) backwards. */
  lamp(b: Batch, x: number, y: number, z: number, r: number, way = 1, rx = 0) {
    pair(s => { b.add(new SphereGeometry(r, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.35, 1), 0xffffff, { x: s * x, y, z, rx: way * Math.PI / 2 + rx }); this.ring(this.shine, CHROME, r, r * 0.13, { x: s * x, y, z, rx }) }); return this
  }
  /** Two seats, a dashboard, somebody in a yellow helmet on the right-hand side, and somebody with a map next to them. */
  crew(z: number, dash: number, seat: Colour = LEATHER) {
    pair(s => this.soft(this.trim, seat, 0.46, 0.14, 0.5, { x: s * 0.32, y: 0.57, z: z + 0.12 }).soft(this.trim, seat, 0.46, 0.56, 0.14, { x: s * 0.32, y: 0.82, z: z - 0.14, rx: -0.16 }))
    this.soft(this.trim, DARK, 1.16, 0.2, 0.22, { y: 0.88, z: dash })
    this.soft(this.trim, 0x3f7f6e, 0.38, 0.44, 0.24, { x: -0.32, y: 0.8, z: z + 0.03, rx: -0.1 }).ball(this.shine, YELLOW, 0.185, { x: -0.32, y: 1.12, z: z + 0.04 })
    this.trim.add(new SphereGeometry(0.19, 14, 6, Math.PI * 0.18, Math.PI * 0.64, Math.PI * 0.38, Math.PI * 0.22), BLACK, { x: -0.32, y: 1.12, z: z + 0.04, ry: 0 })
    this.soft(this.trim, 0x8a4b52, 0.38, 0.44, 0.24, { x: 0.32, y: 0.8, z: z + 0.03, rx: -0.1 }).ball(this.shine, CREAM, 0.185, { x: 0.32, y: 1.12, z: z + 0.04 })
    this.trim.add(new SphereGeometry(0.19, 14, 6, Math.PI * 0.18, Math.PI * 0.64, Math.PI * 0.38, Math.PI * 0.22), BLACK, { x: 0.32, y: 1.12, z: z + 0.04, ry: 0 })
    this.soft(this.trim, CREAM, 0.3, 0.02, 0.24, { x: 0.32, y: 0.92, z: z + 0.36, rx: 0.5 }, 0.008)
    const wheel = dash - 0.2
    this.ring(this.trim, BLACK, 0.16, 0.022, { x: -0.32, y: 0.9, z: wheel, rx: 0.35 })
    pair(s => this.rod([-0.32 + s * 0.2, 0.93, z + 0.06], [-0.32 + s * 0.15, 0.9, wheel], 0.05, this.trim, 0x3f7f6e))
    return this
  }
  /** Does something higher up. */
  up(y: number, f: () => void) { const all = [this.paint, this.trim, this.shine, this.glass, this.head, this.tail]; for (const b of all) b.offset = { y }; f(); for (const b of all) b.offset = undefined; return this }
  /** Gaps round the doors, and handles. */
  doors(back: number, front: number, foot = 0.36, handle: Colour = CHROME) {
    const top = (z: number) => this.shoulder(z) - 0.01, r = 0.08
    this.onSide([[back, top(back)], [back + 0.02, foot + r], [back + 0.02 + r, foot], [front - r, foot], [front, foot + r], [front, top(front)]], 0.02)
    pair(s => this.soft(this.shine, handle, 0.035, 0.035, 0.17, { x: s * (this.side(top(back) - 0.09, back + 0.13) + 0.015), y: top(back) - 0.09, z: back + 0.13 }))
    return this
  }
  mirrors(z: number, y: number, colour: Colour | null = null) {
    pair(s => { const x = this.side(this.shoulder(z), z); this.rod([s * (x - 0.05), y - 0.1, z], [s * (x + 0.07), y, z], 0.016, this.trim, BLACK).soft(colour === null ? this.paint : this.shine, colour ?? BODY, 0.17, 0.11, 0.1, { x: s * (x + 0.12), y, z }).soft(this.shine, 0x9db4be, 0.13, 0.08, 0.02, { x: s * (x + 0.12), y, z: z - 0.045 }) })
    return this
  }
  /** An air scoop on the roof, and an aerial behind it. */
  vent(z: number, y: number) {
    return this.soft(this.paint, BODY, 0.4, 0.1, 0.36, { y: y + 0.04, z, rx: 0.04 }, 0.035).soft(this.trim, BLACK, 0.32, 0.055, 0.03, { y: y + 0.045, z: z + 0.175 }, 0.01).rod([0.4, y - 0.04, z - 0.2], [0.44, y + 0.66, z - 0.52], 0.009, this.trim, BLACK)
  }
  /** Extra lamps across the front, in a box on the bonnet or `bare` on a bar. */
  pod(z: number, y: number, xs: number[], r: number, bare = false) {
    const wide = xs[xs.length - 1] + r + 0.05, mid = y + r * 0.7
    if (bare) this.rod([-wide, mid, z - 0.04], [wide, mid, z - 0.04], 0.022)
    else this.soft(this.paint, BODY, wide * 2, r * 2 + 0.08, 0.2, { y: mid, z: z - 0.02 }, 0.06).soft(this.trim, BLACK, wide * 2 - 0.06, r * 2 + 0.02, 0.03, { y: mid, z: z + 0.075 }, 0.012)
    for (const x of xs) { this.lamp(this.head, x, mid, z + (bare ? 0.02 : 0.095), r); if (bare) pair(s => this.ball(this.shine, CHROME, r * 0.94, { x: s * x, y: mid, z: z + 0.015, sz: 0.6 })) }
    return this
  }
  /** Mud flaps, for all the good they do. */
  flaps(colour: Colour) { for (const a of this.axles) pair(s => this.soft(this.trim, colour, 0.32, 0.3, 0.03, { x: s * (this.track + 0.02), y: this.wheel * 0.62, z: a - this.arch - 0.03, rx: 0.12 }, 0.012)); return this }
  plates(front: V, back: V) { return this.soft(this.trim, 0xffffff, 0.5, 0.12, 0.025, { x: front[0], y: front[1], z: front[2] }, 0.01).soft(this.trim, YELLOW, 0.5, 0.12, 0.025, { x: back[0], y: back[1], z: back[2] }, 0.01) }
  pipes(x: number, y: number, z: number, r = 0.055) { pair(s => { this.shine.add(new CylinderGeometry(r, r, 0.26, 14, 1, true), CHROME, { x: s * x, y, z, rx: Math.PI / 2 }); this.trim.add(new CylinderGeometry(r * 0.86, r * 0.86, 0.02, 14), BLACK, { x: s * x, y, z: z - 0.1, rx: Math.PI / 2 }) }); return this }
}
const solid = (p: number[]) => { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); return g }
/** Rows of points as a surface that faces away from the middle of the car. */
function sheet(rows: V[][]) {
  const p: number[] = []
  const tri = (a: V, b: V, c: V) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    p.push(...a, ...((u[1] * v[2] - u[2] * v[1]) * a[0] + (u[2] * v[0] - u[0] * v[2]) * (a[1] - 0.3) > 0 ? [...b, ...c] : [...c, ...b]))
  }
  for (let k = 0; k < rows.length - 1; k++) for (let j = 0; j < rows[k].length - 1; j++) { tri(rows[k][j], rows[k][j + 1], rows[k + 1][j + 1]); tri(rows[k][j], rows[k + 1][j + 1], rows[k + 1][j]) }
  return solid(p)
}

/** A spare wheel lying flat, or standing up if it's turned. */
const spare = (k: Kit, r: number, place: Place, hub: Colour = CREAM) => { const { y = 0 } = place; k.trim.cylinder(0x1d1e23, r, r * 0.55, place, 24).cylinder(hub, r * 0.56, r * 0.57, { ...place, y: y - r * 0.01 }, 20).cylinder(BLACK, r * 0.2, r * 0.6, { ...place, y: y - r * 0.02 }, 12) }

const BODIES: Record<Model, (k: Kit) => void> = {
  /** A desert pickup: half racing car, half somebody's work van. */
  clementine(k) {
    k.body({
      z: [-2.14, 2.14], square: 5, lean: 0.07, flare: 0.13, tyre: [0.5, 0.2], axles: [-1.4, 1.42], track: 0.96, pit: [-0.5, 0.62], floor: 0.8,
      waist: [[-2.14, 0.84], [-1.5, 0.93], [0, 0.88], [1.4, 0.93], [1.8, 0.86], [2.14, 0.68]], low: [[-2.14, 0.8], [-1.9, 0.62], [-0.9, 0.5], [0.9, 0.5], [1.8, 0.62], [2.14, 0.76]],
      shoulder: [[-2.14, 1.2], [-0.6, 1.22], [0.6, 1.18], [1.4, 1.14], [2.14, 0.96]], deck: [[-2.14, 1.24], [-0.6, 1.26], [0.6, 1.27], [1.3, 1.22], [2.14, 1.0]],
    }).cabin({ z: [-0.72, 1.02], height: [[-0.72, 1.24], [-0.6, 1.76], [-0.3, 1.86], [0.14, 1.84], [1.02, 1.22]], base: [[-0.72, 0.76], [0.3, 0.77], [1.02, 0.7]], edge: [[-0.72, 0.6], [0.1, 0.61], [1.02, 0.64]], screen: [0.18, 0.94], sides: [[-0.52, 0.56]] })
    k.up(0.32, () => k.crew(-0.24, 0.46, 0x2f3038)).doors(-0.54, 0.6, 0.64, BLACK).mirrors(0.6, 1.38, BLACK)
    // The back of it: a cage, two spares, and nowhere to put the shopping.
    k.soft(k.trim, 0x33343c, 1.42, 0.06, 1.24, { y: 1.265, z: -1.42 }, 0.02)
    pair(s => k.rod([s * 0.62, 1.2, -0.74], [s * 0.62, 1.86, -0.8], 0.04, k.trim, BLACK).rod([s * 0.62, 1.86, -0.8], [s * 0.7, 1.24, -2.02], 0.04, k.trim, BLACK)); k.rod([-0.62, 1.86, -0.8], [0.62, 1.86, -0.8], 0.04, k.trim, BLACK)
    pair(s => spare(k, 0.42, { x: s * 0.36, y: 1.3, z: -1.44, rx: -0.12 }, YELLOW))
    k.onSide([[-2.02, 0.98], [-0.9, 0.96], [0.2, 0.86], [1.0, 0.72]], 0.15, k.shine, CREAM).onSide([[-1.98, 0.84], [-0.86, 0.82], [0.86, 0.6]], 0.05, k.shine, YELLOW)
    k.onTop([[0.32, 1.06], [0.3, 2.06]], 0.24, k.shine, CREAM).onTop([[0.7, 1.04], [0.62, 1.7], [0.5, 2.04], [0, 2.06]], 0.018)
    k.soft(k.paint, BODY, 0.44, 0.12, 0.44, { y: 1.27, z: 1.36, rx: 0.12 }, 0.05).soft(k.trim, BLACK, 0.36, 0.06, 0.03, { y: 1.27, z: 1.58, rx: 0.12 }, 0.012)
    k.up(0, () => k.pod(0.2, 1.92, [0.16, 0.46], 0.115, true)).vent(-0.36, 1.86)
    pair(s => k.soft(k.head, 0xffffff, 0.34, 0.15, 0.08, { x: s * 0.52, y: 0.98, z: 2.21, ry: s * 0.18 }, 0.03).soft(k.tail, 0xffffff, 0.16, 0.3, 0.06, { x: s * 0.72, y: 1.04, z: -2.24 }, 0.03))
    k.soft(k.trim, BLACK, 0.64, 0.14, 0.05, { y: 0.98, z: 2.23 }, 0.02).soft(k.trim, 0x8f959d, 1.3, 0.34, 0.06, { y: 0.66, z: 2.1, rx: -0.55 }, 0.02) // a skid plate
    pair(s => k.rod([s * 0.5, 0.62, 2.16], [s * 0.5, 0.98, 2.36], 0.04).rod([s * 0.5, 0.98, 2.36], [0, 0.98, 2.4], 0.04)); k.soft(k.trim, BLACK, 1.5, 0.16, 0.1, { y: 0.8, z: -2.22 }, 0.03)
    k.flaps(YELLOW).plates([0, 0.84, 2.26], [0, 1.02, -2.25]).pipes(0.4, 0.68, -2.2, 0.075).number([-0.12, 0.31, 'roof'], [0.04, 0.88, 0.24])
  },
  /** Four wheels, an engine, and as little as possible in between. */
  dustin(k) {
    k.body({
      z: [-1.5, 1.72], square: 3, lean: 0.06, tyre: [0.47, 0.21], axles: [-1.32, 1.5], track: 0.98, bare: true, pit: [-0.72, 0.62], floor: 0.6,
      waist: [[-1.5, 0.46], [-0.8, 0.66], [0.3, 0.66], [1.1, 0.5], [1.72, 0.3]], low: [[-1.5, 0.62], [-0.9, 0.42], [0.8, 0.42], [1.72, 0.66]],
      shoulder: [[-1.5, 0.88], [-0.7, 0.96], [0.5, 0.92], [1.72, 0.84]], deck: [[-1.5, 0.94], [-0.7, 1.0], [0.55, 1.12], [1.1, 1.06], [1.72, 0.9]],
    })
    k.up(0.14, () => k.crew(-0.26, 0.52, RED))
    const tube = (a: V, b: V, r = 0.036) => pair(s => k.rod([a[0] * s, a[1], a[2]], [b[0] * s, b[1], b[2]], r, k.paint, BODY)), bar = (x: number, y: number, z: number, r = 0.036) => k.rod([-x, y, z], [x, y, z], r, k.paint, BODY)
    tube([0.62, 0.94, 0.72], [0.52, 1.66, 0.12]); tube([0.52, 1.66, 0.12], [0.52, 1.7, -0.66]); tube([0.52, 1.7, -0.66], [0.6, 0.9, -0.8]); tube([0.52, 1.7, -0.66], [0.4, 0.92, -1.78]); tube([0.63, 1.0, 0.5], [0.64, 1.16, -0.72]); tube([0.64, 1.16, -0.72], [0.4, 0.92, -1.78])
    bar(0.52, 1.66, 0.12); bar(0.52, 1.7, -0.66); bar(0.4, 0.92, -1.78); k.rod([-0.5, 1.68, -0.6], [0.5, 1.67, 0.08], 0.026, k.paint, BODY).rod([0.5, 1.68, -0.6], [-0.5, 1.67, 0.08], 0.026, k.paint, BODY)
    k.soft(k.shine, CREAM, 1.0, 0.03, 0.72, { y: 1.73, z: -0.28, rx: 0.05 }, 0.012) // a roof, for the shade
    // Arms out to the wheels, with a spring on each.
    for (const z of [-1.32, 1.5]) { for (const o of [-0.2, 0.2]) tube([0.36, 0.56, z + o], [0.92, 0.47, z], 0.03); pair(s => { k.rod([s * 0.42, 1.0, z - 0.06], [s * 0.82, 0.5, z], 0.055, k.shine, RED).rod([s * 0.42, 1.0, z - 0.06], [s * 0.86, 0.46, z], 0.026) }) }
    // The engine, out in the fresh air.
    k.soft(k.trim, 0x3b4048, 0.56, 0.36, 0.5, { y: 0.96, z: -1.32 }, 0.05).soft(k.shine, STEEL, 0.3, 0.2, 0.3, { y: 1.2, z: -1.3 }, 0.05); k.shine.cylinder(CHROME, 0.17, 0.14, { y: 1.3, z: -1.3 }, 18); k.trim.cylinder(RED, 0.18, 0.03, { y: 1.44, z: -1.3 }, 18)
    pair(s => { k.rod([s * 0.26, 0.9, -1.3], [s * 0.42, 0.72, -1.9], 0.05).rod([s * 0.42, 0.72, -1.9], [s * 0.42, 1.06, -2.12], 0.06); for (const o of [-0.12, 0.08]) k.rod([s * 0.2, 0.98, -1.34 + o], [s * 0.36, 0.78, -1.5 + o], 0.03) })
    k.onSide([[-0.7, 0.62], [0.9, 0.62]], 0.07, k.shine, CREAM).onTop([[0, 0.72], [0, 1.66]], 0.2, k.shine, RED, false).onTop([[0.17, 0.72], [0.15, 1.6]], 0.05, k.shine, CREAM)
    k.pod(0.2, 1.72, [0.14, 0.4], 0.1, true); k.lamp(k.head, 0.24, 0.92, 1.76, 0.13); pair(s => k.ball(k.shine, CHROME, 0.12, { x: s * 0.24, y: 0.92, z: 1.74, sz: 0.7 }).lamp(k.tail, 0.34, 1.02, -1.8, 0.06, -1))
    tube([0.28, 0.6, 1.7], [0.3, 0.84, 2.02], 0.034); bar(0.3, 0.84, 2.02); k.soft(k.trim, 0x8f959d, 0.7, 0.03, 0.6, { y: 0.56, z: 1.76, rx: -0.5 }, 0.01)
    k.rod([-0.56, 1.66, -0.66], [-0.62, 2.7, -0.92], 0.01, k.trim, BLACK); k.soft(k.shine, RED, 0.02, 0.2, 0.34, { x: -0.62, y: 2.6, z: -1.08 }, 0.008) // so that people can see it coming
    k.number([1.14, 0.22, 'body'], [-0.06, 0.72, 0.2])
  },
  /** Older than most of the roads, and never been stopped by the lack of one. */
  gladys(k) {
    k.body({
      z: [-2.02, 2.06], square: 12, lean: 0.04, flare: 0.05, tyre: [0.46, 0.17], axles: [-1.3, 1.36], track: 0.9, pit: [-1.7, 0.6], floor: 0.8,
      waist: [[-2.02, 0.86], [-1.8, 0.9], [1.6, 0.9], [2.06, 0.84]], low: [[-2.02, 0.66], [-1.8, 0.54], [1.8, 0.54], [2.06, 0.64]], shoulder: [[-2.02, 1.18], [0.6, 1.18], [2.06, 1.12]], deck: [[-2.02, 1.22], [0.6, 1.23], [2.06, 1.17]],
    }).cabin({ z: [-1.99, 0.86], rear: [-1.975, -1.91], cap: 0xf6f0e2, height: [[-1.99, 1.2], [-1.9, 1.84], [-1.7, 1.96], [0.4, 1.96], [0.56, 1.9], [0.86, 1.22]], base: 0.8, edge: 0.75, screen: [0.56, 0.84], sides: [[-1.82, -1.12], [-1.0, -0.3], [-0.2, 0.46]] })
    k.up(0.34, () => k.crew(-0.06, 0.46, 0x6b5138)).doors(-0.26, 0.6, 0.6).mirrors(0.66, 1.42, CHROME).onSide([[-1.06, 1.16], [-1.06, 0.98]], 0.018)
    pair(s => k.soft(k.trim, 0x3a3c44, 0.14, 0.09, 2.0, { x: s * 0.94, y: 0.52, z: 0.02 }, 0.03)) // steps
    k.onSide([[-1.96, 0.9], [2.0, 0.9]], 0.09, k.shine, 0xf6f0e2).onTop([[0.52, 0.92], [0.5, 2.0]], 0.02).onTop([[0.86, 0.94], [0.84, 2.0]], 0.02)
    // Everything that anybody could need, on the roof.
    pair(s => { k.rod([s * 0.68, 2.12, -1.8], [s * 0.68, 2.12, 0.36], 0.028, k.trim, BLACK); for (const z of [-1.8, -1.1, -0.4, 0.34]) k.rod([s * 0.68, 1.94, z], [s * 0.68, 2.12, z], 0.022, k.trim, BLACK) }); for (const z of [-1.8, -1.36, -0.92, -0.48, -0.04, 0.36]) k.rod([-0.68, 2.1, z], [0.68, 2.1, z], 0.02, k.trim, BLACK)
    spare(k, 0.42, { x: -0.18, y: 2.12, z: -0.1 }); for (const [x, c] of [[-0.42, RED], [-0.1, 0x5f7f58], [0.22, 0x5f7f58]] as const) k.soft(k.trim, c, 0.26, 0.4, 0.18, { x, y: 2.32, z: -1.6 }, 0.04).soft(k.trim, BLACK, 0.12, 0.05, 0.05, { x, y: 2.55, z: -1.6 }, 0.02)
    k.soft(k.trim, 0x8a6547, 0.62, 0.3, 0.42, { x: 0.28, y: 2.28, z: -1.04, ry: 0.1 }, 0.03).soft(k.trim, 0x3f8f86, 0.7, 0.16, 0.2, { x: -0.24, y: 2.2, z: -0.98, ry: -0.12 }, 0.07).soft(k.trim, 0xd98f4a, 1.1, 0.14, 0.16, { x: 0.02, y: 2.19, z: -0.72 }, 0.06)
    k.rod([0.92, 1.1, 0.86], [0.92, 1.2, 0.66], 0.05, k.trim, BLACK).rod([0.88, 1.18, 0.66], [0.8, 2.06, 0.46], 0.045, k.trim, BLACK).soft(k.trim, BLACK, 0.14, 0.16, 0.12, { x: 0.8, y: 2.12, z: 0.5 }, 0.04) // a snorkel, just in case
    k.trim.cylinder(0x1d1e23, 0.42, 0.2, { y: 1.28, z: -2.12, rx: -Math.PI / 2 }, 24); k.shine.cylinder(CREAM, 0.24, 0.22, { y: 1.28, z: -2.12, rx: -Math.PI / 2 }, 20)
    k.soft(k.trim, BLACK, 0.9, 0.34, 0.05, { y: 0.92, z: 2.15 }, 0.03); for (let i = 0; i < 6; i++) k.soft(k.shine, CREAM, 0.05, 0.32, 0.05, { x: -0.35 + i * 0.14, y: 0.92, z: 2.17 }, 0.015); k.lamp(k.head, 0.62, 0.94, 2.17, 0.15); pair(s => k.soft(k.trim, 0xff9d2e, 0.1, 0.08, 0.05, { x: s * 0.64, y: 0.72, z: 2.14 }, 0.02).soft(k.tail, 0xffffff, 0.12, 0.26, 0.05, { x: s * 0.74, y: 0.94, z: -2.13 }, 0.02))
    k.soft(k.shine, CHROME, 1.76, 0.16, 0.14, { y: 0.58, z: 2.2 }, 0.03).soft(k.shine, CHROME, 1.7, 0.14, 0.12, { y: 0.6, z: -2.16 }, 0.03); k.trim.cylinder(0x3b4048, 0.11, 0.5, { x: -0.25, y: 0.72, z: 2.24, rz: -Math.PI / 2 }, 14); k.ring(k.trim, RED, 0.07, 0.022, { y: 0.56, z: 2.32 }) // a winch
    k.up(0, () => k.pod(0.6, 2.06, [0.2, 0.54], 0.11, true)).flaps(DARK).plates([0, 0.58, 2.28], [0.5, 0.8, -2.14]).number([1.44, 0.28, 'body'], [0.16, 0.84, 0.25])
  },
  /** They asked for the biggest one that would fit on the road, and then took the road away. */
  tiny(k) {
    k.body({
      z: [-2.3, 2.26], square: 16, lean: 0.03, flare: 0.04, tyre: [0.62, 0.23], axles: [-1.34, 1.36], track: 0.96,
      waist: [[-2.3, 1.02], [0.6, 1.04], [2.26, 1.0]], low: [[-2.3, 0.94], [2.1, 0.8], [2.26, 0.86]], shoulder: [[-2.3, 2.56], [2.0, 2.52], [2.26, 2.36]], deck: [[-2.3, 2.6], [2.0, 2.58], [2.26, 2.42]],
    })
    // The cab, up to the gap, and a big square box behind it.
    k.onSide([[0.62, 2.5], [0.62, 0.9]], 0.07).onTop([[0, 0.62], [0.98, 0.62]], 0.07).onSide([[0.78, 2.36], [0.78, 1.24], [1.9, 1.24], [2.02, 1.5], [2.02, 2.36], [0.78, 2.36]], 0.022)
    const pane = (w: number, h: number, d: number, place: Place) => k.soft(k.trim, BLACK, w + 0.08, h + 0.08, d, place, 0.03).soft(k.shine, 0x3d5564, w, h, d + 0.03, place, 0.03)
    pane(1.66, 0.66, 0.04, { y: 1.98, z: 2.35, rx: -0.03 }); pair(s => pane(0.04, 0.6, 0.86, { x: s * 1.045, y: 1.98, z: 1.42 }))
    pair(s => { k.rod([s * 0.3 + 0.3, 1.66, 2.4], [s * 0.3 - 0.1, 2.1, 2.4], 0.014, k.trim, BLACK).rod([s * 1.02, 2.2, 2.1], [s * 1.3, 2.16, 2.24], 0.024, k.trim, BLACK).soft(k.trim, BLACK, 0.12, 0.5, 0.22, { x: s * 1.32, y: 1.9, z: 2.24 }, 0.05) })
    k.soft(k.trim, BLACK, 1.8, 0.16, 0.36, { y: 2.6, z: 2.2, rx: 0.2 }, 0.05) // a peak
    for (const x of [0.16, 0.48, 0.8]) k.lamp(k.head, x, 2.78, 2.02, 0.125); k.rod([-0.96, 2.76, 1.96], [0.96, 2.76, 1.96], 0.04, k.trim, BLACK)
    k.onSide([[-2.26, 1.1], [0.52, 1.1]], 0.1, k.shine, CREAM).onSide([[-2.24, 2.36], [-0.7, 2.36], [0.5, 1.3]], 0.2, k.shine, CREAM).onSide([[-2.24, 2.14], [-0.86, 2.14], [0.28, 1.1]], 0.07, k.shine, YELLOW).onSide([[0.72, 1.06], [2.1, 1.06]], 0.1, k.shine, CREAM)
    for (let i = 0; i < 4; i++) k.onTop([[0, -1.9 + i * 0.62], [0.9, -1.9 + i * 0.62]], 0.03)
    k.soft(k.trim, BLACK, 1.3, 0.3, 0.06, { y: 1.34, z: 2.34 }, 0.04); for (let i = 0; i < 3; i++) k.soft(k.shine, STEEL, 1.2, 0.03, 0.05, { y: 1.26 + i * 0.09, z: 2.37 }, 0.01)
    k.soft(k.trim, 0x3a3c44, 2.06, 0.42, 0.26, { y: 0.84, z: 2.28 }, 0.06); pair(s => k.soft(k.head, 0xffffff, 0.36, 0.17, 0.06, { x: s * 0.72, y: 0.9, z: 2.41 }, 0.03).soft(k.trim, 0xff9d2e, 0.1, 0.17, 0.06, { x: s * 0.46, y: 0.9, z: 2.41 }, 0.02).ring(k.shine, YELLOW, 0.08, 0.026, { x: s * 0.24, y: 0.74, z: 2.42 }))
    k.soft(k.trim, 0x3a3c44, 2.0, 0.24, 0.16, { y: 0.92, z: -2.36 }, 0.04); pair(s => { k.soft(k.tail, 0xffffff, 0.34, 0.14, 0.06, { x: s * 0.72, y: 0.94, z: -2.45 }, 0.02); for (let i = 0; i < 4; i++) k.soft(k.trim, BLACK, 0.03, 0.06, 0.7, { x: s * (k.side(1.5, -1.6) + 0.01), y: 1.42 + i * 0.13, z: -1.64 }, 0.012) })
    k.trim.cylinder(0x1d1e23, 0.52, 0.26, { x: 0, y: 1.7, z: -2.34, rx: -Math.PI / 2 }, 26); k.shine.cylinder(YELLOW, 0.3, 0.28, { x: 0, y: 1.7, z: -2.34, rx: -Math.PI / 2 }, 20)
    pair(s => { k.soft(k.shine, STEEL, 0.34, 0.36, 0.9, { x: s * 0.78, y: 0.76, z: 0.0 }, 0.08); k.shine.cylinder(CHROME, 0.08, 1.7, { x: s * 0.94, y: 1.3, z: 0.55 }, 12); k.trim.cylinder(BLACK, 0.085, 0.1, { x: s * 0.94, y: 2.98, z: 0.55 }, 12) })
    k.flaps(RED).plates([0, 0.98, 2.42], [0, 1.18, -2.34]).number([-0.5, 0.62, 'body'], [1.38, 1.44, 0.26])
  },
}

/** A different wheel for each: how many spokes, how wide each is, and its colour. */
const WHEELS: Record<Model, [spokes: number, wide: number, colour: number]> = { clementine: [6, 0.1, 0xffbe3d], dustin: [8, 0.06, 0xf3ead6], gladys: [12, 0.07, 0xf3ead6], tiny: [5, 0.16, 0xe9edf0] }
function wheel([spokes, wide, colour]: typeof WHEELS[Model], [r, half]: [number, number]) {
  const b = new Batch(), lay = { rz: Math.PI / 2 }, spin = (c: number, p: [r: number, x: number][]) => b.add(new LatheGeometry(p.map(([u, x]) => new Vector2(u, x)), 32), c, lay), hub = r * 0.56, h = half
  spin(0x1d1e23, [[hub * 1.1, -h * 0.88], [r * 0.85, -h], [r * 0.95, -h * 0.92], [r, -h * 0.68], [r, h * 0.68], [r * 0.95, h * 0.92], [r * 0.85, h], [hub * 1.1, h * 0.88]])
  for (let i = 0; i < 18; i++) pair(s => { const a = (i + (s > 0 ? 0.5 : 0)) / 18 * Math.PI * 2; b.box(0x2a2b31, h * 0.86, 0.045, r * 0.15, { x: s * h * 0.5, y: Math.cos(a) * r * 0.99, z: Math.sin(a) * r * 0.99, rx: a }) }) // knobbles
  pair(s => { spin(colour, s < 0 ? [[hub * 0.94, h * 0.5], [hub * 0.97, h * 0.8], [hub * 1.06, h * 0.94], [hub * 1.12, h * 0.88]] : [[hub * 1.12, -h * 0.88], [hub * 1.06, -h * 0.94], [hub * 0.97, -h * 0.8], [hub * 0.94, -h * 0.5]]); b.cylinder(CHROME, hub * 0.2, h, { rz: s * -Math.PI / 2 }, 12) })
  b.cylinder(0x2b2c33, hub * 0.97, 0.04, { x: 0.02, rz: Math.PI / 2 }, 28).cylinder(STEEL, hub * 0.7, 0.09, { x: 0.045, rz: Math.PI / 2 }, 24).cylinder(colour, hub * 0.32, h * 1.5, { x: h * 0.75, rz: Math.PI / 2 }, 16)
  for (let i = 0; i < spokes; i++) pair(s => { const a = i / spokes * Math.PI * 2; b.box(colour, 0.03, hub, wide, { x: s * h * 0.66, rx: a }) })
  return toCreasedNormals(b.geometry(), 0.7)
}

interface Built { paint: BufferGeometry; trim: BufferGeometry; shine: BufferGeometry; glass: BufferGeometry; head: BufferGeometry; tail: BufferGeometry; badges: BufferGeometry; wheel: BufferGeometry; axles: number[]; track: number; end: number; radius: number }
const built = new Map<Model, Built>() // each car is only made once; its colour and number are added when it's drawn
function build(id: Model) {
  let c = built.get(id)
  if (!c) {
    const k = new Kit(), smooth = (b: Batch) => toCreasedNormals(b.geometry(), 0.62)
    BODIES[id](k)
    const badges = solid(k.badges.p); badges.setAttribute('uv', new BufferAttribute(new Float32Array(k.badges.uv), 2)); badges.computeVertexNormals()
    built.set(id, c = { paint: smooth(k.paint), trim: smooth(k.trim), shine: smooth(k.shine), glass: smooth(k.glass), head: k.head.geometry(), tail: k.tail.geometry(), badges, wheel: wheel(WHEELS[id], k.tyre), axles: k.axles, track: k.track, end: k.end, radius: k.wheel })
  }
  return c
}
const flames = (() => { let g: BufferGeometry | undefined; return () => {
  if (!g) { const b = new Batch(); pair(s => b.cone(0xffd27a, 0.15, 1.3, { x: s * 0.42, y: 0.32, z: -2.2, rx: -Math.PI / 2 }, 9).cone(0xff7a3d, 0.21, 0.8, { x: s * 0.42, y: 0.32, z: -2.2, rx: -Math.PI / 2 }, 9)); g = b.geometry() }
  return g
} })()

/** What each surface does to the bodywork: the colour of it, how much sticks each second, and how dirty it can make a car. Water washes it off again. */
export const GRIME: Record<Surface, { colour: number; rate: number; most: number }> = {
  mud: { colour: 0x452b18, rate: 0.32, most: 1 }, track: { colour: 0x9a7650, rate: 0.022, most: 0.7 }, sand: { colour: 0xcda06a, rate: 0.024, most: 0.65 }, grass: { colour: 0x6a5a34, rate: 0.016, most: 0.5 },
  ash: { colour: 0x4a434c, rate: 0.03, most: 0.75 }, rock: { colour: 0x6b645e, rate: 0, most: 0 }, snow: { colour: 0xe6edf8, rate: 0.012, most: 0.4 }, ice: { colour: 0xe6edf8, rate: 0, most: 0 },
  tarmac: { colour: 0, rate: 0, most: 0 }, wood: { colour: 0, rate: 0, most: 0 }, lava: { colour: 0x1c1416, rate: 0.6, most: 1 }, water: { colour: 0, rate: -1.1, most: 1 },
}
/** How dirty a car is after a moment on a surface, 0 to 1. More sticks when it's sideways, and nothing in the air. */
export function soil(dirt: number, on: Surface, speed: number, slide: number, dt: number) {
  const { rate, most } = GRIME[on], more = rate * Math.min(1, speed / 12) * dt
  return rate < 0 ? Math.max(0, dirt + more) : Math.max(dirt, Math.min(most, dirt + more * (1 + slide)))
}
/** Paint that gets dirty in splodges, from the sills up and most at the back. Every part of one car shares its `dirt`; `thick` is how well it covers. */
interface Dirt { level: { value: number }; colour: { value: Color } }
function dirty<T extends MeshPhongMaterial | MeshLambertMaterial>(m: T, { level, colour }: Dirt, thick: number) {
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uDirt: level, uGrime: colour, uThick: { value: thick } })
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position;')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vSpot; uniform float uDirt, uThick; uniform vec3 uGrime;
      float speck(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
      float lump(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 e = vec2(0., 1.);
        return mix(mix(mix(speck(i), speck(i + e.yxx), f.x), mix(speck(i + e.xyx), speck(i + e.yyx), f.x), f.y), mix(mix(speck(i + e.xxy), speck(i + e.yxy), f.x), mix(speck(i + e.xyy), speck(i + e.yyy), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      if (uDirt > .001) {
        float splat = lump(vSpot * 5.) * .6 + lump(vSpot * 14.) * .4, reach = uDirt * 1.42 - max(0., vSpot.y - .4) * .56 - vSpot.z * .07;
        diffuseColor.rgb = mix(diffuseColor.rgb, uGrime * (.78 + .44 * splat), smoothstep(-.06, .06, reach - splat) * uThick);
      }`)
  }
  return m
}
const trim = flat(), shine = new MeshPhongMaterial({ vertexColors: true, specular: 0x9a9a9a, shininess: 70 }), glass = new MeshPhongMaterial({ vertexColors: true, specular: 0xffffff, shininess: 110, transparent: true, opacity: 0.66, depthWrite: false })
const lamps = new MeshBasicMaterial({ color: 0xfff2cf }), fire = new MeshBasicMaterial({ vertexColors: true }), lift = new Color(0xffffff), tint = new Color()
/** Cars are lifted and warmed at night, so that they still stand out. Goes for every car made after it. */
export const vehicleMood = (glow: number) => { lift.setRGB(1 + glow * 2, 1 + glow * 1.5, 1 + glow * 0.8); for (const m of [trim, shine, glass]) m.color.copy(lift) }

/** Gets dirty, leans in corners, dips under braking, follows the ground, dangles its wheels in the air, and spits flame on the boost. */
export class CarModel {
  readonly root = new Group()
  private body = new Group()
  private wheels: Group[]
  private own: Material[]
  private dirt: Dirt = { level: { value: 0 }, colour: { value: new Color() } }
  private grime = new Color()
  private tail: MeshBasicMaterial
  private flames: Mesh
  private radius: number
  private spin = 0; private roll = 0; private dip = 0; private last = 0; private pitch = 0; private lean = 0
  constructor(def: CarDef, colour: number, number: number) {
    const c = build(def.id), { dirt } = this, coat = dirty(new MeshPhongMaterial({ vertexColors: true, color: new Color(colour).multiply(lift), specular: 0x6a6a6a, shininess: 55 }), dirt, 0.92)
    const badge = dirty(new MeshLambertMaterial({ map: roundel(number), alphaTest: 0.5, color: lift }), dirt, 0.3), plastic = dirty(trim.clone(), dirt, 0.7), stripes = dirty(shine.clone(), dirt, 0.92) // the number stays readable
    this.tail = new MeshBasicMaterial({ color: 0x7a1d1a }); this.own = [coat, badge, plastic, stripes, this.tail]
    const add = (g: BufferGeometry, m: Mesh['material'], cast = true) => { const o = new Mesh(g, m); o.castShadow = cast; o.receiveShadow = cast; this.body.add(o); return o }
    add(c.paint, coat); add(c.trim, plastic); add(c.shine, stripes); add(c.badges, badge, false).receiveShadow = true; add(c.head, lamps, false); add(c.tail, this.tail, false); add(c.glass, glass, false)
    this.flames = add(flames(), fire, false); this.flames.visible = false; this.flames.position.set(0, c.radius - 0.1, c.end + 2.1); this.radius = c.radius
    this.wheels = c.axles.flatMap(z => [-1, 1].map(s => {
      const pivot = new Group(), m = new Mesh(c.wheel, plastic)
      m.castShadow = m.receiveShadow = true; pivot.add(m); pivot.position.set(s * c.track, c.radius, z); return pivot
    }))
    this.root.add(this.body, ...this.wheels)
  }
  update(c: Car, dt: number, time: number) {
    const push = dt ? Math.max(-32, Math.min(32, (c.v - this.last) / dt)) : 0, ease = 1 - Math.exp(-9 * dt)
    this.last = c.v
    // Up, down and along the slopes, and nose down after a jump.
    const free = c.air > 0.05, settle = dt ? 1 - Math.exp(-(free ? 3 : 14) * dt) : 1
    this.pitch += ((free ? Math.max(-0.3, Math.min(0.3, -c.vy / Math.max(14, c.v))) : -Math.atan(c.slope)) - this.pitch) * settle; this.lean += ((free ? 0 : -Math.atan(c.lean)) - this.lean) * settle
    this.root.position.set(c.x, c.y, c.z); this.root.rotation.set(this.pitch, c.yaw, this.lean, 'YXZ')
    const turn = Math.sin(c.way - c.yaw) * 1.6 + c.steer * Math.min(1, Math.abs(c.v) / 14) * 0.55, hang = Math.min(0.2, c.height)
    this.roll += (turn * 0.13 - this.roll) * ease; this.dip += (-push * 0.0022 - this.dip) * ease
    const rattle = free || c.surface === 'tarmac' || c.surface === 'ice' ? 0 : Math.sin(time * 47 + c.x) * Math.min(0.022, Math.abs(c.v) * 0.0011)
    this.body.rotation.set(-this.dip * 0.9, 0, this.roll); this.body.position.y = 0.04 + rattle
    this.wheels.forEach(w => { w.position.y = this.radius - hang })
    this.spin += c.v * dt / this.radius
    if (c.air < 0.05) { // new dirt covers the old, a bit at a time
      const { level, colour } = this.dirt, before = level.value, { rate, most, colour: fresh } = GRIME[c.surface]
      level.value = soil(before, c.surface, Math.abs(c.v), c.slide, dt)
      if (rate > 0 && before < most + 0.1) this.grime.lerp(tint.set(fresh), before < 0.02 ? 1 : Math.min(1, rate * 2.5 * dt / before))
      colour.value.copy(this.grime).multiply(lift)
    }
    this.wheels.forEach((w, i) => { w.rotation.y = i > 1 ? -c.steer * 0.32 : 0; w.children[0].rotation.x = this.spin })
    this.tail.color.set(c.v < -0.2 ? 0xffffff : c.braking ? 0xff4a3a : 0x7a1d1a)
    this.flames.visible = c.boosting; if (c.boosting) { this.flames.scale.set(1, 1, 1 + 0.06 * Math.sin(time * 70)) }
  }
  dispose() { for (const m of this.own) m.dispose() } // the shapes are shared, and stay
}
