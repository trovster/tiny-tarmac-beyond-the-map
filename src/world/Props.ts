import { ExtrudeGeometry, Shape } from 'three'
import { Batch, seeded, shade } from '../Shapes'
import type { Colour, Place } from '../Shapes'
import { bow, SPAN } from '../game/Stage'
import type { Bridge } from '../game/Stage'
import type { Landmark, Look } from '../game/Stages'
import { TRAFFIC } from '../models'

const RED = 0xd8352c, CREAM = 0xf3ead6, YELLOW = 0xffbe3d, CORAL = 0xff8f7a, TEAL = 0x3f8f86, BLUE = 0x4b6fa5, WOOD = 0x8a6547, DARKWOOD = 0x5f4531, STEEL = 0x8f949c, DARK = 0x26272d, STRAW = 0xe0bd62, STONE = 0xa9a79c, CUT = 0xd9ad6e, SNOW = 0xf2f6ff, GLASS = 0x54707f, RUST = 0x9a5a3a, INK = 0x26272d
const pair = (f: (side: number) => void) => { f(-1); f(1) }
const AXLE = -Math.PI / 2

export interface Kit {
  rand: () => number
  pick: <T>(list: readonly T[]) => T
  /** Something that moves by itself, drawn separately: where it is, and how it is turned at each moment. */
  moving(b: Batch, place: Place, turn: (t: number) => Place): void
}
/** Something with a face, drawn round its own middle, facing +z. `lit` is anything that glows in the dark. */
export type Draw = (b: Batch, lit: Batch, kit: Kit) => void
/** A loose ring of corners, for pools, patches and rocks. */
export const blot = (r: number, n: number, rand: () => number, rough = 0.25): [number, number][] => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2, d = r * (1 - rough / 2 + rand() * rough); return [Math.cos(a) * d, Math.sin(a) * d] })

/** What each place is made of. `strata` is what its crags are cut from. */
export interface Land { ground: number[]; steep: number; track: number; shore: number; mud: number; rock: number; strata: number[]; tuft: number[]; ripple: number }
export const LAND: Record<Look, Land> = {
  desert: { ground: [0xe9c385, 0xeccb90, 0xe3ba78], steep: 0xd9a865, track: 0xcf9c62, shore: 0xb7a761, mud: 0x8a6a45, rock: 0xc98f5e, strata: [0xd08a55, 0xc67a48, 0xdc9c66, 0xb96b40], tuft: [0x9a9a4e, 0xb8a85a, 0x84904a], ripple: 0.1 },
  forest: { ground: [0x86a04e, 0x7a9548, 0x93a955], steep: 0x8a7a4e, track: 0xb08a5c, shore: 0x9c8c5a, mud: 0x6b4a30, rock: 0xa3a296, strata: [0x98968a, 0x8b897e], tuft: [0x5f7f3c, 0x6f9044, 0xa3b052], ripple: 0 },
  winter: { ground: [0xe9eefa, 0xe0e8f7, 0xf2f5fd], steep: 0xc3d0e8, track: 0xc4cde2, shore: 0xd4e2f2, mud: 0x9c8f90, rock: 0x8d93a5, strata: [0x99a0b4, 0x868da2], tuft: [0xf6f9ff, 0xd3deef], ripple: 0.05 },
  bog: { ground: [0x6f8450, 0x647a4a, 0x7c8c52], steep: 0x6a6a44, track: 0x937850, shore: 0x5a5a38, mud: 0x50382a, rock: 0x85877f, strata: [0x7f8178, 0x73756c], tuft: [0x8f9a4e, 0xa99b58, 0x54703f], ripple: 0 },
  canyon: { ground: [0xd98555, 0xd17a4b, 0xe09264], steep: 0xb75f3c, track: 0xeab183, shore: 0xb9764c, mud: 0x7f4a34, rock: 0xc06a45, strata: [0xc4633f, 0xdd8a5c, 0xad5236, 0xe8a678], tuft: [0x8f8f4c, 0xa39a52], ripple: 0.05 },
  volcano: { ground: [0x5b5561, 0x524c58, 0x67606c], steep: 0x453f4a, track: 0x8d8089, shore: 0x2f2930, mud: 0x3a3036, rock: 0x3f3a45, strata: [0x4a444f, 0x3c3741, 0x57505c], tuft: [0x3a3540, 0x7a7079], ripple: 0.05 },
}

/** A fir tree, about 4.5 m high. */
export function conifer(b: Batch, green: Colour, k: number, snow = false) {
  b.cylinder(0x5a3b2a, 0.24 * k, k, {}, 6)
  for (let i = 0; i < 4; i++) { const r = (2 - i * 0.44) * k, v = (0.7 + i * 1.02) * k; b.cone(shade(green, 0.76 + i * 0.13), r, 1.9 * k, { y: v, ry: i * 0.5 }, 8); if (snow) b.cone(SNOW, r * 0.82, 1.5 * k, { y: v + 0.42 * k, ry: i * 0.5 }, 8) }
}
/** A round tree in clumps. */
function oak(b: Batch, green: Colour, r: number, rand: () => number) {
  b.cylinder(0x6b5140, 0.2, r * 1.3, {}, 6).blob(shade(green, 0.7), r, { y: r * 1.6, sy: 0.75, ry: rand() * 6 })
  for (let i = 0, a = rand() * 6; i < 4; i++, a += 1.57) b.blob(shade(green, 0.82 + rand() * 0.3), r * (0.46 + rand() * 0.16), { x: Math.cos(a) * r * 0.62, y: r * (1.9 + rand() * 0.35), z: Math.sin(a) * r * 0.62, sy: 0.85, ry: rand() * 6 })
  b.blob(shade(green, 1.16), r * 0.5, { y: r * 2.35, sy: 0.8 })
}
function palm(b: Batch, h: number, rand: () => number, x = 0, z = 0) {
  const lean = rand() * 6.3, off = (t: number) => ({ x: x + Math.cos(lean) * t * t * 0.9, z: z + Math.sin(lean) * t * t * 0.9 }), p = off(1)
  for (let i = 0; i < 7; i++) { const t = i / 7; b.cylinder(shade(0x9a7a58, i % 2 ? 0.86 : 1.05), 0.24 - t * 0.07, h / 7 + 0.05, { ...off(t), y: t * h }, 7) }
  for (let i = 0; i < 9; i++) { const a = i * 0.698 + rand() * 0.3, c = shade(0x5f8f4a, 0.8 + rand() * 0.45), u = Math.sin(a), v = Math.cos(a); b.box(c, 0.62, 0.07, 1.5, { x: p.x + u * 0.75, y: h + 0.12, z: p.z + v * 0.75, ry: a, rx: -0.1 }).box(shade(c, 0.86), 0.5, 0.06, 1.3, { x: p.x + u * 2, y: h - 0.2, z: p.z + v * 2, ry: a, rx: 0.62 }) }
}
function cactus(b: Batch, k: number, rand: () => number) {
  const c = shade(0x5f8a4e, 0.88 + rand() * 0.25), h = 3.6 * k, turn = rand() * 6
  b.cylinder(c, 0.38 * k, h, {}, 8, 0.33 * k).blob(c, 0.33 * k, { y: h }, 1)
  for (let i = 0; i < 2 + (rand() < 0.4 ? 1 : 0); i++) { const a = turn + i * 2.6, y = h * (0.36 + rand() * 0.22), out = 0.95 * k, x = Math.cos(a), z = Math.sin(a), up = (0.9 + rand() * 0.8) * k; b.box(c, out, 0.44 * k, 0.44 * k, { x: x * out / 2, y, z: z * out / 2, ry: -a }).cylinder(c, 0.24 * k, up, { x: x * out, y: y + 0.1 * k, z: z * out }, 7).blob(c, 0.24 * k, { x: x * out, y: y + 0.1 * k + up, z: z * out }, 1) }
}
function bare(b: Batch, k: number, colour: Colour, rand: () => number) {
  b.cylinder(colour, 0.3 * k, 3.2 * k, { rz: (rand() - 0.5) * 0.14 }, 6, 0.16 * k)
  for (let i = 0; i < 5; i++) { const a = i * 1.35 + rand(), y = (1.3 + i * 0.42) * k; b.cylinder(shade(colour, 0.9 + rand() * 0.25), 0.11 * k, (1.7 - i * 0.18) * k, { y, ry: a, rx: 0.8 + rand() * 0.3 }, 5, 0.04 * k) }
}
export const rock = (b: Batch, s: number, rand: () => number, colour: Colour, look: Look) => {
  b.blob(shade(colour, 0.78 + rand() * 0.35), s, { y: s * 0.25, sy: 0.85, ry: rand() * 6, rx: rand() }, 0)
  if (s > 1.4) b.blob(shade(colour, 0.7 + rand() * 0.35), s * 0.5, { x: s * 0.8, y: s * 0.1, z: s * 0.4, ry: rand() * 6 }, 0)
  if (look === 'winter') b.blob(SNOW, s * 0.86, { y: s * 0.62, sy: 0.5, ry: rand() * 6 }, 0)
}
/** Whatever counts as a tree here. */
export function wood(b: Batch, look: Look, k: number, { rand, pick }: Kit) {
  if (look === 'desert') { if (rand() < 0.72) cactus(b, k, rand); else palm(b, 4 + k, rand) }
  else if (look === 'canyon') { if (rand() < 0.6) cactus(b, k, rand); else bare(b, k, 0x8a6a55, rand) }
  else if (look === 'winter') conifer(b, pick([0x3f6b5a, 0x47705a, 0x37604f]), k, true)
  else if (look === 'bog') { if (rand() < 0.45) bare(b, k * 1.1, 0x6a5a4c, rand); else oak(b, pick([0x5f7f48, 0x6d8a4a, 0x55743f]), 1.2 + k * 0.5, rand) }
  else if (look === 'volcano') bare(b, k * 1.1, 0x2d272c, rand)
  else if (rand() < 0.74) conifer(b, pick([0x3f6b45, 0x4a7549, 0x567f4a, 0x37604a]), k)
  else oak(b, pick([0x7fa24a, 0x8fae50, 0x6f9546, 0xb79a4a]), 1.3 + k * 0.6, rand)
}
/** Small things that nobody would swerve for. */
export function tuft(b: Batch, look: Look, { rand, pick }: Kit) {
  const { tuft: greens, rock: stone } = LAND[look], c = pick(greens), any = () => (rand() - 0.5) * 2.4, what = rand()
  if (look === 'winter') { b.blob(c, 0.8 + rand() * 1.2, { sy: 0.2, ry: rand() * 6 }, 0); return }
  if (what < 0.25 || look === 'volcano') { for (let i = 0; i < 2; i++) b.blob(shade(stone, 0.8 + rand() * 0.5), 0.16 + rand() * 0.3, { x: any(), y: 0.06, z: any(), ry: rand() * 6 }, 0); return }
  if (look === 'forest' && what > 0.86) { for (let i = 0; i < 4; i++) b.blob(pick([0xf2c14e, 0xe8728f, 0xf4ead6, 0x9a7ad0]), 0.13, { x: any(), y: 0.3, z: any() }, 0); return }
  if (look === 'bog' && what > 0.6) { for (let i = 0; i < 6; i++) { const x = any() * 0.6, z = any() * 0.6, h = 1 + rand() * 0.9; b.cone(c, 0.07, h, { x, z, rx: (rand() - 0.5) * 0.3 }, 3); if (i % 2) b.box(0x5a3a26, 0.13, 0.36, 0.13, { x, y: h * 0.8, z }) } return }
  for (let i = 0; i < 4; i++) b.cone(shade(c, 0.85 + rand() * 0.35), 0.14, 0.5 + rand() * 0.6, { x: any() * 0.7, z: any() * 0.7, rx: (rand() - 0.5) * 0.7, rz: (rand() - 0.5) * 0.7 }, 3)
}
/** A flat-topped hill in bands. */
export function crag(b: Batch, r: number, look: Look, { rand }: Kit) {
  const { strata, rock: stone } = LAND[look], h = 9 + r * 0.42, shape = blot(1, Math.max(10, Math.round(r * 0.7)), rand, 0.2), layers = 6
  let y = -1.5, k = 1.04
  for (let i = 0; i < layers; i++) {
    const t = h * (0.7 + rand() * 0.6) / layers, slope = i % 2 ? 0.985 : 0.95
    b.prism(shade(strata[i % strata.length], 0.92 + rand() * 0.14), shape.map(([u, v], j): [number, number] => { const w = r * k * (1 + Math.sin(j * 2.4 + i * 1.7) * 0.03); return [u * w, v * w] }), t, { y }, slope, shade(strata[(i + 1) % strata.length], 1.06))
    y += t; k *= slope * (i % 2 ? 0.88 : 0.95)
  }
  for (let i = 0; i < r * 0.8; i++) { const a = rand() * 6.3, s = 0.4 + rand() ** 2 * 1.4; b.blob(shade(stone, 0.8 + rand() * 0.35), s, { x: Math.cos(a) * r, y: s * 0.2, z: Math.sin(a) * r, ry: rand() * 6 }, 0) }
}

/** A stack of logs lying along x. */
function logs(b: Batch, x: number, z: number, long: number, across: number, high: number, r: number, rand: () => number) {
  for (let j = 0; j < high; j++) for (let i = 0; i < across - j; i++) {
    const o = x + (rand() - 0.5) * 0.5 - long / 2, y = r + j * r * 1.75, v = z + (i - (across - j - 1) / 2) * r * 2
    b.cylinder(shade([0x7a5a40, 0x8a6547, 0x6b4f3a][Math.floor(rand() * 3)], 0.9 + rand() * 0.25), r, long, { x: o, y, z: v, rz: AXLE }, 9).cylinder(CUT, r * 0.86, long + 0.06, { x: o - 0.03, y, z: v, rz: AXLE }, 9)
  }
}
function sheep(b: Batch, x: number, z: number, ry: number, k = 1) {
  const c = Math.cos(ry), s = Math.sin(ry), at = (u: number, v: number, y: number) => ({ x: x + (u * c + v * s) * k, z: z + (-u * s + v * c) * k, y: y * k, ry })
  for (const u of [-0.25, 0.25]) for (const v of [-0.4, 0.4]) b.box(DARK, 0.13 * k, 0.5 * k, 0.13 * k, at(u, v, 0))
  b.blob(0xf1ead9, 0.62 * k, { ...at(0, 0, 0.82), sz: 1.35, sy: 0.85 }, 1).blob(0xf1ead9, 0.3 * k, at(0, 0.62, 1.12), 1).box(DARK, 0.3 * k, 0.34 * k, 0.42 * k, at(0, 0.92, 0.88))
}
function bale(b: Batch, x: number, z: number, ry = 0) {
  const c = Math.cos(ry), s = Math.sin(ry)
  b.cylinder(STRAW, 0.8, 1.3, { x: x - c * 0.65, y: 0.8, z: z + s * 0.65, ry, rz: AXLE }, 12); for (const o of [-0.35, 0.25]) b.cylinder(shade(STRAW, 0.8), 0.82, 0.1, { x: x + c * o, y: 0.8, z: z - s * o, ry, rz: AXLE }, 12)
}
function fence(b: Batch, x0: number, z0: number, x1: number, z1: number, colour: Colour = WOOD) {
  const l = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(-(z1 - z0), x1 - x0), n = Math.round(l / 2.2)
  for (let i = 0; i <= n; i++) b.box(shade(colour, 0.8), 0.2, 1.15, 0.2, { x: x0 + (x1 - x0) * i / n, z: z0 + (z1 - z0) * i / n })
  for (const y of [0.45, 0.85]) b.box(colour, l, 0.12, 0.08, { x: (x0 + x1) / 2, y, z: (z0 + z1) / 2, ry })
}
const roofs = (b: Batch, roof: Colour, w: number, h: number, rise: number, d: number, rand: () => number, snow: boolean) => { // courses, odd tiles, and snow
  const pitch = Math.atan2(rise, d / 2), on = (c: Colour, wide: number, long: number, x: number, down: number, s: number, thick: number) => b.box(c, wide, thick, long, { x, y: h + rise * (1 - down), z: s * down * d / 2, rx: s * pitch })
  for (const s of [-1, 1]) {
    for (let i = 1; i < 6; i++) on(shade(roof, 0.8), w, 0.08, 0, i / 6, s, 0.05)
    if (snow) on(SNOW, w + 0.15, Math.hypot(d / 2, rise) * 0.86, 0, 0.42, s, 0.22)
    else for (let i = 0; i < 7; i++) on(shade(roof, 0.84 + rand() * 0.34), 0.7 + rand() * 1.3, 0.5, (rand() - 0.5) * (w - 1.6), 0.15 + rand() * 0.7, s, 0.06)
  }
}
/** A log cabin with a porch. */
const cabin = (roof: Colour, snow: boolean): Draw => (b, g, { rand }) => {
  const w = 8.6, d = 5.8, h = 2.8, rise = 2.5, wall = 0x8a5f3e
  b.box(wall, w, h, d); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) b.box(shade(wall, i % 2 ? 0.8 : 1.14), w + 0.4, h / 5 - 0.06, 0.16, { y: i * h / 5, z: s * (d / 2 + 0.05) })
  b.gable(roof, wall, w + 1, rise, d + 1.4, { y: h }); roofs(b, roof, w + 1, h, rise, d + 1.4, rand, snow); b.box(snow ? SNOW : shade(roof, 0.7), w + 1.2, 0.2, 0.4, { y: h + rise - 0.04 })
  b.box(0x9b7b66, 0.95, rise + 0.9, 0.95, { x: w * 0.3, y: h, z: -d * 0.16 }).box(snow ? SNOW : 0x7b5f4e, 1.2, 0.2, 1.2, { x: w * 0.3, y: h + rise + 0.9, z: -d * 0.16 })
  b.box(WOOD, w, 0.22, 1.9, { z: d / 2 + 0.9 }).box(snow ? SNOW : shade(roof, 1.1), w + 0.4, 0.14, 2.2, { y: 2.45, z: d / 2 + 1, rx: 0.2 }); for (const u of [-w / 2 + 0.2, 0, w / 2 - 0.2]) b.box(DARKWOOD, 0.16, 2.3, 0.16, { x: u, z: d / 2 + 1.8 })
  b.box(0x3f5f4a, 1.1, 2, 0.12, { x: -0.4, z: d / 2 + 0.1 }); pair(s => g.box(GLASS, 1.3, 1, 0.14, { x: s * 2.6, y: 1.1, z: d / 2 + 0.08 }))
}
const tents: Draw = (b, g, { rand }) => {
  for (const [x, z, c, a] of [[-2.7, 0, 0xd98f4a, 0.3], [2.6, 0.5, 0x4f8f8a, -0.25]] as const) { b.gable(c, shade(c, 0.7), 4, 2.3, 3.6, { x, z, ry: Math.PI / 2 + a }).box(CREAM, 0.12, 0.1, 4.2, { x, y: 2.26, z, ry: a }) }
  for (let i = 0; i < 8; i++) b.blob(0x7d7872, 0.24, { x: Math.cos(i * 0.8) * 0.8, y: 0.1, z: 3.4 + Math.sin(i * 0.8) * 0.8 }, 0); g.cone(0xff9d2e, 0.4, 0.9, { y: 0.1, z: 3.4 }, 6).cone(0xffe08a, 0.22, 0.6, { y: 0.2, z: 3.4 }, 6)
  for (const x of [-1.9, 1.9]) b.cylinder(WOOD, 0.26, 1.7, { x: x - 0.4, y: 0.26, z: 3.6 + rand() * 0.3, rz: AXLE, ry: x * 0.3 }, 8)
}
/** An aeroplane that didn't mean to stop here. */
const plane: Draw = (b, _, { rand }) => {
  const body = 0xd9d4c8, trim = 0x4b6fa5
  b.offset = { ...b.offset, ry: (b.offset?.ry ?? 0) + 0.9 }
  b.box(body, 2.4, 2.2, 13, { y: 0.7, z: -1 }).taper(shade(body, 0.92), 2.4, 2.2, 3, 1.4, 1.2, { y: 0.7, z: 5.5 }).box(trim, 0.5, 0.06, 12.6, { y: 2.92, z: -1 }).box(0x2c3f4d, 1.9, 0.7, 1.6, { y: 2.6, z: 3.6 }).box(body, 9, 0.26, 3, { x: -5.6, y: 0.7, z: 1.6, rz: 0.09 }).box(body, 11.4, 0.26, 3, { x: 6.6, y: 1.5, z: 1.6, rz: -0.05 })
  pair(u => b.box(trim, 1.5, 0.28, 3.04, { x: u * (u < 0 ? 9.2 : 11), y: u < 0 ? 0.3 : 1.42, z: 1.6 }).box(shade(body, 0.8), 1, 0.9, 2.6, { x: u * 4.6, y: 1.3, z: 2.4 }).box(DARK, 0.2, 0.24, 0.1, { x: u * 4.6, y: 1.7, z: 3.8 }))
  b.box(body, 7.4, 0.2, 1.8, { y: 2.2, z: -7.2 }).box(trim, 0.24, 2.4, 1.9, { y: 2.8, z: -7.3 }).box(0x3a302a, 2.45, 2.25, 0.5, { y: 0.68, z: -3.4 }).box(0x6b6058, 1.4, 0.05, 1.2, { x: 0.3, y: 2.95, z: 0.6 })
  for (let i = 0; i < 8; i++) b.box(shade(0xb9b3a8, 0.8 + rand() * 0.3), 0.4 + rand(), 0.1, 0.3 + rand(), { x: (rand() - 0.5) * 18, y: 0.05, z: (rand() - 0.5) * 18, ry: rand() * 3, rx: 0.2 })
}
const car = (b: Batch, colour: Colour, x: number, z: number, ry: number) => {
  const c = Math.cos(ry), s = Math.sin(ry), at = (u: number, v: number, y = 0) => ({ x: x + u * c + v * s, z: z - u * s + v * c, y, ry })
  b.taper(colour, 2.1, 0.75, 3.9, 1.98, 3.7, at(0, 0, 0.08)).taper(0x2b2725, 1.86, 0.55, 2.3, 1.45, 1.45, at(0, -0.25, 0.83)).taper(colour, 1.5, 0.14, 1.5, 1.25, 1.2, at(0, -0.25, 1.37)).box(0x3a302a, 1.3, 0.03, 0.8, at(0.1, 1.4, 0.83)).box(shade(colour, 1.3), 0.7, 0.04, 0.6, at(-0.4, -1.5, 0.82))
}
const tower = (b: Batch, w: number, h: number, colour: Colour, brace: number[]) => {
  pair(u => pair(v => { b.box(colour, 0.32, h, 0.32, { x: u * w, z: v * w }); for (const y of brace) b.box(colour, w * 2.2, 0.16, 0.16, { y, z: v * w, rz: u * 0.75 }).box(colour, 0.16, 0.16, w * 2.2, { x: u * w, y, rx: v * 0.75 }) }))
}

export const LANDMARKS: Record<Landmark, Draw> = {
  /** The sea was here first. */
  shipwreck(b, _, { rand }) {
    const hull = 0x8a4a34, on = (z: number) => 2.7 * Math.sqrt(Math.max(0, 1 - ((z + 1) / 8.6) ** 2)) // half its width along the way
    b.offset = { ...b.offset, ry: (b.offset?.ry ?? 0) + 1.2, rz: 0.2, y: (b.offset?.y ?? 0) - 0.5 }
    for (let i = 0; i < 15; i++) { const z = -8 + i * 1.02, w = on(z), torn = i > 4 && i < 8; pair(s => { b.box(shade(i % 4 === 1 ? 0xa86a3c : hull, 0.8 + rand() * 0.3), 0.24, torn && s > 0 ? 1.2 : 3.6 + (i > 11 ? (i - 11) * 0.4 : 0), 1.1, { x: s * w, z, ry: s * -(z + 1) * 0.045 }).box(0x5d3a2c, 0.3, 0.3, 1.12, { x: s * w, y: torn && s > 0 ? 1.1 : 3.5, z, ry: s * -(z + 1) * 0.045 }) }); if (!torn) b.box(shade(0x9a7a5a, 0.85 + rand() * 0.25), w * 2, 0.14, 0.96, { y: 2.9, z }) }
    b.box(CREAM, 3.2, 2.6, 3, { y: 3, z: -4.6 }).box(0x33343c, 3.24, 0.8, 2.2, { y: 4.2, z: -4.5 }).box(shade(CREAM, 0.85), 3.7, 0.24, 3.5, { y: 5.5, z: -4.6 }).cylinder(RED, 0.75, 2.6, { y: 5.6, z: -5.2 }, 12).cylinder(DARK, 0.78, 0.5, { y: 7.7, z: -5.2 }, 12)
    b.box(DARKWOOD, 0.26, 7, 0.26, { y: 2.8, z: 2.4, rx: 0.12 }).box(DARKWOOD, 3.6, 0.18, 0.18, { y: 7.6, z: 3 })
  },
  oasis(b, _, { rand }) { // the water is in Stages.ts
    for (let i = 0; i < 7; i++) { const a = i * 0.9 + rand() * 0.3, d = 1.2 + rand() * 5.4; palm(b, 4.6 + rand() * 2.2, rand, Math.cos(a) * d, Math.sin(a) * d) }
    for (let i = 0; i < 18; i++) { const a = rand() * 6.3, d = 1 + rand() * 6.4; b.blob(shade(0x6f8f44, 0.8 + rand() * 0.4), 0.3 + rand() * 0.5, { x: Math.cos(a) * d, y: 0.2, z: Math.sin(a) * d, sy: 0.8 }, 0) }
    b.gable(CORAL, shade(CORAL, 0.7), 3.6, 2, 3.2, { x: -5.6, z: 3.4, ry: 0.8 })
  },
  bus(b) { // it was only meant to go as far as the ring road
    b.offset = { ...b.offset, ry: (b.offset?.ry ?? 0) + 1.3 }
    b.box(0xc98a3c, 2.6, 1.3, 8.6, { y: 0.2 }).box(0xd8c3a0, 2.6, 1.6, 8.5, { y: 1.5 }).taper(0xc9b490, 2.6, 0.2, 8.5, 2.2, 8, { y: 3.1 }); for (let i = 0; i < 6; i++) b.box(DARK, 2.64, 0.8, 0.8, { y: 1.8, z: -3.2 + i * 1.25 })
    for (const [u, v, w, d] of [[-0.5, -2.4, 1, 1.6], [0.6, 0.6, 0.8, 1.2], [-0.3, 2.4, 1.2, 0.9]]) b.box(RUST, w, 0.03, d, { x: u, y: 3.3, z: v })
    b.box(CREAM, 0.16, 3, 0.16, { x: 3, z: 2 }).cylinder(RED, 0.7, 0.12, { x: 3, y: 3.2, z: 1.96, rx: Math.PI / 2 }, 14).box(BLUE, 1.5, 0.34, 0.16, { x: 3, y: 3.03, z: 2.06 }) // and there's another along in a minute
  },
  windpump(b, _, { moving }) {
    pair(u => pair(v => b.box(STEEL, 0.16, 7.4, 0.16, { x: u * 0.75, z: v * 0.75, rx: -v * 0.09, rz: u * 0.09 }))); for (const y of [2, 4, 6]) b.box(STEEL, 2 - y * 0.2, 0.1, 2 - y * 0.2, { y })
    b.cylinder(0x8f949c, 2, 0.8, { x: 4.2 }, 14).cylinder(0x6fb0b8, 1.8, 0.03, { x: 4.2, y: 0.76 }, 14).box(STEEL, 0.14, 0.14, 3.4, { y: 7.7, z: -1.8 }).box(RED, 0.08, 1.5, 1.8, { y: 7, z: -3.6 })
    const r = new Batch(); for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; r.box(i % 3 ? 0xd9d4c8 : RED, 0.7, 2.1, 0.08, { x: -Math.sin(a) * 0.8, y: Math.cos(a) * 0.8, rz: a, ry: 0.3 }) } r.cylinder(DARK, 0.4, 0.5, { rx: Math.PI / 2 }, 9)
    moving(r, { y: 7.7, z: 0.7 }, t => ({ rz: t * 1.7 }))
  },
  bones(b) { // something very large, a very long time ago
    const c = 0xf0e6cf
    for (let i = 0; i < 13; i++) b.blob(shade(c, 0.94), 0.5 - Math.abs(i - 5) * 0.03, { x: Math.sin(i * 0.3) * 0.6, y: 0.35, z: 5 - i * 1.05, sy: 0.8 }, 0)
    for (let i = 0; i < 7; i++) pair(s => { const l = 2.5 - Math.abs(i - 2.6) * 0.42, z = 2.9 - i * 1.05, x = Math.sin((i + 2) * 0.3) * 0.6; b.box(c, l, 0.2, 0.24, { x: x + s * l * 0.5, y: 0.7, z, rz: s * 0.45 }).box(c, 0.2, 2.2, 0.22, { x: x + s * l * 0.9, y: 0.6, z, rz: s * -0.25 }) })
    b.taper(c, 1.9, 1.1, 2.4, 1.3, 1.6, { z: 6.8 }).taper(shade(c, 0.95), 1.2, 0.7, 2, 0.8, 1.6, { z: 8.7 }); pair(s => b.box(DARK, 0.45, 0.1, 0.5, { x: s * 0.45, y: 1.08, z: 6.9 }).cone(shade(c, 0.9), 0.24, 1.6, { x: s * 0.9, y: 0.8, z: 6.2, rz: -s * 0.9, rx: -0.4 }, 6))
  },
  logs(b, _, { rand }) {
    logs(b, 0, 1, 7, 5, 4, 0.46, rand); logs(b, 0.5, -3.6, 6, 4, 3, 0.42, rand)
    for (const x of [-6, -2.4]) b.box(DARKWOOD, 0.24, 3, 0.24, { x, z: 4.4 }); b.gable(0x7a3a30, DARKWOOD, 5, 1.2, 3.2, { x: -4.2, y: 2.9, z: 4.4 }).box(WOOD, 3, 0.9, 0.9, { x: -4.2, z: 4.4 }).cylinder(STEEL, 0.8, 0.06, { x: -4.2, y: 1, z: 4.43, rx: Math.PI / 2 }, 16)
  },
  lookout(b, g) {
    tower(b, 1.9, 9, DARKWOOD, [2.4, 5.6]); b.box(WOOD, 5.6, 0.3, 5.6, { y: 9 }); b.offset = { ...b.offset, y: (b.offset?.y ?? 0) + 9.3 }; fence(b, -2.7, -2.7, 2.7, -2.7); fence(b, 2.7, -2.7, 2.7, 2.7); fence(b, 2.7, 2.7, -2.7, 2.7); fence(b, -2.7, 2.7, -2.7, -2.7); b.offset = { ...b.offset, y: b.offset.y! - 9.3 }
    b.box(0x9a6a44, 3.6, 2, 3.6, { y: 9.3 }).taper(0x5f7f58, 4.8, 1.6, 4.8, 0.4, 0.4, { y: 11.3 }).box(DARK, 0.1, 1.4, 0.1, { y: 12.8 }); g.box(GLASS, 3.64, 0.8, 3.64, { y: 10.1 }).blob(0xffb04a, 0.24, { y: 14.3 }); for (let i = 0; i < 14; i++) b.box(CUT, 1, 0.1, 0.16, { y: 0.5 + i * 0.62, z: 2.6 - i * 0.03 })
  },
  toadstools(b, g, { rand }) {
    for (const [x, z, k] of [[-1.8, -0.6, 1.9], [1.9, 0.9, 1.4], [0.6, -2.8, 1.1]]) { b.cylinder(CREAM, 0.42 * k, 1.5 * k, { x, z }, 9, 0.34 * k).cylinder(0xe4d8bc, 0.8 * k, 0.12 * k, { x, y: 1.45 * k, z }, 12, 1.2 * k).blob(RED, 1.35 * k, { x, y: 1.55 * k, z, sy: 0.62 }, 2); for (let i = 0; i < 8; i++) { const a = i * 2.4, e = 0.35 + (i % 3) * 0.36; b.blob(0xfff6e4, 0.19 * k, { x: x + Math.cos(a) * Math.cos(e) * 1.33 * k, y: 1.55 * k + Math.sin(e) * 0.83 * k, z: z + Math.sin(a) * Math.cos(e) * 1.33 * k, sy: 0.6 }, 0) } }
    for (let i = 0; i < 14; i++) { const a = i / 14 * 6.28, d = 4.8 + rand() * 0.6, x = Math.cos(a) * d, z = Math.sin(a) * d; b.cylinder(CREAM, 0.07, 0.3, { x, z }, 5); (i % 3 ? b : g).blob(i % 3 ? 0xd9a55b : 0x9affd0, 0.2, { x, y: 0.32, z, sy: 0.6 }, 0) }
  },
  camp: tents,
  cabin: (b, g, kit) => cabin(0x7a3a30, false)(b, g, kit),
  stones(b, _, { rand }) { // older than the road, and will be here after it
    const ring = Array.from({ length: 8 }, (_, i): [number, number] => [Math.cos(i / 8 * 6.283) * 4, Math.sin(i / 8 * 6.283) * 4])
    ring.forEach(([x, z], i) => { const ry = Math.atan2(-z, x) + Math.PI / 2, h = 3 + rand(); b.taper(shade(STONE, 0.86 + rand() * 0.2), 1.5, h, 1, 1.2, 0.8, { x, z, ry }); if (i % 3 === 0) { const [u, v] = ring[(i + 1) % 8], l = Math.hypot(u - x, v - z); b.box(shade(STONE, 1.08), l + 1.4, 0.7, 1.1, { x: (x + u) / 2, y: 3.5, z: (z + v) / 2, ry: Math.atan2(-(v - z), u - x) }) } })
    b.box(shade(STONE, 0.9), 2.2, 0.7, 1.2, { ry: 0.4 })
  },
  igloo(b, _, { rand }) { const r = 2.8; b.blob(SNOW, r, { sy: 0.85 }, 2).box(0xd3def2, r * 0.8, r * 0.42, r * 0.9, { z: r * 1.1 }).box(DARK, r * 0.45, r * 0.3, 0.06, { z: r * 1.56 }); for (let i = 0; i < 18; i++) { const a = rand() * 6.28, e = 0.3 + rand() * 0.9; b.box(0xb4c4e2, 0.9, 0.05, 0.5, { x: Math.cos(a) * Math.cos(e) * r, y: Math.sin(e) * r * 0.85, z: Math.sin(a) * Math.cos(e) * r, ry: -a + Math.PI / 2, rx: Math.PI / 2 - e }) } b.cylinder(DARKWOOD, 0.06, 2.6, { x: 2.6, z: 2.6 }, 5).box(CORAL, 0.9, 0.5, 0.05, { x: 3.05, y: 2, z: 2.6 }) },
  snowmen(b) { ([[-2.3, 1.1, RED], [0, 1.35, TEAL], [2.3, 0.9, YELLOW]] as const).forEach(([x, k, c]) => { b.blob(SNOW, k, { x, y: k * 0.7 }, 2).blob(SNOW, k * 0.72, { x, y: k * 1.9 }, 2).cylinder(c, k * 0.62, k * 0.24, { x, y: k * 2.35 }, 10).blob(0xffffff, k * 0.5, { x, y: k * 2.9 }, 2).cylinder(DARK, k * 0.6, 0.08, { x, y: k * 3.2 }, 12).cylinder(DARK, k * 0.38, k * 0.5, { x, y: k * 3.2 }, 12).cone(0xff8a2a, k * 0.1, k * 0.6, { x, y: k * 2.9, z: k * 0.4, rx: Math.PI / 2 }, 6); pair(s => b.box(DARKWOOD, k * 1.3, 0.08, 0.08, { x: x + s * k * 1.1, y: k * 2, rz: s * 0.4 }).blob(DARK, k * 0.07, { x: x + s * k * 0.17, y: k * 3.05, z: k * 0.45 }, 0)) }) },
  /** Two miles from the shore, and the kettle's on. */
  hut(b, g) {
    b.box(DARKWOOD, 4.4, 0.3, 4.2).box(CORAL, 3.6, 2.4, 3.2, { y: 0.3 }); for (let i = 0; i < 6; i++) b.box(shade(CORAL, 0.84), 0.08, 2.4, 3.24, { x: -1.6 + i * 0.64, y: 0.3 })
    b.gable(0x5d6b7d, CORAL, 4.4, 1.3, 4, { y: 2.7 }); pair(s => b.box(SNOW, 4.5, 0.2, 2.1, { y: 3.3, z: s * 1.05, rx: s * 0.58 })); b.box(CREAM, 1, 1.9, 0.1, { x: -0.7, y: 0.3, z: 1.64 }); g.box(GLASS, 0.9, 0.8, 0.1, { x: 0.9, y: 1.2, z: 1.64 })
    b.cylinder(DARK, 0.16, 1.8, { x: 1.2, y: 3, z: -0.6 }, 8).cylinder(0x2f5f7a, 0.6, 0.06, { x: 3.4, z: 2.4 }, 14).box(WOOD, 0.5, 0.5, 0.5, { x: 4.6, z: 2.4 }).cylinder(DARKWOOD, 0.04, 2.4, { x: 4.4, y: 0.5, z: 2.4, rz: 0.9 }, 5).box(RED, 0.8, 0.12, 2.2, { x: -3.4, y: 0.3, z: 1, ry: 0.4 }).box(DARKWOOD, 0.08, 0.3, 2.4, { x: -3.1, z: 1, ry: 0.4 }).box(DARKWOOD, 0.08, 0.3, 2.4, { x: -3.7, z: 1, ry: 0.4 })
  },
  plane,
  xmas(b, g) { conifer(b, 0x2f6b45, 2.4, true); for (let i = 0; i < 34; i++) { const t = i / 34, a = i * 2.4, r = 4.4 * (1 - t) + 0.3; g.blob([0xffd27a, 0xff6a5a, 0x7fd4ff, 0x9fe08a][i % 4], 0.26, { x: Math.cos(a) * r, y: 2.2 + t * 8.2, z: Math.sin(a) * r }, 0) } g.blob(YELLOW, 0.6, { y: 11.4 }, 0); for (const [x, z, c] of [[2.4, 3.2, RED], [-2.2, 3.4, TEAL], [0.3, 4.2, YELLOW]] as const) b.box(c, 1.1, 0.9, 1.1, { x, z, ry: x }).box(CREAM, 1.14, 0.92, 0.22, { x, z, ry: x }) },
  barn(b, _, { rand }) {
    const red = 0xa8372c, roof = 0x6d6670
    b.box(red, 11, 3.8, 8).gable(roof, red, 11.8, 3.2, 9.2, { y: 3.8 }); roofs(b, roof, 11.8, 3.8, 3.2, 9.2, rand, false); b.box(shade(roof, 0.7), 11.9, 0.2, 0.4, { y: 6.96 })
    b.box(shade(red, 0.7), 3.2, 3, 0.12, { z: 4.05 }); for (const a of [-0.75, 0.75]) b.box(CREAM, 4, 0.2, 0.06, { y: 1.4, z: 4.13, rz: a }); b.box(CREAM, 11.1, 0.25, 0.1, { y: 3.4, z: 4.02 })
    b.cylinder(0xc9c4b8, 2, 7.4, { x: 8, z: -1 }, 16); for (let i = 1; i < 5; i++) b.cylinder(shade(0xc9c4b8, 0.82), 2.05, 0.14, { x: 8, y: i * 1.5, z: -1 }, 16); b.blob(0xb4b6ba, 2, { x: 8, y: 7.4, z: -1, sy: 0.55 }, 2)
    bale(b, -6.4, 4.6, 0.3); bale(b, -6.8, 2.6, 1.2)
  },
  flock(b, _, { rand }) { fence(b, -4.6, 3.6, 4.6, 3.6); fence(b, -4.6, 3.6, -4.6, -3.6); for (let i = 0; i < 8; i++) sheep(b, -3.4 + (i % 4) * 2.2 + rand(), -2.6 + Math.floor(i / 4) * 3 + rand(), rand() * 6, 0.95 + rand() * 0.3); sheep(b, 0, 5.6, 0.4, 1.2) },
  scarecrow(b, _, { rand }) { b.box(DARKWOOD, 0.18, 3.6, 0.18).box(DARKWOOD, 3.2, 0.16, 0.16, { y: 2.6 }).taper(BLUE, 1.2, 1.4, 0.7, 0.95, 0.55, { y: 1.4 }).box(BLUE, 2.6, 0.4, 0.42, { y: 2.45 }).blob(0xe8c890, 0.46, { y: 3.4 }, 1).cylinder(0x9a6a44, 0.85, 0.08, { y: 3.7 }, 10).cylinder(0x9a6a44, 0.46, 0.55, { y: 3.74 }, 10, 0.36).blob(DARK, 0.24, { x: 1.2, y: 3, sz: 1.5 }, 0).cone(YELLOW, 0.06, 0.24, { x: 1.2, y: 3.04, z: 0.34, rx: Math.PI / 2 }, 4); for (let i = 0; i < 30; i++) b.blob(shade(0x6f9a4c, 0.8 + rand() * 0.4), 0.36, { x: -3.2 + (i % 6) * 1.3, y: 0.18, z: -4 + Math.floor(i / 6) * 1.6 }, 0) },
  /** It still takes 10p coins, and it still doesn't work. */
  phonebox(b, g) { b.box(0xa39a90, 2.6, 0.16, 2.6).box(RED, 1.3, 3.1, 1.3, { y: 0.1 }).box(CREAM, 1.36, 0.32, 1.36, { y: 2.6 }).box(shade(RED, 1.1), 1.5, 0.2, 1.5, { y: 3.1 }).box(WOOD, 2.6, 0.14, 0.7, { x: 3.2, y: 0.5 }).box(WOOD, 2.6, 0.6, 0.12, { x: 3.2, y: 0.7, z: -0.34 }); g.box(0x9fc4cc, 1.34, 1.9, 0.9, { y: 0.6 }).box(0x9fc4cc, 0.9, 1.9, 1.34, { y: 0.6 }); pair(s => b.box(DARK, 0.12, 0.5, 0.6, { x: 3.2 + s })) },
  tractor(b) {
    const colour = 0x3f8f4a, at = (u: number, v: number, y = 0) => ({ x: u, y, z: v })
    b.offset = { ...b.offset, ry: (b.offset?.ry ?? 0) + 1 }
    pair(s => b.cylinder(DARK, 0.95, 0.45, { ...at(s * 0.95 - 0.22, -1.1, 0.95), rz: AXLE }, 14).cylinder(YELLOW, 0.45, 0.5, { ...at(s * 0.95 - 0.25, -1.1, 0.95), rz: AXLE }, 10).cylinder(DARK, 0.5, 0.35, { ...at(s * 0.82 - 0.17, 1.5, 0.5), rz: AXLE }, 12).box(colour, 0.5, 0.12, 1.5, at(s * 0.95, -1.05, 1.92)))
    b.box(shade(colour, 0.6), 1, 0.5, 3.8, at(0, 0.1, 0.6)).box(colour, 1.05, 0.85, 1.9, at(0, 1.15, 1)).box(shade(colour, 1.15), 0.7, 0.06, 1.6, at(0, 1.15, 1.85)).cylinder(DARK, 0.09, 0.9, at(0.3, 1.5, 1.85), 6).box(0x9fd0d8, 1.4, 1.1, 1.4, at(0, -0.6, 1.4)).box(colour, 1.6, 0.14, 1.6, at(0, -0.6, 2.5))
    b.box(RED, 2, 0.8, 3, at(0, -4.4, 0.7)).box(0x5a3d28, 1.8, 0.1, 2.8, at(0, -4.4, 1.45)).blob(0x5a3d28, 0.9, { ...at(0, -4.5, 1.4), sy: 0.6, sz: 1.3 }, 1); pair(s => b.cylinder(DARK, 0.5, 0.3, { ...at(s * 1.1 - 0.15, -4.6, 0.5), rz: AXLE }, 12))
  },
  arch(b, _, { rand }) {
    const { strata } = LAND.canyon
    pair(u => { let y = -0.4; for (let i = 0; i < 4; i++) { b.prism(shade(strata[i % strata.length], 0.95 + rand() * 0.1), blot(3.2 - i * 0.3, 9, rand, 0.25), 2.2, { x: u * (7.5 - i * 0.7), y }, 0.95); y += 2.2 } })
    for (let i = 0; i < 7; i++) b.prism(shade(strata[(i + 1) % strata.length], 0.95 + rand() * 0.12), blot(2.5, 8, rand, 0.25), 2.4, { x: -6 + i * 2, y: 8 + Math.sin(i / 6 * Math.PI) * 1.4, z: (rand() - 0.5) * 0.8 }, 0.86)
  },
  billboard(b) { // facing the way that nobody comes
    for (const x of [-4, 0, 4]) b.box(DARKWOOD, 0.3, 4.6, 0.3, { x }).box(DARKWOOD, 0.2, 4.4, 0.2, { x, z: -1.1, rx: 0.5 })
    b.box(CREAM, 10.4, 4, 0.3, { y: 2.4 }).box(RED, 10.4, 0.3, 0.36, { y: 6.2 }).box(TEAL, 10, 1.3, 0.34, { y: 2.6 }).cylinder(YELLOW, 1, 0.1, { x: 3, y: 5, z: 0.12, rx: Math.PI / 2 }, 16); for (const [x, y, w] of [[-2.4, 5.2, 4.2], [-2.8, 4.5, 3.4]]) b.box(INK, w, 0.36, 0.34, { x, y }); b.taper(RED, 2.4, 0.7, 0.4, 1.4, 0.36, { x: -1, y: 3.2, z: 0.05 }); pair(s => b.cylinder(DARK, 0.3, 0.4, { x: -1 + s * 0.7, y: 3.2, z: 0, rx: Math.PI / 2 }, 10))
  },
  watertower(b) { tower(b, 1.9, 6.4, DARKWOOD, [3]); b.cylinder(WOOD, 2.8, 0.3, { y: 6.3 }, 14).cylinder(0xa87a52, 2.5, 3.6, { y: 6.6 }, 14); for (const y of [7.2, 8.4, 9.6]) b.cylinder(DARK, 2.55, 0.12, { y }, 14); b.cone(0x7a4c3a, 2.9, 1.6, { y: 10.2 }, 14).blob(DARK, 0.25, { y: 11.9 }) },
  /** They only stopped to ask the way. */
  saucer(b, g) {
    const r = 5, t = { y: 0.6, rx: 0.16, rz: 0.1 }; b.cylinder(0xaab4c0, r * 0.4, 1.3, t, 22, r * 0.96).cylinder(0xc4ced8, r * 0.96, 1.1, { ...t, y: 1.86 }, 22, r * 0.5); g.blob(0x8affc8, r * 0.4, { y: 2.7, sy: 0.7 }, 2)
    for (let i = 0; i < 12; i++) g.blob(i % 2 ? 0x8affc8 : 0xffe08a, 0.4, { x: Math.cos(i * 0.524) * r * 0.76, y: 2.35 - Math.sin(i * 0.524) * r * 0.12 + Math.cos(i * 0.524) * r * 0.07, z: Math.sin(i * 0.524) * r * 0.76 }, 0)
  },
  wagons(b, _, { rand }) {
    ([[RUST, true], [0x7a3a30, false]] as const).forEach(([c, open], i) => {
      const x = -4.8 + i * 9.6, on = { ry: Math.PI / 2 }
      b.box(DARK, 2.2, 0.5, 8.6, { ...on, y: 0.5, x }).box(c, 2.9, open ? 1.9 : 2.9, 8.4, { ...on, y: 1, x }); for (let k = 0; k < 7; k++) b.box(shade(c, 0.75), 3, open ? 1.9 : 2.9, 0.16, { ...on, y: 1, x: x - 3.9 + k * 1.3 })
      if (open) { b.box(DARK, 2.5, 0.04, 8, { ...on, y: 2.9, x }); for (let k = 0; k < 12; k++) b.blob(shade(0x9a7550, 0.8 + rand() * 0.4), 0.7 + rand() * 0.5, { z: (rand() - 0.5) * 1.6, y: 2.85, x: x + (rand() - 0.5) * 6.6, sy: 0.6, ry: rand() * 6 }, 0) }
      else b.gable(shade(c, 1.1), c, 8.5, 0.5, 3.1, { y: 3.9, x })
      for (const u of [-2.8, 2.8]) pair(v => b.cylinder(0x3b4048, 0.5, 0.2, { x: x + u, y: 0.5, z: v * 0.95 - 0.1, rx: Math.PI / 2 }, 9))
    })
    for (let i = 0; i < 12; i++) b.box(DARKWOOD, 0.5, 0.12, 3, { x: -9.6 + i * 1.75 }); pair(s => b.box(STEEL, 21, 0.16, 0.14, { y: 0.1, z: s * 0.95 }))
  },
  cars(b, _, { rand }) { car(b, 0xa8623f, -3, 0, 0); car(b, 0x6f8f8a, 2.5, 1, Math.PI); b.offset = { ...b.offset, y: (b.offset?.y ?? 0) + 1.5 }; car(b, 0x5d6b7d, -2.8, 0.2, 0.3); b.offset = { ...b.offset, y: b.offset.y! + 1.4 }; car(b, 0xb58a3c, -3, 0, -0.2); b.offset = { ...b.offset, y: b.offset.y! - 2.9 }; for (let i = 0; i < 5; i++) b.cylinder(DARK, 0.5, 0.26, { x: 0.2 + rand() * 0.4, y: i * 0.26, z: -3 + rand() * 0.3 }, 11); b.cylinder(YELLOW, 0.3, 6, { x: 5.4, z: -3 }, 8).box(YELLOW, 6, 0.4, 0.4, { x: 3, y: 6, z: -3 }).box(DARK, 0.06, 2.4, 0.06, { x: 0.4, y: 3.6, z: -3 }).cylinder(RED, 0.8, 0.4, { x: 0.4, y: 3.3, z: -3 }, 12) },
  dish(b, g, { moving }) {
    b.cylinder(0xb9bcbe, 2.4, 3.4, {}, 12, 1.7).box(0xd8d4ca, 4, 2.6, 3, { x: 5, z: -1 }).box(0xb9b3a8, 4.4, 0.24, 3.4, { x: 5, y: 2.6, z: -1 }); g.box(0x7fa9b4, 2.6, 0.9, 0.1, { x: 5, y: 1.1, z: 0.52 })
    const d = new Batch().cylinder(0xeceff1, 1.2, 1.9, {}, 22, 5.6).cylinder(0xc9d0d6, 5.1, 0.02, { y: 1.88 }, 22).cylinder(0xdfe5e9, 3.4, 0.02, { y: 1.93 }, 22); for (let i = 0; i < 3; i++) d.box(STEEL, 0.14, 3.6, 0.14, { x: Math.cos(i * 2.1) * 1.4, y: 1.8, z: Math.sin(i * 2.1) * 1.4, rx: -Math.sin(i * 2.1) * 0.36, rz: Math.cos(i * 2.1) * 0.36 }); d.cylinder(RED, 0.5, 0.6, { y: 5.2 }, 8)
    moving(d, { y: 3.4 }, t => ({ rx: 0.55, ry: t * 0.2 }))
  },
  pumpjack(b, _, { moving }) {
    b.box(0x77757a, 2.2, 0.3, 8).box(DARK, 1.6, 1.4, 2, { y: 0.3, z: -2.8 }).box(YELLOW, 1.7, 0.3, 2.1, { y: 1.5, z: -2.8 }).cylinder(DARK, 0.3, 1.4, { y: 0.2, z: 3.6 }, 8); pair(u => pair(v => b.box(RED, 0.24, 4, 0.24, { x: u * 0.7, z: v * 0.9, rx: -v * 0.22 })))
    moving(new Batch().box(RED, 0.6, 0.6, 7.4, { y: -0.3 }).taper(RED, 0.7, 2.2, 1, 0.7, 0.6, { y: -1.4, z: 3.9 }).box(DARK, 1, 1.5, 1.3, { y: -0.9, z: -3.2 }), { y: 4.1 }, t => ({ rx: Math.sin(t * 1.5) * 0.24 }))
  },
  /** Warmed by the volcano, at the volcano's own pace. */
  spring(b, g, { rand }) {
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; b.blob(shade(0x77707c, 0.8 + rand() * 0.4), 0.7 + rand() * 0.3, { x: Math.cos(a) * 3.6, y: 0.2, z: Math.sin(a) * 3.6, ry: rand() * 6 }, 0) }
    g.cylinder(0x6fe0e0, 3.4, 0.36, {}, 18); for (const [x, z] of [[-1.2, 0.4], [1.3, -0.8]]) b.blob(0xf0c9a4, 0.36, { x, y: 0.7, z }, 1).cylinder(x < 0 ? CORAL : YELLOW, 0.4, 0.22, { x, y: 0.9, z }, 9)
    b.box(WOOD, 2, 0.14, 0.7, { x: 5.4, y: 0.5 }).box(CREAM, 0.7, 0.1, 0.5, { x: 5, y: 0.64 }).cylinder(DARKWOOD, 0.1, 3, { x: -4.6, z: 1.6 }, 6).cone(CORAL, 2.2, 0.9, { x: -4.6, y: 2.8, z: 1.6 }, 10)
  },
  /** Exit through it. */
  kiosk(b, g) {
    b.box(TEAL, 5, 2.6, 3.4).box(CREAM, 5.4, 0.3, 3.8, { y: 2.6 }).box(CREAM, 4.4, 0.16, 0.8, { y: 1, z: 1.9 }); g.box(0xffe0a0, 4, 1.2, 0.1, { y: 1.2, z: 1.72 }); for (let i = 0; i < 9; i++) b.box(i % 2 ? CREAM : CORAL, 0.58, 0.08, 1.6, { x: -2.32 + i * 0.58, y: 2.5, z: 2.4, rx: 0.3 })
    b.cone(0x5a4650, 1.5, 1.7, { y: 2.9 }, 10); g.cone(0xff7a3d, 0.7, 0.9, { y: 3.9 }, 8).blob(0xffd27a, 0.4, { y: 4.7 }, 0) // a small volcano, not to scale
    b.cylinder(DARK, 0.06, 1.7, { x: 4, z: 2 }, 6); for (let i = 0; i < 3; i++) b.box([CREAM, YELLOW, CORAL][i], 0.7, 0.36, 0.06, { x: 4, y: 0.7 + i * 0.45, z: 2 })
  },
  drill(b, g, { moving }) {
    tower(b, 1.5, 8, YELLOW, [2.6, 5.4]); b.box(DARK, 5, 0.4, 5).box(YELLOW, 3.6, 0.4, 3.6, { y: 8 }).box(STEEL, 3, 2, 2, { x: -4, z: 0.4 }).box(RED, 3.1, 0.3, 2.1, { x: -4, y: 1.4, z: 0.4 }).cylinder(DARK, 0.2, 1.4, { x: -4.8, y: 2, z: 0.4 }, 8); pair(s => g.blob(0xfff2cf, 0.3, { x: s * 1.6, y: 8.6, z: 1.6 }, 0)); g.cylinder(0xff7a3d, 1.2, 0.06, { y: 0.4 }, 12)
    const d = new Batch().cylinder(STEEL, 0.36, 7.4, {}, 8); for (let i = 0; i < 12; i++) d.box(0x5d6472, 1.1, 0.16, 0.3, { y: 0.4 + i * 0.4, ry: i * 0.6 }); moving(d, { y: 0.5 }, t => ({ ry: t * 5, y: 0.5 + Math.sin(t) * 0.4 }))
  },
}

/** A fuel pump, with the price that you would expect out here. */
export const pump: Draw = (b, g) => {
  b.box(0x9a958c, 4, 0.2, 3).box(RED, 1.3, 2.2, 0.9, { y: 0.2 }).box(CREAM, 1.34, 0.5, 0.94, { y: 0.9 }).box(DARK, 0.9, 0.5, 0.1, { y: 1.6, z: 0.45 }).cylinder(DARK, 0.06, 1.5, { x: 0.8, y: 0.5 }, 6).cylinder(YELLOW, 0.75, 0.24, { y: 3.1, z: -0.12, rx: Math.PI / 2 }, 18)
  g.cylinder(0xfff0c0, 0.55, 0.3, { y: 3.1, z: -0.15, rx: Math.PI / 2 }, 16); b.box(DARK, 0.16, 0.4, 0.16, { y: 2.3 }); pair(s => b.cylinder(s < 0 ? BLUE : RED, 0.5, 1.2, { x: s * 2.6, z: -0.6 }, 12).cylinder(DARK, 0.52, 0.1, { x: s * 2.6, y: 0.55, z: -0.6 }, 12))
}
/** Where a car gets put back together. */
export const service = (colour: Colour): Draw => (b, g) => {
  for (const x of [-3, 3]) for (const z of [-2, 2]) b.box(CREAM, 0.14, 2.7, 0.14, { x, z }); b.taper(colour, 6.8, 1.4, 4.8, 0.4, 0.4, { y: 2.6 }).box(CREAM, 6.9, 0.3, 4.9, { y: 2.45 }); g.blob(0xfff2cf, 0.2, { y: 2.3 }, 0)
  const t = TRAFFIC[0]; t.build(b, 0xf2b84a); for (const z of [-1.2, 1.2]) pair(s => b.box(STEEL, 0.3, 0.4, 0.3, { x: s * 0.8, z }))
  b.box(RED, 1.2, 1.2, 0.7, { x: -4.2, z: 0.4 }).box(CREAM, 0.9, 0.06, 0.72, { x: -4.2, y: 0.8, z: 0.42 }); for (let i = 0; i < 4; i++) b.cylinder(DARK, 0.42, 0.26, { x: 4.4, y: i * 0.27, z: 0.8 }, 12)
}
/** A timber ramp: its foot is at the middle, and it climbs towards +z. */
export function ramp(b: Batch, long: number, half: number, high: number, look: Look) {
  const a = Math.atan2(high, long), l = Math.hypot(long, high), n = 14
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; b.box(i > n - 3 ? (i % 2 ? RED : CREAM) : shade(look === 'winter' ? 0xa98a6a : 0xb98d5c, 0.86 + (i * 7 % 5) * 0.06), half * 2, 0.16, l / n - 0.05, { y: t * high - 0.12, z: t * long, rx: -a }) }
  pair(s => { b.box(DARKWOOD, 0.2, 0.34, l, { x: s * (half - 0.1), y: high / 2 - 0.36, z: long / 2, rx: -a }); for (const t of [0.4, 0.7, 0.985]) b.box(DARKWOOD, 0.26, high * t + 0.6, 0.26, { x: s * (half - 0.3), y: -0.7, z: long * t }) })
  for (const t of [0.7, 0.985]) b.box(DARKWOOD, half * 2, 0.2, 0.2, { y: high * t * 0.45, z: long * t }); b.box(shade(DARKWOOD, 0.7), half * 2 - 0.4, high - 0.3, 0.12, { y: -0.1, z: long - 0.2 })
  for (const x of [-2, 0, 2]) pair(s => b.box(YELLOW, 0.24, 0.03, 1.3, { x: x + s * 0.4, y: high * 0.55 + 0.05, z: long * 0.55, ry: -s * 0.75, rx: -a })) // arrows, in case it wasn't obvious
}
type Corner = [x: number, y: number, z: number]
/** A straight piece of anything, from one place to another. */
const beam = (b: Batch, colour: Colour, w: number, [x, y, z]: Corner, [p, q, r]: Corner) => { const l = Math.hypot(p - x, q - y, r - z); b.box(colour, w, l, w, { x, y, z, ry: Math.atan2(p - x, r - z), rx: Math.acos((q - y) / l) }) }
/** An outline standing up and facing along z, with some thickness. */
const slab = (b: Batch, colour: Colour, outline: [number, number][], hole: [number, number][], thick: number, place: Place) => { const s = new Shape(), trace = (p: Shape, c: [number, number][]) => { c.forEach(([x, y], i) => i ? p.lineTo(x, y) : p.moveTo(x, y)); return p }; trace(s, outline); s.holes.push(trace(new Shape(), hole)); b.add(new ExtrudeGeometry(s, { depth: thick, bevelEnabled: false }).translate(0, 0, -thick / 2), colour, place) }

/** One way over a river, drawn round its middle and running along z, with 0 the height of its ends. */
export function bridge(b: Batch, { kind, long, y }: Bridge, look: Look) {
  const rise = SPAN.rise[kind], half = SPAN.half, rand = seeded(Math.round(long * 977 + y * 131)), bed = -y - 1.4
  const deck = (z: number) => bow(rise, z / long), tilt = (z: number) => Math.atan(deck(z - 0.5) - deck(z + 0.5))
  /** Boards laid across, as wide as `wide`, some of them missing. */
  const boards = (colour: Colour, wide: number, gap: number, lost = 0) => { const n = Math.round(long * 2 / (wide + gap)); for (let i = 0; i <= n; i++) { const z = (i / n * 2 - 1) * long, loose = lost ? 1 : 0; if (rand() < lost && Math.abs(z) < long - 1) continue; b.box(shade(colour, 0.84 + rand() * 0.26), half * 2 - loose * rand() * 0.5, 0.16, wide, { x: loose * (rand() - 0.5) * 0.4, y: deck(z) - 0.12, z, rx: tilt(z), ry: loose * (rand() - 0.5) * 0.09 }) } }
  if (kind === 'timber') {
    const POLE = 0x7a5638
    boards(0xb98d5c, 0.72, 0.06); pair(s => { b.box(DARKWOOD, 0.4, 0.5, long * 2, { x: s * (half - 0.5), y: -0.64 }).box(POLE, 0.34, 0.34, long * 2, { x: s * (half + 0.05), y: 0.02 }).box(POLE, 0.2, 0.26, long * 2, { x: s * (half + 0.05), y: 0.98 }) })
    for (let k = -2; k <= 2; k++) { // big legs, in frames
      const z = k * long * 0.42
      pair(s => { b.cylinder(shade(POLE, 0.9 + rand() * 0.2), 0.42, 1.5 - bed, { x: s * (half + 0.42), y: bed, z }, 9).cylinder(CUT, 0.36, 0.06, { x: s * (half + 0.42), y: 1.5, z }, 9); if (Math.abs(k) < 2) { b.cylinder(DARKWOOD, 0.3, -bed - 0.6, { x: s * 1.5, y: bed, z }, 8); beam(b, DARKWOOD, 0.26, [s * (half + 0.4), bed + 0.9, z + 0.3], [-s * (half + 0.4), -0.7, z + 0.3]); beam(b, POLE, 0.4, [s * (half + 2.9), bed, z], [s * (half + 0.5), -0.6, z]) } })
      b.box(DARKWOOD, half * 2 + 1.6, 0.5, 0.5, { y: -1.05, z })
      if (k < 2) pair(s => { beam(b, DARKWOOD, 0.24, [s * (half + 0.5), Math.max(bed + 0.6, -3.4), z], [s * (half + 0.5), -0.8, z + long * 0.42]) })
    }
  } else if (kind === 'covered') {
    const BARN = 0xb0362b, ROOF = look === 'winter' ? SNOW : 0x584a44, tall = 4.5, wall = 3.1, out = half + 0.35, n = Math.round(long * 2 / 0.62)
    boards(0xa98a6a, 0.8, 0.05)
    pair(s => {
      for (let i = 0; i < n; i++) b.box(shade(BARN, 0.86 + rand() * 0.22), 0.16, wall + 0.55, long * 2 / n - 0.05, { x: s * out, y: -0.6, z: (i + 0.5) / n * long * 2 - long })
      b.box(CREAM, 0.26, 0.16, long * 2, { x: s * out, y: wall - 0.08 }).box(DARKWOOD, 0.26, 0.3, long * 2, { x: s * out, y: tall - 0.3 }).box(DARKWOOD, 0.4, 0.5, long * 2, { x: s * (half - 0.3), y: -0.64 })
      for (let k = -4; k <= 4; k++) { const z = k * (long - 0.3) / 4; b.box(DARKWOOD, 0.24, tall, 0.24, { x: s * (out - 0.12), z }); if (k < 4) beam(b, WOOD, 0.18, k % 2 ? [s * out, wall, z] : [s * out, tall - 0.2, z], k % 2 ? [s * out, tall - 0.2, z + long / 4] : [s * out, wall, z + long / 4]) }
    })
    // The roof is two leaning sheets, with shingles.
    const eave = out + 0.8, up = 2.3, lean = Math.atan2(up, eave), run = Math.hypot(up, eave), rows = 5
    pair(s => { for (let i = 0; i < rows; i++) { const t = (i + 0.5) / rows; b.box(shade(ROOF, 0.9 + (i % 2) * 0.12), run / rows + 0.12, 0.14, long * 2 + 1.6, { x: s * eave * (1 - t), y: tall - 0.35 + up * t, rz: -s * lean }) } }); b.box(shade(ROOF, 0.8), 0.5, 0.16, long * 2 + 1.7, { y: tall - 0.35 + up })
    const w = half - 0.25, arch: [number, number][] = [[-w, -0.7], [w, -0.7], [w, 3]]; for (let i = 1; i <= 8; i++) arch.push([Math.cos(i / 8 * Math.PI) * w, 3 + Math.sin(i / 8 * Math.PI) * 1.15])
    pair(s => {
      slab(b, BARN, [[-out, -0.7], [out, -0.7], [out, tall - 0.2], [0, tall + up - 0.5], [-out, tall - 0.2]], arch, 0.24, { z: s * (long + 0.05) })
      pair(t => { b.box(CREAM, 0.24, 3.7, 0.12, { x: t * (w + 0.12), y: -0.6, z: s * (long + 0.2) }); beam(b, CREAM, 0.22, [t * (out + 0.7), tall - 0.55, s * (long + 0.72)], [0, tall + up - 0.4, s * (long + 0.72)]) })
      b.box(STONE, out * 2 + 0.6, 1.5 - bed * 0.35, 1.8, { y: bed * 0.35 - 2.1, z: s * (long - 0.9) }).box(0x97948a, 2, -bed - 0.6, 1.8, { x: 0, y: bed, z: s * long * 0.34 }).box(STONE, out * 2, 0.5, 2, { y: -1.15, z: s * long * 0.34 })
    })
  } else if (kind === 'arch') {
    const IRON = 0xa4452f, DEEP = shade(IRON, 0.76), end = long * 0.74, side = half + 0.4, top = 6.2, n = 12, at = (i: number) => (i / n * 2 - 1) * end, high = (z: number) => deck(z) + top * (1 - (z / end) ** 2) + 0.2
    boards(0x8d8378, 1.1, 0.04)
    pair(s => {
      const x = s * side
      for (let i = 0; i < n; i++) { // the bow, the string and what's in between
        const [u, v] = [at(i), at(i + 1)]
        beam(b, IRON, 0.5, [x, high(u), u], [x, high(v), v]); beam(b, DEEP, 0.44, [x, deck(u) - 0.3, u], [x, deck(v) - 0.3, v]); beam(b, IRON, 0.14, [x, deck(u) + 1, u], [x, deck(v) + 1, v])
        if (i) { b.box(IRON, 0.2, high(u) - deck(u), 0.2, { x, y: deck(u), z: u }); if (i < n - 1) beam(b, DEEP, 0.12, [x, i < n / 2 ? deck(u) : high(u), u], [x, i < n / 2 ? high(v) : deck(v), v]) }
      }
      for (const e of [-1, 1]) { // plates with a curved top at each end, and stone in the river with caps on
        const m = (long + end) / 2 * e, l = long - end
        b.box(IRON, 0.22, 1.1, l, { x, y: deck(m) - 0.45, z: m }).box(DEEP, 0.4, 0.16, l, { x, y: deck(m) + 0.62, z: m }); for (let k = 0; k < 4; k++) b.box(DEEP, 0.34, 1, 0.1, { x, y: deck(m) - 0.4, z: m + (k / 3 - 0.5) * (l - 0.3) })
        b.box(STONE, 1.5, 1.9 - bed, 1.5, { x: s * (side + 0.7), y: bed, z: e * end }).box(0xc4c1b4, 1.9, 0.3, 1.9, { x: s * (side + 0.7), y: 1.9, z: e * end }).taper(0xc4c1b4, 1.6, 0.6, 1.6, 0.3, 0.3, { x: s * (side + 0.7), y: 2.2, z: e * end })
      }
    })
    for (const e of [-1, 1]) b.box(0x97948a, side * 2 + 1.4, -bed - 0.7, 1.7, { y: bed, z: e * end })
    for (let i = 3; i <= n - 3; i++) { const u = at(i), v = at(i + 1); b.box(IRON, side * 2, 0.26, 0.26, { y: high(u) - 0.1, z: u }); if (i < n - 3) pair(s => beam(b, DEEP, 0.14, [s * side, high(u), u], [-s * side, high(v), v])) }
  } else {
    const ROPE = 0xcdb68a, LOG = 0x7d6044, top = 5.4, n = 14, side = half + 0.12, cable = (z: number) => deck(z) + 1 + (top - 1) * (z / long) ** 2, at = (i: number) => (i / n * 2 - 1) * long
    boards(0xa08560, 0.5, 0.16, 0.13)
    pair(s => {
      const x = s * side
      for (let i = 0; i < n; i++) { const u = at(i), v = at(i + 1); beam(b, ROPE, 0.17, [x, cable(u), u], [x, cable(v), v]); beam(b, DARKWOOD, 0.16, [s * (half - 0.7), deck(u) - 0.26, u], [s * (half - 0.7), deck(v) - 0.26, v]); if (i) { beam(b, ROPE, 0.08, [x, deck(u), u], [x, cable(u), u]); if (i % 3 !== 1) beam(b, ROPE, 0.07, [x, deck(u) + 0.55, u], [x, deck(v) + 0.5, v]) } }
      pair(e => { // towers of logs that nobody checked with a level
        const z = e * long, off = (rand() - 0.3) * 0.7
        beam(b, LOG, 0.44, [s * (side + 1.3), -1.6, z - 0.9 * e], [s * (side - 0.1) + off * 0.4, top + 0.7, z + 0.1 + off * 0.5]); beam(b, LOG, 0.44, [s * (side + 1.1), -1.6, z + 1.7 * e], [s * (side - 0.1), top + 0.6 + off * 0.4, z + 0.1]); beam(b, DARKWOOD, 0.24, [s * (side + 0.75), 1.6, z - 0.6 * e], [s * (side + 0.6), 1.9, z + 1.2 * e])
        beam(b, ROPE, 0.17, [x, top + 0.1, z], [s * (side + 1.6), -0.6, z + e * 6.5]); b.cylinder(DARKWOOD, 0.22, 1.1, { x: s * (side + 1.6), y: -0.7, z: z + e * 6.5, rx: e * 0.4 }, 7)
      })
    })
    pair(e => { const z = e * long, off = (rand() - 0.5) * 0.9; beam(b, LOG, 0.38, [-side - 0.9, top + 0.1 + off, z], [side + 0.9, top + 0.1 - off, z]) })
    beam(b, 0xa08560, 0.3, [1.2, deck(0) - 0.2, 1.6], [1.5, deck(0) - 1.9, 1.9]) // hanging on
  }
}
/** A gate to drive under: two towers of tyres and a banner, chequered for the finish. */
export function gate(b: Batch, half: number, colour: Colour, chequered: boolean) {
  pair(s => { for (let i = 0; i < 9; i++) b.cylinder(i % 3 === 1 ? CREAM : 0x2b2c33, 0.8, 0.52, { x: s * half, y: i * 0.54 }, 14); b.box(DARK, 0.24, 7.6, 0.24, { x: s * half }).box(colour, 0.9, 0.6, 0.06, { x: s * (half + 0.5), y: 7 }) })
  if (!chequered) { b.box(colour, half * 2, 1.5, 0.24, { y: 5.4 }); return }
  const n = Math.round(half * 2 / 0.75), w = half * 2 / n; for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) b.box((i + j) % 2 ? INK : 0xffffff, w, 0.75, 0.24, { x: -half + (i + 0.5) * w, y: 5.4 + j * 0.75 })
}
