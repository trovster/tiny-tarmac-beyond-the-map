![Tiny Tarmac: Beyond the Map. Six little off-road vehicles racing away from a shipwreck in the desert, an orange pickup in mid-air at the front, and blank paper where the map runs out.](public/assets/img/og-image.jpg)

# Tiny Tarmac: Beyond the Map

> **The road ends. Keep going.**

[![Play Tiny Tarmac: Beyond the Map](play-the-game.svg)](https://tiny-tarmac-beyond-the-map.games.trovster.com)
<br>
[Find out more](https://games.trovster.com/tiny-tarmac/beyond-the-map/)

An open-world rally. There is no route: find every flag, in any order, and then the finish. A compass says which way each one is, and getting there is up to you.

One of the Tiny Tarmac games: set in the same small world as [Tiny Tarmac](https://games.trovster.com/tiny-tarmac/), with no parcels.

## How to play

Drive into the ring round each flag to collect it. When you have them all, the finish appears. Finish in the top three to open the next stage.

- **Compass:** up is the way you're facing. It shows every flag that's left, the nearest pump and the nearest repair tent, and names whichever is most nearly ahead. Pausing shows the whole map.
- **Fuel:** the left side of the compass. Boost is quick, and drinks more than three times as much. Stop in a yellow ring to fill up. Run dry and you can only limp.
- **Damage:** the right side. Hard knocks, heavy landings and lava all count, and a battered car is slower. Stop in a blue ring for repairs. A wreck is patched up where it stands, which takes four seconds.
- **Ground:** ramps to jump, and mud, water, ice and lava to avoid, or not.
- **Bridges:** timber, covered, iron and rope, wherever a track meets a river. The rope ones are probably fine.

| Stage | | Flags |
| --- | --- | --- |
| 1. Dune Roamin' | Desert, at noon | 5 |
| 2. Can't See the Wood | Forest, in the morning | 6 |
| 3. Snow Idea | Snow and a frozen lake, at dusk | 6 |
| 4. Bog Standard | Farmland and deep mud, in the rain | 6 |
| 5. Canyon Believe It | Red rock, at sunset | 7 |
| 6. Ash and Carry | Round a volcano, at night | 7 |

Each stage has three stars, for winning against Polite, Pushy and Rude rivals. A harder win earns the easier stars as well. Rivals don't run out of fuel or break down.

| Vehicle | |
| --- | --- |
| **Clementine** | A desert pickup, good at everything |
| **Dustin** | A buggy: the quickest, and the easiest to break |
| **Gladys** | An old 4×4: the slowest, with the biggest tank |
| **Tiny** | An enormous truck: the toughest, and thirsty |

| | Keyboard | Touch |
| --- | --- | --- |
| Steer | ← → or A D | Left thumb |
| Drive | ↑ or W | Drive |
| Brake and reverse | ↓ or S | Brake |
| Handbrake | Space | Skid |
| Boost | B | Boost |
| Rescue | R | ↻ |
| Pause and map / mute | P or Escape / M | Buttons |

It runs offline once it has loaded, and can be added to a phone's home screen.

## Development

```bash
npm install
npm run dev          # http://localhost:5173/
npm test             # the stages, the driving, the rivals, the rules, and the brand files
npm run build
npm run artwork      # icons, logo, artwork, social card and launch images: see docs/artwork.md
node tests/play.mjs  # the computer drives every stage, and prints how it got on
```

`?stage=5` starts a race straight away, with `&manners=3` to choose the rivals, and `?unlock` opens every stage.

`src/game/Stages.ts` describes the stages, and `Stage.ts` turns each into land. `Car.ts` is the driving, `Driver.ts` the rivals and `Race.ts` the rules, at a fixed 120 steps a second. None of those draw anything. `src/world/World.ts` draws a stage, with the things standing on it from `Props.ts`. `src/cars.ts` makes the vehicles. Three.js, TypeScript and Vite; every model and sound is made in code.
