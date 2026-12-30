export type Light = 'noon' | 'morning' | 'dusk' | 'rain' | 'sunset' | 'night'
export type Look = 'desert' | 'forest' | 'winter' | 'bog' | 'canyon' | 'volcano'
export type Liquid = 'water' | 'ice' | 'lava'
export type Surface = 'tarmac' | 'track' | 'wood' | 'sand' | 'grass' | 'snow' | 'rock' | 'ash' | 'mud' | Liquid
/** Something worth driving to. Each has a flag beside it. */
export type Landmark =
  | 'shipwreck' | 'oasis' | 'bus' | 'windpump' | 'bones' | 'logs' | 'lookout' | 'toadstools' | 'camp' | 'cabin' | 'stones'
  | 'igloo' | 'snowmen' | 'hut' | 'plane' | 'xmas' | 'barn' | 'flock' | 'scarecrow' | 'phonebox' | 'tractor'
  | 'arch' | 'billboard' | 'watertower' | 'saucer' | 'wagons' | 'cars' | 'dish' | 'pumpjack' | 'spring' | 'kiosk' | 'drill'
export type XZ = [x: number, z: number]

/**
 * What each surface does to a car. `grip` is a share of dry tarmac's, `loose` is how far the tail hangs out (0 to 1), `drag` is
 * the share of its speed that a car loses each second, and `top` is the most of its top speed that it can reach.
 */
export const SURFACES: Record<Surface, { name: string; grip: number; loose: number; drag: number; top: number }> = {
  tarmac: { name: 'Tarmac', grip: 1, loose: 0.12, drag: 0, top: 1 },
  track: { name: 'Track', grip: 0.88, loose: 0.55, drag: 0, top: 1 },
  wood: { name: 'Planks', grip: 0.9, loose: 0.3, drag: 0, top: 1 },
  rock: { name: 'Rock', grip: 0.9, loose: 0.4, drag: 0, top: 0.94 },
  sand: { name: 'Sand', grip: 0.8, loose: 0.7, drag: 0.03, top: 0.9 },
  grass: { name: 'Grass', grip: 0.8, loose: 0.65, drag: 0.02, top: 0.9 },
  snow: { name: 'Snow', grip: 0.72, loose: 0.75, drag: 0.02, top: 0.9 },
  ash: { name: 'Ash', grip: 0.8, loose: 0.7, drag: 0.03, top: 0.9 },
  mud: { name: 'Mud', grip: 0.62, loose: 0.8, drag: 0.6, top: 0.55 },
  ice: { name: 'Ice', grip: 0.42, loose: 0.95, drag: 0, top: 1 },
  water: { name: 'Water', grip: 0.7, loose: 0.4, drag: 0.7, top: 0.5 },
  lava: { name: 'Lava', grip: 0.7, loose: 0.4, drag: 0.9, top: 0.5 },
}

/**
 * A stage is a round piece of country, 570 m across: x is east and z is south, in metres. Nothing in it is a route. Anything
 * lower than 0 is under whatever `liquid` is.
 */
/** Flat on big wooden legs, red with a roof, a steel arch, or some rope and most of the planks. */
export type BridgeKind = 'timber' | 'covered' | 'arch' | 'rope'

export interface StageDef {
  id: string; name: string; look: Look; light: Light; seed: number
  /** What most of it is made of, and what lies in its hollows. */
  base: Surface; liquid: Liquid
  /** Rolling hills: how high (m) and how wide (m), added together. */
  relief: [high: number, wide: number][]
  /** Long ridges, sharp along the top: how high (m), how far apart (m), and the way they run (degrees). */
  dunes?: [high: number, apart: number, turn: number]
  /** Where everybody lines up, and the way they face (degrees clockwise from north). */
  start: [x: number, z: number, facing: number]
  finish: XZ
  /** In any order. */
  flags: [x: number, z: number, name: string, landmark: Landmark][]
  pumps: XZ[]
  garages: XZ[]
  /** Dirt tracks: firm, quick, and never quite going where you are. */
  tracks: XZ[][]
  rivers?: { line: XZ[]; wide: number }[]
  /** What carries each track over each river, in the order that the tracks come to them. */
  bridges?: BridgeKind[]
  pools?: [x: number, z: number, r: number][]
  mud?: [x: number, z: number, r: number][]
  /** Hills that weren't left to chance. */
  hills?: [x: number, z: number, r: number, high: number][]
  /** Walls of rock: too big for anything but going round. */
  crags?: [x: number, z: number, r: number][]
  /** Timber ramps: the foot of each, the way it points (degrees clockwise from north), and how high (m). */
  ramps: [x: number, z: number, facing: number, high?: number][]
  /** 0 to 1. */
  trees: number; rocks: number
  /** The big red truck from the delivery games. There is one on every stage, going nowhere. */
  truck: [x: number, z: number, facing: number]
}

export const STAGES: StageDef[] = [
  {
    id: 'dune-roamin', name: 'Dune Roamin’', look: 'desert', light: 'noon', seed: 11, base: 'sand', liquid: 'water',
    relief: [[6, 150], [2.4, 60]], dunes: [7, 74, 24],
    start: [-30, 236, 0], finish: [30, -238],
    flags: [[-196, 96, 'Shipwreck', 'shipwreck'], [34, 62, 'Oasis', 'oasis'], [214, 96, 'Night bus', 'bus'], [172, -122, 'Wind pump', 'windpump'], [-124, -134, 'Old bones', 'bones']],
    pumps: [[-70, -14], [118, 6]], garages: [[20, -96]],
    tracks: [[[-30, 236], [-28, 170], [6, 110], [10, 62], [-14, 10], [-70, -14], [-104, -80], [-118, -130]], [[10, 62], [70, 28], [118, 6], [170, 40], [208, 92]], [[118, 6], [150, -60], [168, -118], [110, -190], [30, -238]]],
    pools: [[56, 74, 13]],
    ramps: [[-118, 172, -40, 2.6], [96, 118, 95, 2.6], [70, -58, 160, 2.8], [-60, -84, 235, 2.6], [70, -176, 200, 2.4]],
    trees: 0.14, rocks: 0.22, truck: [122, 196, 60],
  },
  {
    id: 'cant-see-the-wood', name: 'Can’t See the Wood', look: 'forest', light: 'morning', seed: 23, base: 'grass', liquid: 'water',
    relief: [[8, 170], [2.6, 54]],
    start: [-238, 40, 90], finish: [-226, -76],
    flags: [[-92, 172, 'Sawmill', 'logs'], [-46, 22, 'Lookout', 'lookout'], [92, 196, 'Toadstools', 'toadstools'], [212, 52, 'Wet tents', 'camp'], [122, -142, 'Log cabin', 'cabin'], [-84, -172, 'Old stones', 'stones']],
    pumps: [[52, 74], [-52, -184]], garages: [[70, -46]],
    tracks: [[[-238, 40], [-170, 44], [-120, 90], [-100, 150], [-50, 196], [30, 178], [86, 190]], [[-120, 90], [-50, 40], [52, 74], [130, 84], [206, 56]], [[-226, -76], [-160, -110], [-92, -160], [-6, -206], [70, -190], [118, -148], [70, -46], [52, 74]]],
    rivers: [{ line: [[-40, -300], [10, -150], [-10, -60], [16, 10], [0, 90], [40, 140], [30, 300]], wide: 11 }], bridges: ['timber', 'covered', 'rope'],
    mud: [[-150, 96, 20], [-60, 104, 17], [110, 130, 20], [150, -40, 24], [-110, -80, 22], [40, -120, 15], [170, 130, 14]],
    ramps: [[-30, -18, 90, 2.6], [36, 116, 275, 2.6], [30, -96, 255, 2.8], [-172, -20, 20, 2.4], [168, 6, 200, 2.6]],
    trees: 0.85, rocks: 0.2, truck: [-198, 146, 140],
  },
  {
    id: 'snow-idea', name: 'Snow Idea', look: 'winter', light: 'dusk', seed: 37, base: 'snow', liquid: 'ice',
    relief: [[11, 180], [2.4, 58]],
    start: [0, 238, 0], finish: [58, 226],
    flags: [[-196, 124, 'Igloo', 'igloo'], [196, 134, 'Snowmen', 'snowmen'], [6, 4, 'Fishing hut', 'hut'], [204, -84, 'Ski lodge', 'cabin'], [28, -212, 'Lost plane', 'plane'], [-178, -96, 'Christmas', 'xmas']],
    pumps: [[-112, 26], [116, -164]], garages: [[122, 40]],
    tracks: [[[0, 238], [-4, 170], [-80, 130], [-190, 116], [-206, 30], [-112, 26]], [[-4, 170], [90, 150], [188, 126], [122, 40], [176, -30], [196, -80], [116, -164], [34, -206], [-80, -180], [-172, -104], [-206, 30]]],
    pools: [[0, 0, 78], [-90, -120, 24], [150, 190, 20]], rivers: [{ line: [[60, -30], [140, -70], [190, -170], [290, -230]], wide: 8 }], bridges: ['covered'],
    hills: [[-60, 200, 60, 14], [96, -108, 56, 15]],
    ramps: [[-86, 88, 145, 2.8], [92, 82, 215, 2.8], [-96, -58, 60, 2.6], [40, -120, 10, 2.6], [150, 84, 70, 2.4]],
    trees: 0.42, rocks: 0.16, truck: [-112, -196, 200],
  },
  {
    id: 'bog-standard', name: 'Bog Standard', look: 'bog', light: 'rain', seed: 41, base: 'grass', liquid: 'water',
    relief: [[5, 160], [1.8, 46]],
    start: [-196, 158, 60], finish: [206, -146],
    flags: [[-190, -36, 'Barn', 'barn'], [-60, 74, 'Tractor', 'tractor'], [66, 182, 'Phone box', 'phonebox'], [214, 92, 'Scarecrow', 'scarecrow'], [74, -12, 'Old stones', 'stones'], [-56, -176, 'Lost sheep', 'flock']],
    pumps: [[-96, -78], [134, 116]], garages: [[42, -118]],
    tracks: [[[-196, 158], [-140, 110], [-66, 84], [10, 130], [60, 176], [134, 116], [206, 98], [220, 0], [200, -138]], [[-140, 110], [-176, 30], [-182, -36], [-96, -78], [-60, -168], [42, -118], [120, -150], [200, -138]]],
    pools: [[-120, 30, 26], [4, 30, 24], [140, 40, 30], [-10, -70, 24], [130, -70, 26], [-150, -130, 24], [-20, 200, 22], [120, 220, 20], [-230, 60, 16]],
    mud: [[-30, 110, 24], [-80, 10, 22], [40, 70, 26], [100, 150, 18], [180, 50, 24], [50, -60, 26], [-50, -110, 24], [170, -110, 20], [-140, -70, 18], [90, -190, 24], [-196, 98, 16], [170, 160, 18]],
    ramps: [[-90, 48, 250, 2.6], [40, 24, 280, 2.8], [96, 66, 120, 2.8], [18, -44, 225, 2.6], [98, -92, 60, 2.6]],
    trees: 0.2, rocks: 0.16, truck: [6, 242, 100],
  },
  {
    id: 'canyon-believe-it', name: 'Canyon Believe It', look: 'canyon', light: 'sunset', seed: 53, base: 'sand', liquid: 'water',
    relief: [[9, 160], [2.6, 50]], dunes: [2.6, 60, 70],
    start: [234, 60, 270], finish: [-236, -40],
    flags: [[128, 178, 'Water tower', 'watertower'], [-22, 134, 'Billboard', 'billboard'], [-184, 146, 'Goods train', 'wagons'], [-112, -8, 'Stone arch', 'arch'], [156, -110, 'Scrapyard', 'cars'], [16, -84, 'Visitors', 'saucer'], [-96, -196, 'Oil well', 'pumpjack']],
    pumps: [[60, 82], [-168, -112]], garages: [[70, -176]],
    tracks: [[[234, 60], [170, 70], [122, 120], [118, 170], [30, 176], [-24, 144], [-100, 160], [-178, 138], [-190, 60], [-120, -2], [-168, -112], [-236, -40]], [[170, 70], [180, -20], [152, -102], [70, -176], [0, -200], [-90, -188], [-168, -112]]],
    rivers: [{ line: [[310, -20], [220, -4], [110, 20], [40, 26], [-30, 50], [-80, 80], [-130, 70], [-200, 90], [-320, 100]], wide: 13 }], bridges: ['rope', 'arch'],
    crags: [[84, 128, 17], [196, 128, 16], [36, -20, 15], [-46, -34, 18], [108, -60, 18], [-60, -120, 17], [208, -60, 14], [-150, 56, 0], [-30, 214, 16], [-120, 226, 15], [100, -230, 15], [-204, -160, 14], [-232, 30, 13], [10, -146, 13]],
    ramps: [[62, 52, 350, 3], [2, 66, 335, 3], [-84, 46, 180, 3], [128, 44, 10, 2.8], [176, -146, 220, 2.6], [-124, -76, 200, 2.6]],
    trees: 0.12, rocks: 0.34, truck: [214, 160, 20],
  },
  {
    id: 'ash-and-carry', name: 'Ash and Carry', look: 'volcano', light: 'night', seed: 67, base: 'ash', liquid: 'lava',
    relief: [[7, 150], [2.6, 48]],
    start: [-60, 240, 0], finish: [-6, 226],
    flags: [[-196, 128, 'Big dish', 'dish'], [90, 150, 'Hot tub', 'spring'], [226, 40, 'Drill', 'drill'], [170, -146, 'Gift shop', 'kiosk'], [-16, -222, 'Radio plane', 'plane'], [-160, -150, 'Lava tents', 'camp'], [-214, -20, 'Black stones', 'stones']],
    pumps: [[-132, 40], [150, -40], [60, -186]], garages: [[130, 86], [-92, -120]],
    tracks: [[[-60, 240], [-70, 180], [-130, 140], [-188, 118], [-206, 40], [-206, -20], [-170, -90], [-152, -142], [-92, -190], [-20, -214], [60, -186], [120, -170], [164, -138], [150, -40], [214, 34], [130, 86], [84, 142], [10, 190], [-6, 226]], [[-206, 40], [-132, 40], [-70, 180]]],
    hills: [[0, 0, 118, 44]],
    rivers: [{ line: [[40, 66], [70, 100], [40, 150], [60, 220], [40, 300]], wide: 9 }, { line: [[-70, 30], [-110, 90], [-170, 70], [-260, 90], [-310, 90]], wide: 9 }, { line: [[-30, -80], [-20, -130], [-60, -160], [-60, -230], [-90, -310]], wide: 9 }, { line: [[80, -30], [120, -80], [190, -80], [240, -60], [310, -90]], wide: 9 }], bridges: ['arch', 'rope', 'timber', 'arch', 'rope'],
    pools: [[180, 100, 15], [-116, -64, 14], [96, -120, 14]],
    ramps: [[14, 130, 85, 3], [-150, 104, 355, 3], [-10, -154, 265, 3], [186, -50, 5, 3], [-232, 110, 175, 3], [82, 214, 262, 3]],
    trees: 0.1, rocks: 0.42, truck: [226, -110, 330],
  },
]
