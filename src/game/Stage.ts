import { seeded } from '../Shapes.ts'
import type { BridgeKind, Landmark, StageDef, Surface, XZ } from './Stages.ts'

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** Degrees clockwise from north, as in Stages.ts, to an angle that `sin` and `cos` turn into x and z. */
export const facing = (degrees: number) => wrap(Math.PI - degrees * Math.PI / 180)

/** The land is a square of heights, `CELL` apart. Everything inside `EDGE` of the middle can be driven on, and then the cliffs start. */
export const SIZE = 640, CELL = 4, N = SIZE / CELL + 1, EDGE = 285
/** Finer squares for what the ground is made of (m), and for finding a way across (m). */
const FINE = 2, M = SIZE / FINE + 1, WAY = 5, W = SIZE / WAY
/** How close to a flag counts (m), and to a pump or a garage. */
export const REACH = 9
/** From the middle of a dirt track to its edge, and how far the ground slopes down to the water (m). */
const TRACK = 4.6, BANK = 13
const RAMP = { long: 9, half: 4 }
/** From the middle of a bridge to its rails, how near to them the middle of a car can get, and how far the middle of each kind is above its ends (m). */
export const SPAN = { half: 3.9, room: 0.95, rise: { timber: 0, covered: 0, arch: 1, rope: -1.5 } satisfies Record<BridgeKind, number> }

export interface Spot { x: number; y: number; z: number }
export interface Flag extends Spot { name: string; landmark: Landmark; /** Where the landmark itself is, and the way it faces. */ at: Spot; yaw: number }
export interface Ramp extends Spot { yaw: number; high: number }
/** `y` is the height of its ends, and `long` is from the middle to either of them. */
export interface Bridge extends Spot { yaw: number; long: number; kind: BridgeKind }
export type Kind = 'tree' | 'rock' | 'crag' | 'mark' | 'truck' | 'post'
/** Something to drive into: a circle, as high as `high`. */
export interface Solid extends Spot { r: number; high: number; kind: Kind; size: number }

/** 0 to 1, smooth, and the same every time. */
function noise(x: number, z: number, seed: number) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v)
  const at = (p: number, q: number) => { let n = Math.imul(p, 374761393) + Math.imul(q, 668265263) + Math.imul(seed, 1274126177); n = Math.imul(n ^ n >>> 13, 1103515245); return ((n ^ n >>> 16) >>> 0) / 4294967296 }
  return mix(mix(at(i, j), at(i + 1, j), a), mix(at(i, j + 1), at(i + 1, j + 1), a), b)
}
/** Rounds off the corners of a line. */
function curve(line: XZ[]): XZ[] {
  const out: XZ[] = []
  for (let i = 0; i < line.length - 1; i++) {
    const [p, q, r, s] = [line[Math.max(0, i - 1)], line[i], line[i + 1], line[Math.min(line.length - 1, i + 2)]], n = Math.ceil(Math.hypot(r[0] - q[0], r[1] - q[1]) / 7)
    for (let k = 0; k < n; k++) { const t = k / n, f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3); out.push([f(p[0], q[0], r[0], s[0]), f(p[1], q[1], r[1], s[1])]) }
  }
  return [...out, line[line.length - 1]]
}
/** How far every point of the fine square is from some lines (m), as far as `reach`. */
function distances(lines: XZ[][], reach: number) {
  const out = new Float32Array(M * M).fill(reach)
  for (const line of lines) for (let k = 1; k < line.length; k++) {
    const [[ax, az], [bx, bz]] = [line[k - 1], line[k]], dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz || 1, at = (v: number, way: number) => clamp(way < 0 ? Math.floor((v - reach + SIZE / 2) / FINE) : Math.ceil((v + reach + SIZE / 2) / FINE), 0, M - 1)
    for (let j = at(Math.min(az, bz), -1); j <= at(Math.max(az, bz), 1); j++) for (let i = at(Math.min(ax, bx), -1); i <= at(Math.max(ax, bx), 1); i++) {
      const x = i * FINE - SIZE / 2, z = j * FINE - SIZE / 2, t = clamp(((x - ax) * dx + (z - az) * dz) / l, 0, 1), d = Math.hypot(x - ax - dx * t, z - az - dz * t), n = j * M + i
      if (d < out[n]) out[n] = d
    }
  }
  return out
}

/** Walks along a line: where it is after so many metres, and how long it is altogether. */
function measure(line: XZ[]) {
  const sums = [0]; for (let i = 1; i < line.length; i++) sums.push(sums[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]))
  return { sums, long: sums[sums.length - 1], at(d: number): XZ { let i = 1; while (i < line.length - 1 && sums[i] < d) i++; const t = clamp((d - sums[i - 1]) / (sums[i] - sums[i - 1] || 1), 0, 1); return [mix(line[i - 1][0], line[i][0], t), mix(line[i - 1][1], line[i][1], t)] } }
}
/** How far a deck is above its ends (m), `t` of the way from its middle to one of them: a bow, or a sag that comes in level. */
export const bow = (rise: number, t: number) => rise * (1 - Math.min(1, t * t)) ** (rise < 0 ? 2 : 1)
/** How far along the first line it meets the second (m), each time it does. */
function meetings(a: XZ[], sums: number[], b: XZ[]) {
  const out: number[] = []
  for (let i = 1; i < a.length; i++) for (let j = 1; j < b.length; j++) {
    const [px, pz] = a[i - 1], rx = a[i][0] - px, rz = a[i][1] - pz, [qx, qz] = b[j - 1], sx = b[j][0] - qx, sz = b[j][1] - qz, k = rx * sz - rz * sx
    if (!k) continue
    const t = ((qx - px) * sz - (qz - pz) * sx) / k, u = ((qx - px) * rz - (qz - pz) * rx) / k
    if (t >= 0 && t < 1 && u >= 0 && u < 1) out.push(mix(sums[i - 1], sums[i], t))
  }
  return out
}

/** One stage: the shape of the land, what it is made of, what is in the way, and the quickest way round all of that. Draws nothing. */
export class Stage {
  readonly def: StageDef
  /** Heights (m), row by row from the north-west. */
  readonly high = new Float32Array(N * N)
  /** Metres inside the edge of a track, some mud and some water (or lava, or ice), at each point of the fine square. Negative is outside. */
  readonly made: { track: Float32Array; mud: Float32Array; wet: Float32Array }
  readonly start: Spot & { yaw: number }
  readonly finish: Spot
  readonly flags: Flag[]
  readonly pumps: Spot[]; readonly garages: Spot[]
  readonly ramps: Ramp[]
  readonly bridges: Bridge[] = []
  readonly solids: Solid[] = []
  private near = new Map<number, Solid[]>()
  private ways = new Map<unknown, Float32Array>()
  private cost?: Float32Array
  /** The middle of each river, the way it flows. */
  readonly rivers: XZ[][]
  /** Which bridge each square is on, counting from 1, or 0. */
  private decks = new Uint8Array(W * W)

  constructor(def: StageDef) {
    this.def = def
    const { seed, liquid } = def, wobble = (x: number, z: number) => (noise(x / 11, z / 11, seed + 7) - 0.5) * 9
    const rivers = this.rivers = (def.rivers ?? []).map(r => curve(r.line)), flow = rivers.map((line, i) => distances([line], 34).map(v => v - def.rivers![i].wide / 2))
    const track = new Float32Array(M * M), mud = new Float32Array(M * M).fill(-9), wet = new Float32Array(M * M)
    for (let j = 0, n = 0; j < M; j++) for (let i = 0; i < M; i++, n++) {
      const x = i * FINE - SIZE / 2, z = j * FINE - SIZE / 2, w = wobble(x, z)
      let water = Math.min(...flow.map(f => f[n]), 30) + w * 0.35
      for (const [px, pz, r] of def.pools ?? []) water = Math.min(water, Math.hypot(x - px, z - pz) - r + w)
      wet[n] = -water
      for (const [px, pz, r] of def.mud ?? []) mud[n] = Math.max(mud[n], r - Math.hypot(x - px, z - pz) + w * 1.3)
    }
    // A bridge wherever a track meets a river, from one dry bank to the other. The track stops at each end of it.
    const roads: XZ[][] = []
    for (const line of def.tracks.map(curve)) {
      const { sums, long, at } = measure(line)
      let from = 0
      const stretch = (to: number) => { if (to > from) roads.push([at(from), ...line.filter((_, i) => sums[i] > from && sums[i] < to), at(to)]) }
      for (const d of rivers.flatMap(r => meetings(line, sums, r)).sort((a, b) => a - b)) {
        if (d < from) continue // the same river again, already under the last bridge
        const bank = (way: number) => { let e = d + way * 7; while (e > 1 && e < long - 1 && this.fine(wet, ...at(e)) > -6.5) e += way; return e }
        const [a, b] = [bank(-1), bank(1)], [ax, az] = at(a), [bx, bz] = at(b)
        this.bridges.push({ x: (ax + bx) / 2, y: 0, z: (az + bz) / 2, yaw: Math.atan2(bx - ax, bz - az), long: Math.hypot(bx - ax, bz - az) / 2, kind: def.bridges?.[this.bridges.length] ?? 'timber' })
        stretch(a + 1.5); from = b - 1.5
      }
      stretch(long)
    }
    const road = distances(roads, 26)
    for (let n = 0; n < M * M; n++) { track[n] = TRACK - road[n]; if (liquid === 'lava') wet[n] = Math.min(wet[n], road[n] - 8) } // nothing hot runs over a track
    this.made = { track, mud, wet }

    // The lie of the land, before anybody put anything on it.
    const { high } = this, ridge = def.dunes && facing(def.dunes[2])
    for (let j = 0, n = 0; j < N; j++) for (let i = 0; i < N; i++, n++) {
      const x = i * CELL - SIZE / 2, z = j * CELL - SIZE / 2
      let h = 2.4
      def.relief.forEach(([up, wide], k) => { h += up * noise(x / wide + 50, z / wide + 50, seed + k) })
      if (def.dunes && ridge !== undefined) { const [up, apart] = def.dunes, u = x * Math.cos(ridge) - z * Math.sin(ridge), v = x * Math.sin(ridge) + z * Math.cos(ridge), n = noise(u / apart + noise(x / 90, z / 90, seed + 9) * 1.4, v / apart / 3.2, seed + 5); h += up * (1 - Math.abs(2 * n - 1)) ** 1.4 }
      for (const [hx, hz, r, up] of def.hills ?? []) h += up * (1 - smooth(0.12, 1, Math.hypot(x - hx, z - hz) / r)) ** 1.25
      high[n] = h
    }
    // Tracks follow the easy way up, and there's a flat place for everything that stands on the ground.
    const soft = this.blur(this.blur(high)), level = (x: number, z: number, r: number, h = this.sample(soft, x, z)) => {
      for (let j = Math.max(0, Math.floor((z - r - 12 + SIZE / 2) / CELL)); j < N && j * CELL - SIZE / 2 < z + r + 12; j++) for (let i = Math.max(0, Math.floor((x - r - 12 + SIZE / 2) / CELL)); i < N && i * CELL - SIZE / 2 < x + r + 12; i++) {
        const n = j * N + i; high[n] = mix(h, high[n], smooth(r, r + 12, Math.hypot(i * CELL - SIZE / 2 - x, j * CELL - SIZE / 2 - z)))
      }
    }
    for (let j = 0, n = 0; j < N; j++) for (let i = 0; i < N; i++, n++) high[n] = mix(high[n], soft[n], smooth(-14, 0, track[j * 2 * M + i * 2]))
    const marks = def.flags.map(([x, z]) => { const l = Math.hypot(x, z) || 1, far = l < 40 ? 14 : 15; return { x: x + (l < 40 ? 0 : x / l) * far, z: z + (l < 40 ? -1 : z / l) * far } })
    def.flags.forEach(([x, z], i) => level((x + marks[i].x) / 2, (z + marks[i].z) / 2, 17))
    level(def.start[0], def.start[1], 24); level(...def.finish, 16)
    for (const p of [...def.pumps, ...def.garages]) level(...p, 9)
    for (const [x, z, turn] of def.ramps) { const a = facing(turn); level(x + Math.sin(a) * 3, z + Math.cos(a) * 3, 9) }
    // Water settles at 0, with a beach round it, and the edge of the map is a cliff.
    for (let j = 0, n = 0; j < N; j++) for (let i = 0; i < N; i++, n++) {
      const m = j * 2 * M + i * 2, w = wet[m], ford = smooth(-3, 2, track[m]), d = Math.hypot(i * CELL - SIZE / 2, j * CELL - SIZE / 2)
      high[n] = w < 0 ? high[n] * smooth(0, BANK, -w) ** 0.75 : -(0.1 + mix(0.95, 0.4, ford) * clamp(w / 4, 0, 1))
      if (d > EDGE) high[n] += 3.6 * ((d - EDGE) / 8) ** 1.5 * (0.7 + 0.6 * noise(i / 3, j / 3, seed + 3))
    }

    // Both banks come up, or down, to meet each bridge.
    for (const b of this.bridges) {
      const ends = [-b.long, b.long].map(u => ({ x: b.x + Math.sin(b.yaw) * u, z: b.z + Math.cos(b.yaw) * u })), h = b.y = Math.max((this.land(ends[0].x, ends[0].z) + this.land(ends[1].x, ends[1].z)) / 2, 3.2 - SPAN.rise[b.kind] * 0.5)
      for (const e of ends) for (let j = 0, n = 0; j < N; j++) for (let i = 0; i < N; i++, n++) { const d = Math.hypot(i * CELL - SIZE / 2 - e.x, j * CELL - SIZE / 2 - e.z); if (d < 20 && wet[j * 2 * M + i * 2] < -1.5) high[n] = mix(h, high[n], smooth(8, 20, d)) }
      for (let j = 0, n = 0; j < N; j++) for (let i = 0; i < N; i++, n++) { const on = this.over(i * CELL - SIZE / 2, j * CELL - SIZE / 2, 4); if (on?.b === b) high[n] = Math.min(high[n], on.y - 0.35 * smooth(0, 4, b.long - Math.abs(on.u))) } // and keep out of the deck
    }

    const on = (x: number, z: number): Spot => ({ x, y: this.land(x, z), z })
    this.start = { ...on(def.start[0], def.start[1]), yaw: facing(def.start[2]) }; this.finish = on(...def.finish)
    this.pumps = def.pumps.map(p => on(...p)); this.garages = def.garages.map(p => on(...p))
    this.flags = def.flags.map(([x, z, name, landmark], i) => ({ ...on(x, z), name, landmark, at: on(marks[i].x, marks[i].z), yaw: Math.atan2(x - marks[i].x, z - marks[i].z) }))
    this.ramps = def.ramps.map(([x, z, turn, up = 2.6]) => ({ ...on(x, z), yaw: facing(turn), high: up }))
    this.fill()
  }
  private blur(from: Float32Array) {
    const pass = (a: Float32Array, along: number, across: number) => { const out = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let sum = 0; for (let k = -4; k <= 4; k++) sum += a[j * across + clamp(i + k, 0, N - 1) * along]; out[j * across + i * along] = sum / 9 } return out }
    return pass(pass(from, 1, N), N, 1)
  }
  private sample(h: Float32Array, x: number, z: number) { // the same triangles as the ones that are drawn
    const u = clamp((x + SIZE / 2) / CELL, 0, N - 1.001), v = clamp((z + SIZE / 2) / CELL, 0, N - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, n = j * N + i
    return a + b < 1 ? h[n] + (h[n + 1] - h[n]) * a + (h[n + N] - h[n]) * b : h[n + N + 1] + (h[n + N] - h[n + N + 1]) * (1 - a) + (h[n + 1] - h[n + N + 1]) * (1 - b)
  }
  private fine(a: Float32Array, x: number, z: number) {
    const u = clamp((x + SIZE / 2) / FINE, 0, M - 1.001), v = clamp((z + SIZE / 2) / FINE, 0, M - 1.001), i = Math.floor(u), j = Math.floor(v), n = j * M + i
    return mix(mix(a[n], a[n + 1], u - i), mix(a[n + M], a[n + M + 1], u - i), v - j)
  }

  /** Stands trees, rocks and everything else about the place, clear of anywhere that people are meant to drive. */
  private fill() {
    const { def, solids } = this, rand = seeded(def.seed * 7919), add = (x: number, z: number, r: number, high: number, kind: Kind, size = 1) => solids.push({ x, y: this.land(x, z), z, r, high, kind, size })
    for (const f of this.flags) for (const [x, z, r] of ROOM[f.landmark]) add(f.at.x + x * Math.cos(f.yaw) + z * Math.sin(f.yaw), f.at.z - x * Math.sin(f.yaw) + z * Math.cos(f.yaw), r, 4, 'mark')
    const { pump, tent } = STAND
    for (const p of this.pumps) add(p.x + pump.x, p.z + pump.z, pump.r, 4, 'post')
    for (const p of this.garages) add(p.x + tent.x, p.z + tent.z, tent.r, 4, 'post')
    for (const [x, z, r] of def.crags ?? []) if (r) add(x, z, r, 14, 'crag', r)
    const [tx, tz] = def.truck; add(tx, tz, 2.6, 4, 'truck')
    const clear: [number, number, number][] = [[this.start.x, this.start.z, 34], [this.finish.x, this.finish.z, 20], [tx, tz, 8], ...this.flags.flatMap((f): [number, number, number][] => [[f.x, f.z, REACH + 6], [f.at.x, f.at.z, Math.max(...ROOM[f.landmark].map(([x, z, r]) => Math.hypot(x, z) + r)) + 4]]), ...[...this.pumps, ...this.garages].map((p): [number, number, number] => [p.x + 3, p.z - 3, 15]), ...(def.crags ?? []).map(([x, z, r]): [number, number, number] => [x, z, r + 3])]
    const runway = (x: number, z: number) => this.ramps.some(r => { const u = (x - r.x) * Math.sin(r.yaw) + (z - r.z) * Math.cos(r.yaw), v = (x - r.x) * Math.cos(r.yaw) - (z - r.z) * Math.sin(r.yaw); return u > -30 && u < 52 && Math.abs(v) < 8 })
    const GAP = 8.5
    for (let x = -EDGE; x < EDGE; x += GAP) for (let z = -EDGE; z < EDGE; z += GAP) {
      const px = x + rand() * GAP * 0.9, pz = z + rand() * GAP * 0.9, what = rand(), size = 0.8 + rand() * 0.6, wood = noise(px / 52, pz / 52, def.seed + 21), stone = noise(px / 40, pz / 40, def.seed + 31)
      if (Math.hypot(px, pz) > EDGE + 4 || this.fine(this.made.track, px, pz) > -3.4 || this.fine(this.made.wet, px, pz) > -4 || clear.some(([u, v, r]) => Math.hypot(px - u, pz - v) < r) || runway(px, pz) || this.over(px, pz, 5)) continue
      if (what < def.trees * smooth(0.44 - def.trees * 0.18, 0.62, wood) * 0.8) add(px, pz, 0.55 * size, 5, 'tree', size)
      else if (what > 1 - def.rocks * smooth(0.4, 0.7, stone) * 0.6) { const big = 0.7 + rand() ** 3 * 2.4; add(px, pz, big, big * 1.1, 'rock', big) }
    }
    for (const s of solids) for (let i = Math.floor((s.x - s.r - 4) / 16); i <= (s.x + s.r + 4) / 16; i++) for (let j = Math.floor((s.z - s.r - 4) / 16); j <= (s.z + s.r + 4) / 16; j++) { const key = i * 1000 + j, list = this.near.get(key); if (list) list.push(s); else this.near.set(key, [s]) }
  }

  /** The height of the bare ground, whatever is on it. */
  land(x: number, z: number) { return this.sample(this.high, x, z) }
  /** What to hit within 4 m of a place. */
  around(x: number, z: number): readonly Solid[] { return this.near.get(Math.floor(x / 16) * 1000 + Math.floor(z / 16)) ?? [] }
  /** The top of a ramp at this place, or -Infinity. `room` is how much wider and longer than the timber to look (m). */
  ramp(x: number, z: number, room = 0) {
    for (const r of this.ramps) {
      const u = (x - r.x) * Math.sin(r.yaw) + (z - r.z) * Math.cos(r.yaw)
      if (u < -room || u > RAMP.long + room || Math.abs((x - r.x) * Math.cos(r.yaw) - (z - r.z) * Math.sin(r.yaw)) > RAMP.half + room) continue
      return r.y + r.high * clamp(u / RAMP.long, 0, 1)
    }
    return -Infinity
  }
  /** The bridge at this place, and how far along and across it that is from its middle. `room` is as for ramp(). */
  over(x: number, z: number, room = 0) {
    for (const b of this.bridges) {
      const dx = x - b.x, dz = z - b.z, u = dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw), v = dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw)
      if (Math.abs(u) <= b.long + room && Math.abs(v) <= SPAN.half + room) return { b, u, v, y: b.y + bow(SPAN.rise[b.kind], u / b.long) }
    }
  }
  /** The deck of a bridge, for something at height `y`, or -Infinity if there isn't one or that is underneath it. */
  private deck(x: number, z: number, y: number) { const on = this.over(x, z); return on && y > on.y - 1.4 ? on.y : -Infinity }
  /** Which way a bridge's rails push something at height `y`, and how far, if it's touching one from either side. */
  rail(x: number, z: number, y: number) {
    const on = this.over(x, z, SPAN.room)
    if (!on || Math.abs(y - on.y) > 1.5) return
    const { b, u, v } = on, room = SPAN.room * clamp((b.long - Math.abs(u)) / 3, 0, 1), side = Math.sign(v) || 1, off = Math.abs(v) - SPAN.half, deep = room - Math.abs(off), way = off < 0 ? -side : side
    return deep > 0 ? { x: Math.cos(b.yaw) * way, z: -Math.sin(b.yaw) * way, deep } : undefined
  }
  /** Where wheels go: the ground, a ramp, a bridge, or the top of the ice. `y` is how high they are now, for driving under things. */
  ground(x: number, z: number, y = Infinity) { const h = Math.max(this.land(x, z), this.ramp(x, z), this.deck(x, z, y)); return this.def.liquid === 'ice' && h < 0 ? 0 : h }
  /** How deep it is (m), or 0 on dry land. */
  depth(x: number, z: number) { return Math.max(0, -this.land(x, z)) }
  surface(x: number, z: number, y = Infinity): Surface {
    const { def, made } = this
    if (Math.max(this.ramp(x, z), this.deck(x, z, y)) > this.land(x, z)) return 'wood'
    if (this.land(x, z) < -0.04) return def.liquid
    const { start } = this, u = (x - start.x) * Math.sin(start.yaw) + (z - start.z) * Math.cos(start.yaw), v = (x - start.x) * Math.cos(start.yaw) - (z - start.z) * Math.sin(start.yaw)
    if (u > -12 && u < TARMAC.long && Math.abs(v) < TARMAC.half) return 'tarmac'
    if (this.fine(made.mud, x, z) > 0) return 'mud'
    return this.fine(made.track, x, z) > 0 ? 'track' : def.base
  }

  /** How slow each square is to cross, or Infinity for no. */
  private squares() {
    if (this.cost) return this.cost
    const cost = this.cost = new Float32Array(W * W), { def } = this
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const x = (i + 0.5) * WAY - SIZE / 2, z = (j + 0.5) * WAY - SIZE / 2, bridge = this.over(x, z)?.b
      if (bridge) { cost[j * W + i] = 1; this.decks[j * W + i] = this.bridges.indexOf(bridge) + 1; continue }
      const on = this.surface(x, z), slope = Math.hypot(this.land(x + 2, z) - this.land(x - 2, z), this.land(x, z + 2) - this.land(x, z - 2)) / 4
      let c = { mud: 2.1, water: 2.1, ice: 1.35, track: 1, tarmac: 1 }[on as string] ?? 1.2
      c += slope * 1.2 + smooth(-7, 0, this.fine(this.made.wet, x, z)) * (def.liquid === 'lava' ? 4 : 0)
      for (const s of this.around(x, z)) { const d = Math.hypot(x - s.x, z - s.z) - s.r; if (d < 1.4 && s.r > 1.6) c = Infinity; else if (d < 3.4) c += 1.4 }
      if (slope > 1.1 || Math.hypot(x, z) > EDGE - 3 || def.liquid === 'lava' && this.fine(this.made.wet, x, z) > -2 || this.ramp(x, z, 2.5) > -Infinity) c = Infinity
      cost[j * W + i] = c
    }
    return cost
  }
  private centre(n: number): XZ { return [(n % W + 0.5) * WAY - SIZE / 2, (Math.floor(n / W) + 0.5) * WAY - SIZE / 2] }
  /** Whether there's no rail between two squares: a bridge is only joined to the land at its ends. */
  private joined(n: number, m: number) {
    const a = this.decks[n], b = this.decks[m]
    if (a === b) return true
    const { x, z, yaw, long } = this.bridges[(a || b) - 1], [u, v] = this.centre(a ? m : n)
    return Math.abs((u - x) * Math.sin(yaw) + (v - z) * Math.cos(yaw)) > long - 0.5
  }
  private index(x: number, z: number) { return clamp(Math.floor((z + SIZE / 2) / WAY), 0, W - 1) * W + clamp(Math.floor((x + SIZE / 2) / WAY), 0, W - 1) }
  /** How far every square is from the nearest of some places, by the quickest way (Dijkstra's). Worked out the first time it's asked for. */
  way(to: Spot | Spot[]): Float32Array {
    const known = this.ways.get(to)
    if (known) return known
    const cost = this.squares(), far = new Float32Array(W * W).fill(Infinity), heap: number[] = [], less = (a: number, b: number) => far[heap[a]] < far[heap[b]], swap = (a: number, b: number) => { [heap[a], heap[b]] = [heap[b], heap[a]] }
    const push = (n: number) => { let i = heap.push(n) - 1; while (i && less(i, i - 1 >> 1)) { swap(i, i - 1 >> 1); i = i - 1 >> 1 } }
    const pop = () => { const top = heap[0], end = heap.pop()!; if (heap.length) { heap[0] = end; for (let i = 0; ;) { let k = i * 2 + 1; if (k >= heap.length) break; if (k + 1 < heap.length && less(k + 1, k)) k++; if (!less(k, i)) break; swap(i, k); i = k } } return top }
    for (const p of [to].flat()) { const n = this.index(p.x, p.z); far[n] = 0; push(n) }
    const done = new Uint8Array(W * W)
    while (heap.length) {
      const n = pop(), i = n % W, j = Math.floor(n / W)
      if (done[n]) continue
      done[n] = 1
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const p = i + di, q = j + dj, m = q * W + p
        if (!di && !dj || p < 0 || q < 0 || p >= W || q >= W || done[m] || cost[m] === Infinity || di && dj && (cost[j * W + p] === Infinity || cost[q * W + i] === Infinity) || !this.joined(n, m)) continue
        const d = far[n] + WAY * (di && dj ? 1.414 : 1) * (cost[m] + (cost[n] === Infinity ? 1 : cost[n])) / 2
        if (d < far[m]) { far[m] = d; push(m) }
      }
    }
    this.ways.set(to, far)
    return far
  }
  /** How far it is to the nearest of some places by the quickest way: metres of good track. */
  far(from: Spot, to: Spot | Spot[]) { return this.way(to)[this.index(from.x, from.z)] }
  private open(ax: number, az: number, bx: number, bz: number) {
    const cost = this.squares(), n = Math.ceil(Math.hypot(bx - ax, bz - az) / 2.5)
    let worst = 0, last = this.index(ax, az)
    for (let k = 1; k <= n; k++) { const m = this.index(ax + (bx - ax) * k / n, az + (bz - az) * k / n); worst = Math.max(worst, this.joined(last, m) ? cost[m] : Infinity); last = m }
    return worst
  }
  /** Somewhere to steer for on the way: as far along it as can be reached in a straight line. */
  ahead(x: number, z: number, to: Spot | Spot[], look: number): { x: number; z: number } {
    const far = this.way(to), cost = this.squares()
    let n = this.index(x, z), best = { x, z }
    if (far[n] === Infinity) { // off the beaten squares: back to the nearest good one
      let d = Infinity
      for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const m = this.index(x + i * WAY, z + j * WAY), e = Math.hypot(i, j); if (far[m] < Infinity && e < d) { d = e; n = m } }
      const [px, pz] = this.centre(n); return { x: px, z: pz }
    }
    const steps = Math.ceil(look / WAY)
    let worst = cost[n]
    for (let k = 0; k < steps; k++) {
      let next = n
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const m = n + dj * W + di; if (far[m] < far[next] && !(di && dj && (cost[n + di] === Infinity || cost[n + dj * W] === Infinity)) && this.joined(n, m)) next = m }
      if (next === n) break
      const id = this.decks[n] || this.decks[next]
      if (id && this.decks[n] !== this.decks[next]) { // on and off a bridge by the middle of its end, not over the rails
        const { x: bx, z: bz, yaw, long } = this.bridges[id - 1], sin = Math.sin(yaw), cos = Math.cos(yaw), off = !!this.decks[n], [px, pz] = this.centre(off ? next : n)
        const side = Math.sign((px - bx) * sin + (pz - bz) * cos), u = (x - bx) * sin + (z - bz) * cos, v = (x - bx) * cos - (z - bz) * sin, end = side * (long + (off ? 4 : clamp((side * u - long) / 2, 1, 7)))
        if (off || Math.abs(v) > 2.2 || side * u < long - 6) return { x: bx + sin * end, z: bz + cos * end }
      }
      n = next; worst = Math.max(worst, cost[n] === Infinity ? worst : cost[n])
      const [px, pz] = this.centre(n), on = this.decks[n] ? this.over(px, pz) : undefined, p = { x: px - (on ? Math.cos(on.b.yaw) * on.v : 0), z: pz + (on ? Math.sin(on.b.yaw) * on.v : 0) } // down the middle of a bridge
      if (k > 0 && this.open(x, z, p.x, p.z) > worst + 0.6) break // no cutting corners through the trees
      best = p
    }
    if (far[n] < WAY) { const goal = [to].flat().reduce((a, b) => Math.hypot(a.x - x, a.z - z) < Math.hypot(b.x - x, b.z - z) ? a : b); return { x: goal.x, z: goal.z } }
    return best
  }
  /** The nearest place where a car can stand. */
  safe(x: number, z: number): Spot {
    const cost = this.squares()
    for (let r = 0; r < 60; r += 3) for (let k = 0; k < Math.max(1, r * 2); k++) {
      const a = k / Math.max(1, r * 2) * Math.PI * 2, u = x + Math.cos(a) * r, v = z + Math.sin(a) * r
      if (cost[this.index(u, v)] < 1.9 && this.depth(u, v) < 0.05 && this.around(u, v).every(s => Math.hypot(s.x - u, s.z - v) > s.r + 3)) return { x: u, y: this.ground(u, v), z: v }
    }
    return { x: this.start.x, y: this.start.y, z: this.start.z }
  }
}
/** The bit of proper road at the start, and what's left of it after that (m). */
export const TARMAC = { long: 26, half: 10 }
/** What can't be driven through at each landmark: circles, as [x, z, radius], in its own frame. +z faces the flag. */
export const ROOM: Record<Landmark, [x: number, z: number, r: number][]> = {
  shipwreck: [[-4.4, -1.6, 2.9], [0, 0, 3], [4.4, 1.6, 2.4]], oasis: [[0, 0, 2]], bus: [[-2.6, -0.7, 1.7], [0, 0, 1.7], [2.6, 0.7, 1.7]], windpump: [[0, 0, 1.3], [4.2, 0, 2]], bones: [[0, 0, 2], [0, 5.5, 1.6], [0, -4, 1.6]],
  logs: [[-2, -1, 2.8], [2, -1, 2.8], [-4.2, 4.2, 1.4]], lookout: [[0, 0, 2.6]], toadstools: [[-1.8, -0.6, 1.2], [1.9, 0.9, 0.9], [0.6, -2.8, 0.8]], camp: [[-2.7, 0, 2.2], [2.6, 0.5, 2.2]], cabin: [[-2.4, 0, 3.2], [2.4, 0, 3.2]], stones: [[0, 0, 4.6]],
  igloo: [[0, 0, 2.9]], snowmen: [[-2.3, 0, 1.1], [0, 0, 1.3], [2.3, 0, 0.9]], hut: [[0, 0, 2.5]], plane: [[-4, -3, 2.4], [0, -0.4, 2.2], [3.6, 3, 2.2]], xmas: [[0, 0, 2.6]],
  barn: [[-3, 0, 4.2], [3, 0, 4.2], [8, -1, 2.1]], flock: [[0, 0, 2.4]], scarecrow: [[0, 0, 0.7]], phonebox: [[0, 0, 1.1]], tractor: [[0.4, 0.4, 1.7], [-3.4, -2.4, 1.7]],
  arch: [[-7, 0, 2.8], [7, 0, 2.8]], billboard: [[-4, 0, 1], [0, 0, 1], [4, 0, 1]], watertower: [[0, 0, 2.6]], saucer: [[0, 0, 4]], wagons: [[-7.6, 0, 1.7], [-4.8, 0, 1.7], [-2, 0, 1.7], [2, 0, 1.7], [4.8, 0, 1.7], [7.6, 0, 1.7]],
  cars: [[-2.9, 0, 2], [2.5, 1, 2], [0.4, -3, 0.8]], dish: [[0, 0, 2.4], [5, -1, 2.3]], pumpjack: [[0, -2.4, 1.6], [0, 1.6, 1.4]], spring: [[0, 0, 4]], kiosk: [[0, 0, 2.7]], drill: [[0, 0, 2.6], [-4, 0.4, 1.6]],
}
/** Where the pump stands, and the tent, from the middle of the ring that you stop in, and how much room each needs (m). */
export const STAND = { pump: { x: 6, z: -6, r: 1.9 }, tent: { x: 7.6, z: -7.6, r: 3.6 } }
