// Regenerates the artwork from src/ui/logo.ts and the running game: node scripts/artwork.mjs (npm run artwork).
// Needs Chrome or Playwright's headless Chromium. It starts its own dev server. See docs/artwork.md.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'vite'
import { ICON, LOGO } from '../src/ui/logo.ts'

const ROOT = resolve(import.meta.dirname, '..')
const OUT = join(ROOT, 'public/assets')
const BG = '#12382c'
const cache = join(homedir(), 'Library/Caches/ms-playwright')
const BIN = [process.env.CHROME_BIN, ...(existsSync(cache) ? readdirSync(cache).filter(d => d.startsWith('chromium_headless_shell-')).map(d => join(cache, d, 'chrome-headless-shell-mac-arm64/chrome-headless-shell')) : []), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => p && existsSync(p))
if (!BIN) throw new Error('No Chrome found: set CHROME_BIN')
for (const d of [join(OUT, 'ui'), join(OUT, 'img'), join(ROOT, 'brand')]) mkdirSync(d, { recursive: true })
const profile = mkdtempSync(join(tmpdir(), 'artwork-'))
const chrome = spawn(BIN, ['--headless', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--hide-scrollbars', '--mute-audio', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' })
const done = (code = 0) => { chrome.kill('SIGKILL'); rmSync(profile, { recursive: true, force: true, maxRetries: 4 }); process.exit(code) }
for (let t = 0; !existsSync(join(profile, 'DevToolsActivePort')) || !readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').includes('\n'); t++) {
  if (t > 100) throw new Error('Chrome did not start')
  await new Promise(r => setTimeout(r, 100))
}
const port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]
const target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page')
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
let id = 0
const pending = new Map()
ws.onmessage = ({ data }) => {
  const msg = JSON.parse(data)
  if (msg.id && pending.has(msg.id)) { const { res, rej } = pending.get(msg.id); pending.delete(msg.id); msg.error ? rej(new Error(msg.error.message)) : res(msg.result) }
}
const send = (method, params = {}) => new Promise((res, rej) => { const n = ++id; pending.set(n, { res, rej }); ws.send(JSON.stringify({ id: n, method, params })) })
const sleep = ms => new Promise(r => setTimeout(r, ms))
const run = async (expression) => {
  const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
  return result.value
}
const shot = async (file, format = 'png', quality) => writeFileSync(resolve(OUT, file), Buffer.from((await send('Page.captureScreenshot', { format, quality, fromSurface: true })).data, 'base64'))
const page = async (html, width, height, transparent = false) => {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await send('Emulation.setDefaultBackgroundColorOverride', transparent ? { color: { r: 0, g: 0, b: 0, a: 0 } } : {})
  const file = join(profile, 'page.html') // a scene is too big for a data: address
  writeFileSync(file, '<!doctype html><meta charset="utf-8">' + html)
  await send('Page.navigate', { url: 'file://' + file })
  await sleep(500)
  await run('document.fonts.ready.then(() => 1)'); await sleep(200)
}
await send('Runtime.enable'); await send('Page.enable')
const face = `@font-face{font-family:Barlow;font-weight:900;font-style:italic;src:url(data:font/woff2;base64,${readFileSync(join(ROOT, 'node_modules/@fontsource/barlow/files/barlow-latin-900-italic.woff2')).toString('base64')})}`

// 1. Icons: a desert pickup coming over a dune, and the flag, on the brand background, square and full-bleed (iOS and Android apply their own corner masks).
for (const [file, size, fill] of [['favicon-32', 32, 1], ['apple-touch-icon', 180, 0.86], ['icon-192', 192, 0.86], ['icon-512', 512, 0.86]]) {
  await page(`<body style="margin:0;background:${BG};display:grid;place-items:center;height:100vh"><svg style="width:${fill * 100}%" viewBox="-46 -6 336 252">${ICON}</svg>`, size, size)
  await shot(`ui/${file}.png`)
}
// 2. Logo: the title lockup, on its own and transparent.
await page(`<style>${face}body{margin:0}svg{display:block;width:100vw}</style>${LOGO}`, 1500, 906, true)
await shot('ui/logo.webp', 'webp', 90)
// 3. The game itself, posed: everybody leaving the shipwreck in Dune Roamin' at once, and some of them leaving the ground. On its own, then as the social card with the logo over it.
const server = await createServer({ root: ROOT, logLevel: 'warn', server: { port: 0, hmr: false } })
await server.listen()
// Each car: metres to the right of the way out from the wreck, metres along it, turned by, how high off the ground, and nose up by.
const CARS = [[-1.6, 35, 0.2, 1.5, 0.16], [-9.5, 24, 0.2, 0, 0], [3.6, 25, 0.02, 0.9, 0.1], [-4.6, 17, 0.14, 0, 0], [9.5, 17, -0.14, 0, 0], [14, 9, -0.2, 0, 0]]
const capture = async (file, format, width, height, logo, view) => {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: `http://localhost:${server.httpServer.address().port}/` })
  for (let t = 0; !(await run('!!window.game && !document.getElementById("splash")')); t++) { if (t > 80) throw new Error('The game did not load'); await sleep(250) }
  await run(`(async () => {
    game.hold(); game.ui.choice.stage = 0; game.ui.choice.car = 0; game.ui.paints[0] = 1; game.start(); game.hold(); game.ui.root.style.display = 'none'; document.querySelector('.haze').style.opacity = 0.4
    const { race, view } = game, { stage } = race, flag = stage.flags[0], { at } = flag, out = Math.atan2(flag.x - at.x, flag.z - at.z), sin = Math.sin(out), cos = Math.cos(out)
    const place = (right, along) => [at.x + sin * along - cos * right, at.z + cos * along + sin * right]
    for (const [i, [right, along, turn, high]] of ${JSON.stringify(CARS)}.entries()) {
      const { car } = race.racers[i], [x, z] = place(right, along)
      car.reset(x, z, out + turn); car.v = 30; car.throttle = 1; car.y += high; car.height = high; car.air = high ? 0.5 : 0; car.surface = 'sand'; car.slide = 0.6
      // A trail of dust behind, bigger the further back it is.
      for (let k = 0; k < 70; k++) { const back = 2.4 + k * 0.17, s = Math.sin(car.yaw), c = Math.cos(car.yaw), side = (k % 2 ? 1 : -1) * (0.8 + Math.random() * 0.03 * k), u = x - s * back + c * side, v = z - c * back - s * side; if (Math.random() < (high ? 0.45 : 0.8)) game.puffs.add(u, stage.land(u, v) + 0.2 + Math.random() * 0.03 * k, v, [0xf0d8a8, 0xe8c890, 0xf6e4c0][k % 3], 0.25 + Math.random() * 0.02 * k, 9, 0, 0, 0) }
      for (let k = 0; k < 9; k++) game.puffs.add(x - Math.sin(car.yaw) * 1.8 + (Math.random() - 0.5) * 2.4, car.y + Math.random() * 1.1, z - Math.cos(car.yaw) * 1.8 + (Math.random() - 0.5) * 2, 0xd9b478, 0.06 + Math.random() * 0.1, 9, 0, 0, 0)
    }
    game.puffs.update(1 / 600)
    race.racers.forEach((r, i) => { game.cars[i].update(r.car, 0, 1); game.cars[i].root.rotation.x = -${JSON.stringify(CARS)}[i][4] })
    const { right, along, up, lookRight, lookAlong, lookUp, fov } = ${JSON.stringify(view)}, [cx, cz] = place(right, along), [lx, lz] = place(lookRight, lookAlong), base = stage.land(at.x, at.z), eye = view.camera
    view.update = () => { view.heading = out + Math.PI; view.ahead.set(-sin, 0, -cos); view.focus.set(lx, base, lz); view.reach = 46; eye.fov = fov; eye.updateProjectionMatrix(); eye.position.set(cx, base + up, cz); eye.lookAt(lx, base + lookUp, lz) }
    game.world.update(1.3, race.player.got, view.car.set(at.x, 90, at.z), false); game.ratio = 2
    game.resize()
    ${logo ? `const el = document.createElement('div'); el.innerHTML = ${JSON.stringify(LOGO)}; el.style.cssText = 'position:absolute;left:3.5%;top:50%;translate:0 -50%;width:50%;filter:drop-shadow(0 8px 0 #0004)'; document.getElementById('app').append(el)` : ''}
  })()`)
  await sleep(300); await shot(file, format, 88)
}
await capture(join(ROOT, 'brand/artwork.webp'), 'webp', 2400, 1200, false, { right: 4, along: 50, up: 4, lookRight: 2.4, lookAlong: 18, lookUp: 2.8, fov: 31 })
await capture('img/og-image.jpg', 'jpeg', 1200, 630, true, { right: 4, along: 50, up: 4, lookRight: 1.6, lookAlong: 18, lookUp: 2.6, fov: 32 })
await server.close(); ws.close()
done()
