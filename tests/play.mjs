// Lets the computer drive whole stages and prints how it got on: node tests/play.mjs [stage]
import { modules } from './harness.mjs'
const { server, result: [{ STAGES }, { Stage }, { Race, MANNERS, ordinal }, { CARS }, { orders }] } = await modules(['game/Stages', 'game/Stage', 'game/Race', 'game/Car', 'game/Driver'])
const only = Number(process.argv[2])
for (const [n, def] of STAGES.entries()) {
  if (only && n !== only - 1) continue
  const t0 = performance.now(), stage = new Stage(def), t1 = performance.now(), all = orders(stage), t2 = performance.now()
  console.log(`\n${def.name}: ${stage.solids.length} solids, best way ${all[0][0].toFixed(0)} m ${all[0].slice(1).map(i => stage.flags[i].name).join(' > ')}, a bad one ${all.at(-1)[0].toFixed(0)} m, 20th ${all[20][0].toFixed(0)} m | land ${(t1 - t0).toFixed(0)} ms, ways ${(t2 - t1).toFixed(0)} ms`)
  for (const [m, { name }] of MANNERS.entries()) for (const car of m === 1 ? CARS : [CARS[0]]) {
    const race = new Race(stage, { manners: m, car, auto: true }), { car: c } = race.player
    let hits = 0, lost = 0, top = 0, dry = 0, air = 0, least = 1, worst = 0
    const recover = race.recover.bind(race); race.recover = r => { lost++; recover(r) }
    while (!race.racers.every(r => r.finish) && race.time < 260) {
      race.step(1 / 120)
      for (const { car: c } of race.racers) { if (c.hit > 8) hits++; c.hit = 0 }
      top = Math.max(top, c.v); if (!c.fuel) dry++; if (c.air > .1) air++; if (!race.player.finish) { least = Math.min(least, c.fuel); worst = Math.max(worst, c.damage) }
    }
    console.log(`  ${name.padEnd(6)} ${car.name.padEnd(10)} ${ordinal(race.place)} ${race.player.finish.toFixed(1)}s top ${top.toFixed(0)} air ${(air / 120).toFixed(1)}s, least fuel ${(least * 100).toFixed(0)}% dry ${(dry / 120).toFixed(0)}s, worst damage ${(worst * 100).toFixed(0)}% wrecks ${race.wrecks} | rivals ${race.racers.slice(1).map(r => `${r.name[0]} ${r.finish ? r.finish.toFixed(0) : r.flags + '/' + stage.flags.length}`).join(', ')} | hard hits ${hits}, lost ${lost}`)
  }
}
await server.close()
