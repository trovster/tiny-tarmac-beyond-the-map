import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DataTexture, DoubleSide, Group, LinearFilter, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, RGBAFormat, RingGeometry, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three'
import type { Material } from 'three'
import { Batch, flat, Grid, seeded, shade } from '../Shapes'
import { redTruck } from '../models'
import { CELL, EDGE, facing, N, REACH, SIZE, STAND, TARMAC } from '../game/Stage'
import type { Spot, Stage } from '../game/Stage'
import type { Liquid } from '../game/Stages'
import { bridge, crag, gate, LAND, LANDMARKS, pump, ramp, rock, service, tuft, wood } from './Props'
import type { Kit } from './Props'
import { DEEP, edging, Glints, MIDDLE, SHALLOW } from './Water'

const M = SIZE / 2 + 1, RANGE = 12 // points across Stage.made, and how many metres either side of an edge fit into a byte
const NOISE = `float speck(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float lump(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(speck(i), speck(i + vec2(1., 0.)), f.x), mix(speck(i + vec2(0., 1.)), speck(i + vec2(1., 1.)), f.x), f.y); }`
const glsl = (c: number) => { const { r, g, b } = new Color(c); return `vec3(${r.toFixed(4)}, ${g.toFixed(4)}, ${b.toFixed(4)})` }
/** Adds to a material: `where` is the point on the ground, in metres. */
function paint<T extends MeshLambertMaterial | MeshBasicMaterial>(m: T, uniforms: Record<string, { value: unknown }>, head: string, body: string) {
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWhere;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWhere = (modelMatrix * vec4(transformed, 1.)).xyz;')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWhere;\n${NOISE}\n${head}`).replace('#include <color_fragment>', `#include <color_fragment>\n{ vec2 where = vWhere.xz;\n${body} }`)
  }
  m.customProgramCacheKey = () => head + body
  return m
}

/** Everything that stands higher than the car lets it be seen through: a hole in the pattern between it and the camera. */
const car = { value: new Vector3() }
const seeThrough = <T extends MeshLambertMaterial>(m: T) => paint(m, { uCar: car }, 'uniform vec3 uCar;', `
  vec3 way = uCar - cameraPosition; float far = length(way); way /= far;
  float along = dot(vWhere - cameraPosition, way);
  if (along < far - 2.5 && vWhere.y > uCar.y + .5) { float off = length(vWhere - cameraPosition - way * along); if (off < 4.4 && (off < 2.6 || mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.) > .5)) discard; }`)

/** The surface of whatever fills the hollows. */
function liquid(kind: Liquid, made: DataTexture, time: { value: number }) {
  const uniforms = { uMade: { value: made }, uTime: time }, head = 'uniform sampler2D uMade; uniform float uTime;', wet = `float wet = (texture2D(uMade, (where / ${SIZE}.) * ${(1 - 1 / M).toFixed(6)} + .5).b - .5) * ${2 * RANGE}.;`
  if (kind === 'lava') return paint(new MeshBasicMaterial(), uniforms, head, `${wet}
    float slow = uTime * .22, a = lump(where * .22 + vec2(slow, -slow * .6)), b = lump(where * .6 - vec2(slow * .8, slow)), hot = a * .62 + b * .38;
    diffuseColor.rgb = mix(${glsl(0xff5a1e)}, ${glsl(0xffc23d)}, smoothstep(.42, .62, hot));
    diffuseColor.rgb = mix(diffuseColor.rgb, ${glsl(0x4a2027)}, smoothstep(.4, .36, hot));
    diffuseColor.rgb = mix(diffuseColor.rgb, ${glsl(0xffe08a)}, smoothstep(1.3, .9, wet + b));`)
  if (kind === 'ice') return paint(new MeshLambertMaterial(), uniforms, head, `${wet}
    float a = lump(where * .06), b = abs(lump(where * .11 + 7.) - .5), c = abs(lump(where * .19 + 31.) - .5);
    diffuseColor.rgb = mix(${glsl(0xa9d3e8)}, ${glsl(0xc6e4f1)}, smoothstep(.4, .6, a));
    diffuseColor.rgb = mix(diffuseColor.rgb, ${glsl(0xf4fbff)}, max(smoothstep(.012, .006, b), smoothstep(.01, .005, c)) * .85);
    diffuseColor.rgb = mix(diffuseColor.rgb, ${glsl(0xf0f5fd)}, smoothstep(2.6, 1.6, wet + a * 3.));`)
  // Three flat colours by depth, as in Tiny Tarmac 2 and 3, and the edges between them wander.
  return paint(new MeshLambertMaterial(), uniforms, `${head} float past(float d) { return clamp(d / fwidth(d) + .5, 0., 1.); }`, `${wet}
    diffuseColor.rgb = mix(${glsl(SHALLOW)}, ${glsl(MIDDLE)}, past(wet - 1.75 + (lump(where * .4) - .5) * 1.8));
    diffuseColor.rgb = mix(diffuseColor.rgb, ${glsl(DEEP)}, past(wet - 3.75 + (lump(where * .3 + 9.) - .5) * 2.6));`)
}

/** A letter on a disc, for flags and for the compass to agree with. */
export const LETTERS = 'ABCDEFGH'
function disc(text: string, back: string, ink = '#26272d') {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!, map = new CanvasTexture(canvas)
  canvas.width = canvas.height = 128; map.colorSpace = SRGBColorSpace
  const draw = () => { ctx.clearRect(0, 0, 128, 128); ctx.beginPath(); ctx.arc(64, 64, 58, 0, 7); ctx.fillStyle = back; ctx.fill(); ctx.lineWidth = 9; ctx.strokeStyle = ink; ctx.stroke(); ctx.fillStyle = ink; ctx.font = 'italic 900 88px Barlow, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(text, 61, 95); map.needsUpdate = true }
  draw(); void document.fonts.load('italic 900 88px Barlow').then(draw)
  return new SpriteMaterial({ map, fog: false })
}
/** Words on a board. */
function words(text: string, w: number, h: number, back: string, ink: string) {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!, map = new CanvasTexture(canvas)
  canvas.width = Math.round(160 * w / h); canvas.height = 160; map.colorSpace = SRGBColorSpace; map.anisotropy = 4
  const draw = () => { ctx.fillStyle = back; ctx.fillRect(0, 0, canvas.width, 160); ctx.fillStyle = ink; ctx.font = 'italic 900 128px Barlow, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(text, canvas.width / 2 - 4, 126, canvas.width - 40); map.needsUpdate = true }
  draw(); void document.fonts.load('italic 900 128px Barlow').then(draw)
  return new Mesh(new PlaneGeometry(w, h), seeThrough(new MeshLambertMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.4 })))
}

/** A ring on the ground with a little light round it, and a beam from the middle to be seen from a long way off. */
function beacon(colour: number, tall: number) {
  const o = new Group(), light = (r: number, high: number, opacity: number) => {
    const g = new CylinderGeometry(r, r, high, 40, 1, true).translate(0, high / 2, 0), n = g.attributes.position.count, tint = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) tint.fill(g.attributes.position.getY(i) > 0.5 ? 0 : 1, i * 3, i * 3 + 3)
    g.setAttribute('color', new BufferAttribute(tint, 3))
    return new Mesh(g, new MeshBasicMaterial({ color: colour, vertexColors: true, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false }))
  }
  o.add(new Mesh(new RingGeometry(REACH - 0.7, REACH, 48).rotateX(-Math.PI / 2).translate(0, 0.14, 0), new MeshBasicMaterial({ color: colour })), light(REACH, 1.8, 0.4))
  if (tall) o.add(light(0.8, tall, 0.34))
  return o
}

/** One stage, drawn. */
export class World {
  readonly root = new Group()
  readonly stage: Stage
  private time = { value: 0 }
  private moving: { mesh: Mesh; turn(t: number): { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number }; y: number }[] = []
  private glow = new MeshLambertMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0 })
  private flags: { letter: Sprite; light: Group; cloth: Mesh; done: boolean }[] = []
  private home!: Group
  private glints?: Glints
  private constructor(stage: Stage) { this.stage = stage }

  /** Makes one in little steps, so that nothing stutters while it does. */
  static *build(stage: Stage): Generator<void, World> {
    const w = new World(stage), { root } = w, { def } = stage, land = LAND[def.look], rand = seeded(def.seed * 101 + 7), pick = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)]
    yield* w.ground()
    // Things standing about.
    const solid = new Grid(48), lit = new Grid(96), kit: Kit = { rand, pick, moving: () => {} }
    let n = 0
    for (const s of stage.solids) {
      if (++n % 24 === 0) yield
      const b = solid.put(s, rand() * 6, s.y - 0.1)
      if (s.kind === 'tree') wood(b, def.look, s.size, kit); else if (s.kind === 'rock') rock(b, s.size, rand, land.rock, def.look); else if (s.kind === 'crag') { b.offset!.ry = 0; crag(b, s.r, def.look, kit) }
    }
    const small = new Grid(48)
    for (let x = -EDGE; x < EDGE; x += 9.5) { yield; for (let z = -EDGE; z < EDGE; z += 9.5) { const u = x + rand() * 9, v = z + rand() * 9; if (Math.hypot(u, v) < EDGE + 6 && stage.surface(u, v) === def.base && stage.land(u, v) > 0.5 && stage.ramp(u, v, 1) < -99) tuft(small.put({ x: u, z: v }, 0, stage.land(u, v) - 0.05), def.look, kit) } }
    if (def.liquid === 'water') { // what grows and lies along the edges, and what drifts on top
      const wet = seeded(def.seed * 53 + 5), glints: { x: number; z: number; yaw: number }[] = [], edge = (x: number, z: number) => { const y = stage.land(x, z); if (y > -0.25 && y < 1 && stage.surface(x, z) !== 'track' && !stage.over(x, z, 1.5)) edging(small.put({ x, z }, 0, y - 0.05), land.rock, wet) }
      const glint = (x: number, z: number, yaw: number) => { if (stage.land(x, z) < -0.2) glints.push({ x, z, yaw }) }
      for (const [i, line] of stage.rivers.entries()) for (let k = 1; k < line.length; k++) {
        const [ax, az] = line[k - 1], [bx, bz] = line[k], long = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(bx - ax, bz - az), half = def.rivers![i].wide / 2, at = (d: number, left: number) => [ax + Math.sin(yaw) * d + Math.cos(yaw) * left, az + Math.cos(yaw) * d - Math.sin(yaw) * left] as const
        for (let d = 0; d < long; d += 0.8) glint(...at(d, (wet() - 0.5) * half * 1.7), yaw)
        for (let d = 0; d < long; d += 1.3) edge(...at(d, (wet() < 0.5 ? -1 : 1) * (half - 0.8 + wet() * 3.4)))
      }
      for (const [x, z, r] of def.pools ?? []) {
        for (let n = r * r * 0.12; n > 0; n--) { const a = wet() * 6.28, d = Math.sqrt(wet()) * r; glint(x + Math.cos(a) * d, z + Math.sin(a) * d, 1.1 + wet() * 0.4) }
        for (let n = r * 6; n > 0; n--) { const a = wet() * 6.28, d = r - 3 + wet() * 7; edge(x + Math.cos(a) * d, z + Math.sin(a) * d) }
      }
      root.add((w.glints = new Glints(glints, 0.02, wet)).mesh)
    }
    // Things to see.
    const shapes = flat()
    for (const f of stage.flags) {
      yield
      const place = { x: f.at.x, z: f.at.z }, y = f.at.y - 0.05
      LANDMARKS[f.landmark](solid.put(place, f.yaw, y), lit.put(place, f.yaw, y), { rand, pick, moving: (b, p, turn) => {
        const holder = new Group(), mesh = b.mesh(shapes), sin = Math.sin(f.yaw), cos = Math.cos(f.yaw), { x = 0, y: up = 0, z = 0 } = p
        holder.position.set(f.at.x + x * cos + z * sin, y, f.at.z - x * sin + z * cos); holder.rotation.y = f.yaw; holder.add(mesh); mesh.position.y = up; mesh.rotation.order = 'YXZ'; root.add(holder); w.moving.push({ mesh, turn, y: up })
      } })
    }
    for (const p of stage.pumps) { const at = { x: p.x + STAND.pump.x, z: p.z + STAND.pump.z }, y = stage.land(at.x, at.z); pump(solid.put(at, -Math.PI / 4, y), lit.put(at, -Math.PI / 4, y), kit) }
    for (const p of stage.garages) { const at = { x: p.x + STAND.tent.x, z: p.z + STAND.tent.z }, y = stage.land(at.x, at.z); service(0x4b6fa5)(solid.put(at, -Math.PI / 4, y), lit.put(at, -Math.PI / 4, y), kit) }
    for (const r of stage.ramps) ramp(solid.put(r, r.yaw, r.y), 9, 4, r.high, def.look)
    for (const o of stage.bridges) {
      bridge(solid.put(o, o.yaw, o.y), o, def.look)
      if (o.kind === 'covered') for (const e of [-1, 1]) { const sign = words('WALK YOUR HORSES', 4.6, 0.72, '#f3ead6', '#5b2a22'), d = e * (o.long + 0.24); sign.position.set(o.x + Math.sin(o.yaw) * d, o.y + 4.72, o.z + Math.cos(o.yaw) * d); sign.rotation.y = o.yaw + (e < 0 ? Math.PI : 0); root.add(sign) }
    }
    const [tx, tz, turn] = def.truck; redTruck(solid.put({ x: tx, z: tz }, facing(turn), stage.land(tx, tz)))
    w.road(solid)
    const { finish, start } = stage, home = Math.atan2(start.x - finish.x, start.z - finish.z)
    gate(solid.put(finish, home, finish.y), REACH + 0.6, 0xffffff, true)
    const wall = seeThrough(flat())
    for (const m of solid.meshes(wall)) { root.add(m); yield }
    for (const m of small.meshes(shapes, false)) { root.add(m); yield }
    for (const m of lit.meshes(w.glow, false)) root.add(m)
    // Rings to stop in, and flags to find.
    const ring = (p: Spot, colour: number, tall: number) => { const o = beacon(colour, tall); o.position.set(p.x, p.y, p.z); root.add(o); return o }
    for (const p of stage.pumps) ring(p, 0xffbe3d, 0)
    for (const p of stage.garages) ring(p, 0x7fd4ff, 0)
    w.home = ring(finish, 0xffffff, 40); w.home.visible = false
    stage.flags.forEach((f, i) => {
      const o = new Group(), light = beacon(0xff9447, 40), pole = new Batch().cylinder(0x26272d, 0.13, 7.4, {}, 7).cylinder(0x3b4048, 0.7, 0.3, {}, 10).mesh(shapes), sail = new PlaneGeometry(3, 1.7, 8, 1).translate(1.6, 0, 0)
      const cloth = new Mesh(sail, new MeshLambertMaterial({ color: 0xff9447, side: DoubleSide })); cloth.position.y = 5.2; cloth.castShadow = true
      const letter = new Sprite(disc(LETTERS[i], '#ff9447')); letter.scale.setScalar(2.5); letter.position.y = 8.7; letter.renderOrder = 2
      o.add(light, pole, cloth, letter); o.position.set(f.x, f.y, f.z); root.add(o); w.flags.push({ letter, light, cloth, done: false })
    })
    root.traverse(o => { if (!w.moving.some(m => m.mesh === o || m.mesh.parent === o) && !w.flags.some(f => f.cloth === o)) { o.updateMatrix(); o.matrixAutoUpdate = false } })
    return w
  }

  /** The land itself, in squares, with tracks and mud and beaches painted on by the shader from the same numbers that the wheels feel. */
  private *ground(): Generator<void> {
    const { stage, root } = this, { def, made, high } = stage, land = LAND[def.look], bytes = new Uint8Array(M * M * 4), byte = (v: number) => Math.max(0, Math.min(255, Math.round((v / RANGE / 2 + 0.5) * 255)))
    for (let i = 0; i < M * M; i++) { bytes[i * 4] = byte(made.track[i]); bytes[i * 4 + 1] = byte(made.mud[i]); bytes[i * 4 + 2] = byte(made.wet[i]); bytes[i * 4 + 3] = 255 }
    const map = new DataTexture(bytes, M, M, RGBAFormat); map.magFilter = map.minFilter = LinearFilter; map.needsUpdate = true
    yield
    const material = paint(new MeshLambertMaterial({ vertexColors: true }), { uMade: { value: map } }, 'uniform sampler2D uMade;', `
      vec3 made = (texture2D(uMade, (where / ${SIZE}.) * ${(1 - 1 / M).toFixed(6)} + .5).rgb - .5) * ${2 * RANGE}.;
      float fine = lump(where * .9), broad = lump(where * .16), edge = (fine - .5) * .7;
      ${land.ripple ? `diffuseColor.rgb *= 1. - ${land.ripple.toFixed(3)} * smoothstep(.55, .95, sin(where.x * .82 + where.y * 1.7 + broad * 5.)) * smoothstep(.35, .6, lump(where * .05 + 3.));` : 'diffuseColor.rgb *= .95 + .1 * step(.5, broad);'}
      float shore = made.b + 2.6 + edge * 2.; diffuseColor.rgb = mix(diffuseColor.rgb, ${glsl(land.shore)} * (.94 + .1 * fine), smoothstep(-.1, .1, shore));
      float track = made.r + edge, across = abs(4.6 - made.r), rut = smoothstep(.62, .4, abs(across - 1.25 - edge * .3));
      vec3 dirt = ${glsl(land.track)} * (.95 + .09 * step(.52, broad)); dirt = mix(dirt, dirt * .84, rut * .8);
      diffuseColor.rgb = mix(diffuseColor.rgb, dirt * .86, smoothstep(-.42, -.3, track)); diffuseColor.rgb = mix(diffuseColor.rgb, dirt, smoothstep(-.05, .07, track));
      float mud = made.g + edge; vec3 wetMud = ${glsl(land.mud)} * (.86 + .26 * step(.5, lump(where * .5 + 9.)));
      diffuseColor.rgb = mix(diffuseColor.rgb, ${glsl(land.mud)} * 1.28, smoothstep(-.7, -.55, mud)); diffuseColor.rgb = mix(diffuseColor.rgb, wetMud, smoothstep(-.06, .06, mud));
      diffuseColor.rgb = mix(diffuseColor.rgb, wetMud * 1.7 + .05, smoothstep(.06, .03, abs(lump(where * vec2(.35, .5) + 4.) - .5)) * step(1., mud) * .5);
      float off = length(where) - ${EDGE + 3}. + edge * 5.; vec2 line = abs(fract(where / 12.) - .5) * 12.; // whoever drew the map stopped here
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(${glsl(0xf3e6c6)}, ${glsl(0x9fb8b4)}, smoothstep(5.8, 5.88, max(line.x, line.y))), smoothstep(-.1, .1, off));
      diffuseColor.rgb = mix(diffuseColor.rgb, ${glsl(0x5b4634)}, smoothstep(.5, .4, abs(off)));`)
    const STEPS = 20, colours = land.ground.map(c => new Color(c)), steep = new Color(land.steep), tint = new Color(), rand = seeded(def.seed * 31)
    for (let bj = 0; bj < N - 1; bj += STEPS) for (let bi = 0; bi < N - 1; bi += STEPS) {
      const pos = new Float32Array(STEPS * STEPS * 18), col = new Uint8ClampedArray(STEPS * STEPS * 24), way = new Int8Array(STEPS * STEPS * 24)
      let p = 0, c = 0
      for (let j = bj; j < bj + STEPS; j++) for (let i = bi; i < bi + STEPS; i++) {
        const x = i * CELL - SIZE / 2, z = j * CELL - SIZE / 2, a = high[j * N + i], b = high[j * N + i + 1], d = high[(j + 1) * N + i], e = high[(j + 1) * N + i + 1]
        for (const tri of [[x, a, z, x, d, z + CELL, x + CELL, b, z], [x + CELL, b, z, x, d, z + CELL, x + CELL, e, z + CELL]]) {
          const ux = tri[3] - tri[0], uy = tri[4] - tri[1], uz = tri[5] - tri[2], vx = tri[6] - tri[0], vy = tri[7] - tri[1], vz = tri[8] - tri[2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = 127 / Math.hypot(nx, ny, nz)
          const kind = Math.floor((Math.sin(x * 0.031 + def.seed) + Math.sin(z * 0.043 + x * 0.017) + 2) / 4 * colours.length + (rand() - 0.5) * 0.5), slope = 1 - ny * l / 127
          tint.copy(colours[Math.max(0, Math.min(colours.length - 1, kind))]).lerp(steep, Math.min(1, Math.max(0, (slope - 0.035) * 9))).multiplyScalar(0.965 + rand() * 0.07)
          pos.set(tri, p); p += 9
          for (let k = 0; k < 3; k++, c += 4) { col.set([tint.r * 255, tint.g * 255, tint.b * 255, 255], c); way.set([nx * l, ny * l, nz * l, 0], c) }
        }
      }
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('color', new BufferAttribute(new Uint8Array(col.buffer), 4, true)); g.setAttribute('normal', new BufferAttribute(way, 4, true))
      const m = new Mesh(g, material); m.receiveShadow = true; root.add(m)
      if (bi % 40 === 0) yield
    }
    if (def.rivers || def.pools) { const m = new Mesh(new PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2), liquid(def.liquid, map, this.time)); m.position.y = def.liquid === 'ice' ? 0.015 : -0.02; m.receiveShadow = def.liquid !== 'lava'; root.add(m) }
  }
  /** What there is of the road. */
  private road(solid: Grid) {
    const { start } = this.stage, { long, half } = TARMAC, b = new Batch(), rand = seeded(5), end = Array.from({ length: 11 }, (_, i): [number, number] => [half - i * half / 5, long - 1.5 + (i % 2 ? 2.4 : -1.4) + rand() * 1.6])
    b.poly(0x55565f, [[-half, -12], [half, -12], ...end]).poly(0x44454d, [[-half - 0.1, -12], [-half + 0.5, -12], [-half + 0.5, long - 3], [-half - 0.1, long - 3]], { y: 0.012 }).poly(0x44454d, [[half - 0.5, -12], [half + 0.1, -12], [half + 0.1, long - 3], [half - 0.5, long - 3]], { y: 0.012 })
    for (let z = -10; z < long - 6; z += 5) b.quad(0xf3ead6, 0.3, 2.6, 0, z + 1.3, 0.014); for (let i = 0; i < 6; i++) b.quad(0xf3ead6, 2.4, 0.22, (i % 3 - 1) * 5.4 + (i > 2 ? 2.7 : 0) - 1.35, (i > 2 ? -6.5 : 0) + 2.8, 0.016)
    for (let i = 0; i < 9; i++) b.poly(shade(0x55565f, 0.9 + rand() * 0.2), [[-0.6, -0.5], [0.5, -0.7], [0.8, 0.4], [-0.3, 0.7]], { x: (rand() - 0.5) * half * 1.8, z: long + 1 + rand() * 4, ry: rand() * 6 })
    const m = b.mesh(flat(), false), sin = Math.sin(start.yaw), cos = Math.cos(start.yaw)
    m.position.set(start.x, start.y + 0.05, start.z); m.rotation.y = start.yaw; this.root.add(m)
    const at = (u: number, v: number) => ({ x: start.x + u * cos + v * sin, z: start.z - u * sin + v * cos }), sign = at(-half - 2.4, long - 7), y = this.stage.land(sign.x, sign.z), post = solid.put(sign, start.yaw, y)
    post.box(0x8f949c, 0.2, 3.6, 0.2, { x: -1.7, z: 0.2 }).box(0x8f949c, 0.2, 3.6, 0.2, { x: 1.7, z: 0.2 }).box(0x26272d, 5.4, 1.9, 0.16, { y: 2.6, z: 0.02 })
    const board = words('ROAD ENDS', 5.1, 1.6, '#ffbe3d', '#26272d'); board.position.set(sign.x - sin * 0.09, y + 3.55, sign.z - cos * 0.09); board.rotation.y = start.yaw + Math.PI; this.root.add(board)
    for (const u of [-half - 1.4, half + 1.4]) for (const v of [-8, 0, 8]) { const p = at(u, v); for (let i = 0; i < 3; i++) solid.put(p, 0, this.stage.land(p.x, p.z)).cylinder(i % 2 ? 0xf3ead6 : 0x2b2c33, 0.62, 0.44, { y: i * 0.45 }, 12) }
  }

  mood(glow: number) { this.glow.emissiveIntensity = glow * 0.9; this.glow.emissive.set(0xffffff); this.glow.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb;') } }
  /** `got` is which flags the player has, `focus` is where their car is, and `home` is whether to show the way to the finish. */
  update(time: number, got: readonly boolean[], focus: Vector3, home: boolean) {
    this.time.value = time; car.value.copy(focus); this.glints?.update(time)
    for (const { mesh, turn, y } of this.moving) { const p = turn(time); mesh.rotation.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0); mesh.position.y = p.y ?? y }
    this.flags.forEach((f, i) => {
      if (f.done !== got[i]) { f.done = got[i]; f.light.visible = f.letter.visible = !f.done; (f.cloth.material as MeshLambertMaterial).color.set(f.done ? 0x37b78c : 0xff9447) }
      f.cloth.rotation.y = -0.6 + Math.sin(time * 0.7 + i) * 0.25; f.cloth.rotation.z = f.done ? -0.7 : 0
      const p = f.cloth.geometry.attributes.position; for (let k = 0; k < p.count; k++) p.setZ(k, Math.sin(time * 6 + i - p.getX(k) * 2.2) * 0.09 * p.getX(k)); p.needsUpdate = true
    })
    this.home.visible = home
  }
  dispose() {
    this.root.traverse(o => {
      const m = o as Mesh
      if (!m.isMesh && !(o as Sprite).isSprite) return
      if (m.isMesh) m.geometry.dispose()
      for (const x of [m.material].flat() as Material[]) { (x as MeshBasicMaterial).map?.dispose(); x.dispose() }
    })
  }
}
