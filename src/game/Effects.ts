import { BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, IcosahedronGeometry, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Points, PointsMaterial, Quaternion, Vector3 } from 'three'
import type { Car } from './Car'
import type { Surface } from './Stages'

const m4 = new Matrix4(), q = new Quaternion(), p = new Vector3(), s = new Vector3()

/** What comes off the wheels on each surface: the cloud, the bits in it, and the marks left behind. `soft` ground keeps a mark even when nobody is skidding. */
export const DIRT: Record<Surface, { cloud: number; bits: number[]; mark?: number; soft?: boolean }> = {
  tarmac: { cloud: 0xf0ebe0, bits: [0x4b4c57, 0x6a6b75], mark: 0x17171c },
  wood: { cloud: 0xdcc8a6, bits: [0x94856f, 0xb8a47f] },
  track: { cloud: 0xdfc7a0, bits: [0x94755a, 0xb89468], mark: 0x5a3f28 },
  rock: { cloud: 0xc9c2b4, bits: [0x8f8a80, 0xa39d92], mark: 0x3a3a40 },
  sand: { cloud: 0xf0d8a8, bits: [0xd9b478, 0xf0d8a4], mark: 0x9a6a38, soft: true },
  grass: { cloud: 0xb7a476, bits: [0x5e6b32, 0x7a5a3a], mark: 0x3d3a1c, soft: true },
  snow: { cloud: 0xffffff, bits: [0xffffff, 0xdfe8f8], mark: 0x6a80b4, soft: true },
  ash: { cloud: 0x8a828c, bits: [0x4a434e, 0x6a626e], mark: 0x221c26, soft: true },
  mud: { cloud: 0x6e4f36, bits: [0x4b3423, 0x35241a, 0x67482f], mark: 0x1c110a, soft: true },
  ice: { cloud: 0xf2faff, bits: [0xffffff, 0xc4e6f2], mark: 0xffffff },
  water: { cloud: 0xcfeef0, bits: [0xffffff, 0xbfe6ea, 0x8fd0d8] },
  lava: { cloud: 0x3a2a30, bits: [0xff7a2e, 0xffc23d, 0xff4a1e] },
}

/** Ring buffer of tyre marks: the oldest are overwritten. */
const MARKS = 6000
export class SkidMarks {
  readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>
  private positions = new Float32Array(MARKS * 12)
  private next = 0
  private trails = new Map<number, { x: number; y: number; z: number; sx: number; sz: number }>()
  private colours = new Uint8Array(MARKS * 16)
  private tint = new Color()
  constructor() {
    const g = new BufferGeometry(), index: number[] = []
    for (let i = 0; i < MARKS; i++) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3)
    g.setIndex(index); g.setAttribute('position', new BufferAttribute(this.positions, 3)); g.setAttribute('color', new BufferAttribute(this.colours, 4, true))
    this.mesh = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }))
    this.mesh.frustumCulled = false
  }
  /** Marks from the back wheels of one car. */
  update(c: Car, n: number) {
    const { mark, soft } = DIRT[c.surface], strength = Math.max(soft && Math.abs(c.v) > 1 ? 0.42 : 0, c.slide > 0.2 ? 0.6 : 0)
    for (const [k, side] of [[0, -0.95], [1, 0.95]]) {
      const key = n * 2 + k
      if (!strength || c.air > 0.05 || mark === undefined) { this.trails.delete(key); continue }
      const x = c.x - Math.sin(c.yaw) * 1.4 - Math.cos(c.yaw) * side, z = c.z - Math.cos(c.yaw) * 1.4 + Math.sin(c.yaw) * side, y = c.stage.ground(x, z, c.y) + 0.05, last = this.trails.get(key)
      if (!last) { this.trails.set(key, { x, y, z, sx: 0, sz: 0 }); continue }
      const dx = x - last.x, dz = z - last.z, d = Math.hypot(dx, dz)
      if (d < 0.9) continue
      const sx = -dz / d * 0.21, sz = dx / d * 0.21, px = last.sx || sx, pz = last.sz || sz
      if (d < 4) {
        this.positions.set([last.x - px, last.y, last.z - pz, last.x + px, last.y, last.z + pz, x + sx, y, z + sz, x - sx, y, z - sz], this.next * 12)
        const { r, g, b } = this.tint.set(mark), one = [r * 255, g * 255, b * 255, strength * 255]
        this.colours.set([...one, ...one, ...one, ...one], this.next * 16)
        const { position, color } = this.mesh.geometry.attributes as Record<string, BufferAttribute>
        position.addUpdateRange(this.next * 12, 12); color.addUpdateRange(this.next * 16, 16); position.needsUpdate = color.needsUpdate = true
        this.next = (this.next + 1) % MARKS
      }
      this.trails.set(key, { x, y, z, sx, sz })
    }
  }
  /** Call once a frame, after drawing. */
  drawn() { for (const a of ['position', 'color']) (this.mesh.geometry.attributes[a] as BufferAttribute).clearUpdateRanges() }
  clear() { this.positions.fill(0); this.trails.clear(); this.drawn(); this.mesh.geometry.attributes.position.needsUpdate = true }
}

/** Rain, in a box that stays over whatever the camera is looking at. */
const DROPS = 900, BOX = 60, FALL = 46, TALL = 30
const near = (v: number, c: number) => c - BOX / 2 + ((v - c) % BOX + BOX) % BOX
export class Rain {
  readonly mesh = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: 0xcfe0f2, transparent: true, opacity: 0.4 }))
  private drops = Array.from({ length: DROPS }, () => [Math.random() * BOX, Math.random() * TALL, Math.random() * BOX])
  private positions = new Float32Array(DROPS * 6)
  constructor() { this.mesh.geometry.setAttribute('position', new BufferAttribute(this.positions, 3)); this.mesh.frustumCulled = false; this.mesh.visible = false }
  update(dt: number, x: number, y: number, z: number) {
    if (!this.mesh.visible) return
    this.drops.forEach((d, i) => {
      d[1] -= FALL * dt; if (d[1] < 0) d[1] += TALL
      const dx = near(d[0], x), dz = near(d[2], z)
      this.positions.set([dx, y + d[1], dz, dx + 0.12, y + d[1] + 1.3, dz + 0.1], i * 6)
    })
    this.mesh.geometry.attributes.position.needsUpdate = true
  }
}

/** Snow, in the same sort of box, taking its time. */
const FLAKES = 900
export class Snow {
  readonly mesh = new Points(new BufferGeometry(), new PointsMaterial({ color: 0xffffff, size: 0.34, transparent: true, opacity: 0.9, depthWrite: false, alphaTest: 0.05, map: dot() }))
  private flakes = Array.from({ length: FLAKES }, () => [Math.random() * BOX, Math.random() * TALL, Math.random() * BOX, Math.random() * 6])
  private positions = new Float32Array(FLAKES * 3)
  private time = 0
  constructor() { this.mesh.geometry.setAttribute('position', new BufferAttribute(this.positions, 3)); this.mesh.frustumCulled = false; this.mesh.visible = false }
  update(dt: number, x: number, y: number, z: number) {
    if (!this.mesh.visible) return
    this.time += dt
    this.flakes.forEach((f, i) => {
      f[1] -= (3 + f[3] * 0.4) * dt; if (f[1] < 0) f[1] += TALL
      this.positions.set([near(f[0] + Math.sin(this.time + f[3]) * 0.8 + this.time * 1.6, x), y + f[1], near(f[2] + Math.cos(this.time * 0.8 + f[3]) * 0.8, z)], i * 3)
    })
    this.mesh.geometry.attributes.position.needsUpdate = true
  }
}
function dot() {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!
  canvas.width = canvas.height = 32; ctx.fillStyle = '#fff'; ctx.arc(16, 16, 15, 0, 7); ctx.fill()
  return new CanvasTexture(canvas)
}

/** Chunky round puffs: tyre smoke, dust, mud, spray and sparks. */
const PUFFS = 420
export class Puffs {
  readonly mesh = new InstancedMesh(new IcosahedronGeometry(1, 1), new MeshLambertMaterial({ flatShading: true, emissive: 0xffffff, emissiveIntensity: 0.12 }), PUFFS)
  private list = Array.from({ length: PUFFS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 9, life: 1, size: 0, fall: 0, floor: 0 }))
  private next = 0
  private colour = new Color()
  constructor() { this.mesh.frustumCulled = false; this.mesh.castShadow = true; for (let i = 0; i < PUFFS; i++) this.mesh.setColorAt(i, this.colour.set(0xffffff)); this.update(0) }
  add(x: number, y: number, z: number, colour: number, size: number, life: number, vx = 0, vy = 0.6, vz = 0, fall = 0) {
    const i = this.next; this.next = (i + 1) % PUFFS
    Object.assign(this.list[i], { x, y, z, vx, vy, vz, age: 0, life, size, fall, floor: y - 0.35 })
    this.mesh.setColorAt(i, this.colour.set(colour)); this.mesh.instanceColor!.needsUpdate = true
  }
  burst(x: number, y: number, z: number, colours: number[], n: number, size: number, speed: number, fall = 9) {
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.8); this.add(x, y, z, colours[i % colours.length], size * (0.5 + Math.random()), 0.45 + Math.random() * 0.45, Math.cos(a) * v, 1 + Math.random() * speed * 0.7, Math.sin(a) * v, fall) }
  }
  update(dt: number) {
    this.list.forEach((o, i) => {
      o.age += dt
      const t = o.age / o.life
      if (t < 1) {
        o.x += o.vx * dt; o.y = Math.max(o.floor, o.y + o.vy * dt); o.z += o.vz * dt; o.vy -= o.fall * dt
        if (!o.fall) { o.vx *= 1 - 2 * dt; o.vz *= 1 - 2 * dt }
      }
      const r = t < 1 ? o.size * (o.fall ? 1 - t * 0.7 : Math.sin(Math.PI * Math.min(1, t * 0.82 + 0.18))) : 0
      this.mesh.setMatrixAt(i, m4.compose(p.set(o.x, o.y, o.z), q.identity(), s.setScalar(r)))
    })
    this.mesh.instanceMatrix.needsUpdate = true
  }
}
