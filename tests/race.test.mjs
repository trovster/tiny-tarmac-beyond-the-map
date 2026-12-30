// The rules, without a screen: the land, the flags, the tank, the damage, and what it takes to win.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { modules } from './harness.mjs'

const { server, result: [{ STAGES, SURFACES }, { Stage, EDGE, REACH }, { Race, MANNERS, starsFor }, { CARS, CAR, Car }, { orders }, storage] } = await modules(['game/Stages', 'game/Stage', 'game/Race', 'game/Car', 'game/Driver', 'game/Storage'])
after(() => server.close())
const stages = STAGES.map(def => new Stage(def)), IDLE = { steer: 0, throttle: 0, brake: 0, boost: 0, handbrake: 0 }, GO = { ...IDLE, throttle: 1 }
const race = (stage = stages[0], more = {}) => { const r = new Race(stage, { manners: 0, car: CARS[0], ...more }); r.countdown = 0; return r }
/** Puts the player's car somewhere and lets time pass. */
const wait = (r, s, drive = IDLE) => { for (let t = 0; t < s; t += 1 / 120) r.step(1 / 120, drive) }

test('six stages, each with somewhere different to go', () => {
  assert.equal(STAGES.length, 6); assert.equal(new Set(STAGES.map(s => s.id)).size, 6); assert.equal(new Set(STAGES.map(s => s.look)).size, 6)
  assert.equal(CARS.length, 4)
})
test('everything is on dry land, inside the map, and can be reached from everything else', () => {
  for (const s of stages) {
    const places = [s.start, s.finish, ...s.flags, ...s.pumps, ...s.garages]
    for (const p of places) {
      assert.ok(Math.hypot(p.x, p.z) < EDGE - 10, `${s.def.name}: ${p.name ?? 'a place'} is off the map`)
      assert.ok(s.def.liquid === 'ice' || s.land(p.x, p.z) >= -0.05, `${s.def.name}: ${p.name ?? 'a place'} is under water`)
      for (const o of s.solids) assert.ok(Math.hypot(o.x - p.x, o.z - p.z) > o.r + 2, `${s.def.name}: ${p.name ?? 'a place'} has a ${o.kind} in it`)
    }
    for (const to of [...s.flags, s.finish]) for (const from of places) assert.ok(Number.isFinite(s.far(from, to)), `${s.def.name}: no way to ${to.name ?? 'the finish'}`)
    assert.ok(s.ramps.length && s.pumps.length && s.garages.length, s.def.name)
  }
})
test('flags count in any order, and the finish only counts after all of them', () => {
  for (const order of [[0, 1, 2, 3, 4], [4, 2, 0, 3, 1]]) {
    const r = race(), { car } = r.player, visit = p => { car.reset(p.x, p.z, 0); wait(r, 0.05) }
    visit(r.stage.finish); assert.equal(r.player.finish, 0)
    order.forEach((i, n) => { visit(r.stage.flags[i]); assert.equal(r.player.flags, n + 1); assert.ok(r.player.got[i]) })
    visit(r.stage.flags[order[0]]); assert.equal(r.player.flags, 5)
    visit(r.stage.finish); assert.ok(r.player.finish > 0)
  }
})
test('the tank empties, faster on the boost, and an empty one means limping', () => {
  const used = boost => { const c = new Car(stages[0], CARS[0]); c.wears = true; c.reset(stages[0].start.x, stages[0].start.z, stages[0].start.yaw); c.v = 20; for (let i = 0; i < 120; i++) c.step(1 / 120, { ...GO, boost }); return 1 - c.fuel }
  assert.ok(used(0) > 0.015 && used(0) < 0.03); assert.ok(used(1) > used(0) * 3)
  const c = new Car(stages[0], CARS[0]), full = c.top; c.fuel = 0; assert.ok(c.top < full * 0.5 && c.top > 8)
})
test('pumps fill the tank and tents mend the car, but only for somebody who stops', () => {
  const r = race(), { car } = r.player, [p] = r.stage.pumps, [g] = r.stage.garages
  car.reset(p.x, p.z, 0); car.fuel = 0.2; wait(r, 1); assert.ok(car.fuel > 0.5, 'filled')
  car.reset(p.x + REACH + 6, p.z + REACH, 0); car.fuel = 0.2; wait(r, 1); assert.ok(car.fuel <= 0.2, 'too far away')
  car.reset(g.x, g.z, 0); car.damage = 0.8; wait(r, 1); assert.ok(car.damage < 0.6, 'mended')
})
test('hard knocks do damage, tougher cars take less, and a wreck costs time but not the race', () => {
  const crash = (def, speed) => { const c = new Car(stages[0], def); c.wears = true; c.reset(stages[0].start.x, stages[0].start.z, 0); c.knock(0, 0, speed, 0); return c.damage }
  assert.equal(crash(CARS[0], 4), 0)
  const [clementine, dustin, gladys, tiny] = CARS.map(def => crash(def, 25)); assert.ok(dustin > clementine && clementine > gladys && gladys > tiny && tiny > 0)
  const r = race(), { car } = r.player
  r.racers.slice(1).forEach(o => o.car.reset(0, 0, 0))
  const real = car.stage.solids[0]; car.reset(real.x - real.r - 3, real.z, Math.PI / 2); car.v = 30; car.damage = 0.99; wait(r, 0.4, GO)
  assert.equal(r.wrecks, 1); assert.ok(car.fixing > 0); wait(r, CAR.hurt.fix + 0.2); assert.equal(car.fixing, 0); assert.ok(car.damage < 1 && !r.player.finish)
})
test('ramps throw a car into the air', () => {
  for (const s of stages) for (const ramp of s.ramps) {
    const c = new Car(s, CARS[0]); let air = 0
    c.reset(ramp.x - Math.sin(ramp.yaw) * 6, ramp.z - Math.cos(ramp.yaw) * 6, ramp.yaw); c.v = 28
    for (let i = 0; i < 240; i++) { c.step(1 / 120, GO); air = Math.max(air, c.air) }
    assert.ok(air > 0.35, `${s.def.name}: ${air.toFixed(2)} s`)
  }
})
test('every river has a bridge wherever a track meets it, clear of everything else, with rails', () => {
  for (const s of stages) {
    assert.equal(s.bridges.length, s.def.bridges?.length ?? 0, s.def.name)
    for (const b of s.bridges) {
      const sin = Math.sin(b.yaw), cos = Math.cos(b.yaw), name = `${s.def.name}, ${b.kind}`
      assert.ok(b.long > 8 && b.long < 34, `${name}: ${b.long.toFixed(0)} m`); assert.ok(s.land(b.x, b.z) < 0, `${name}: nothing under it`)
      for (const end of [-1, 1]) assert.ok(Math.abs(s.land(b.x + sin * b.long * end, b.z + cos * b.long * end) - b.y) < 0.3, `${name}: a step at the end`)
      for (const r of s.ramps) assert.ok(!s.over(r.x + Math.sin(r.yaw) * 5, r.z + Math.cos(r.yaw) * 5, 8), `${name}: a ramp in the way`)
      for (const o of s.solids) assert.ok(!s.over(o.x, o.z, o.r), `${name}: a ${o.kind} on it`)
      // Straight across, then across badly.
      for (const wild of [0, 0.5]) {
        const c = new Car(s, CARS[0]); let least = Infinity
        c.reset(b.x - sin * b.long * (wild ? 0.6 : 1.3), b.z - cos * b.long * (wild ? 0.6 : 1.3), b.yaw + wild); c.v = 18
        for (let i = 0; i < 200; i++) { c.step(1 / 120, IDLE); if (s.over(c.x, c.z)) least = Math.min(least, c.y - b.y) }
        assert.ok(least > -1.7, `${name}: fell through, ${least.toFixed(1)}`)
      }
      const under = new Car(s, CARS[0]); under.reset(b.x, b.z, b.yaw + Math.PI / 2); under.y = s.land(b.x, b.z); under.step(1 / 120, IDLE); assert.ok(under.y < b.y - 1.4, `${name}: no way under`)
    }
  }
  assert.equal(new Set(stages.flatMap(s => s.bridges.map(b => b.kind))).size, 4)
})
test('mud and water slow a car down, and ice lets it slide', () => {
  for (const bad of ['mud', 'water']) assert.ok(SURFACES[bad].top < SURFACES.track.top && SURFACES[bad].drag > SURFACES.track.drag)
  assert.ok(SURFACES.ice.grip < SURFACES.snow.grip && SURFACES.snow.grip < SURFACES.track.grip)
})
test('every rival gets round every stage, at every level of manners', () => {
  for (const s of stages) for (const manners of MANNERS.keys()) {
    const r = new Race(s, { manners, car: CARS[0], auto: true })
    while (!r.racers.every(o => o.finish) && r.time < 200) r.step(1 / 60)
    for (const o of r.racers) assert.ok(o.finish && o.flags === s.flags.length, `${s.def.name}, ${MANNERS[manners].name}: ${o.name} has ${o.flags} flags`)
    assert.equal(new Set(r.order).size, 6)
  }
})
test('ruder rivals are quicker, and there is more than one good way round', () => {
  for (let i = 1; i < MANNERS.length; i++) assert.ok(MANNERS[i].power > MANNERS[i - 1].power)
  for (const s of stages) { const all = orders(s); assert.ok(all[2][0] < all[0][0] * 1.25, s.def.name); assert.ok(all.at(-1)[0] > all[0][0] * 1.5, s.def.name) }
})
test('stars are for winning, and a podium opens the next stage', () => {
  assert.deepEqual(starsFor(1, 2), [true, true, true]); assert.deepEqual(starsFor(2, 2), [false, false, false]); assert.deepEqual(starsFor(1, 0), [true, false, false])
  const kept = new Map(); globalThis.localStorage = { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: k => kept.delete(k) }
  const ids = STAGES.map(s => s.id)
  assert.ok(storage.unlocked(ids, 0) && !storage.unlocked(ids, 1))
  storage.saveRace(ids[0], [false, false, false], 4, 80); assert.ok(!storage.unlocked(ids, 1))
  assert.equal(storage.saveRace(ids[0], [true, false, false], 3, 70).record, true); assert.ok(storage.unlocked(ids, 1))
  const { best, record } = storage.saveRace(ids[0], [false, false, false], 5, 75); assert.equal(record, false); assert.equal(best.time, 70); assert.equal(best.place, 3); assert.deepEqual(best.stars, [true, false, false])
})
