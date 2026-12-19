// Pantalla grande de la version LOCURA (host de la partida online).
import { loadAll } from '../assets'
import { initAudio, resumeAudio } from '../audio'
import { Renderer } from '../gl'
import { G, game, setRenderer, startGame, step } from '../engine'
import { initInput } from '../input'
import { startHost, net } from './net'
import { LCamera, LTimer, Lobby, L, loadCfg, syncLocalClient, addTestBots } from './lobjects'

const canvas = document.getElementById('game') as HTMLCanvasElement
const boot = document.getElementById('boot') as HTMLDivElement
const bootmsg = document.getElementById('bootmsg') as HTMLDivElement

function fit() {
  const w = window.innerWidth
  const h = window.innerHeight
  let s = Math.min(w / 640, h / 480)
  if (s >= 1) s = Math.floor(s)
  canvas.style.width = 640 * s + 'px'
  canvas.style.height = 480 * s + 'px'
}
window.addEventListener('resize', fit)
document.addEventListener('fullscreenchange', fit)
fit()

async function main() {
  const r = new Renderer(canvas)
  setRenderer(r)
  initInput(canvas)

  bootmsg.textContent = 'Abriendo sala online…'
  const hosting = startHost()
  await loadAll((d, t) => (bootmsg.textContent = `Cargando gráficos… ${d}/${t}`))
  r.uploadAll()
  await initAudio((d, t) => (bootmsg.textContent = `Cargando sonidos… ${d}/${t}`))
  await hosting

  loadCfg()
  syncLocalClient()
  const bots = Number(new URLSearchParams(location.search).get('bots') || 0)
  if (bots > 0) addTestBots(Math.min(100, bots))

  game.rooms = [
    { name: 'lobby', speed: 30, bg: [255, 255, 255], drawBg: true, backgroundImage: 'background1', instances: [[0, 0, Lobby]] },
    { name: 'locura', speed: 40, bg: [0, 128, 192], drawBg: true, instances: [[0, 0, LCamera], [0, 32, LTimer]] },
  ]

  bootmsg.innerHTML = 'Click o tecla para abrir la sala'
  await new Promise<void>((res) => {
    const go = () => {
      window.removeEventListener('keydown', go)
      boot.removeEventListener('click', go)
      res()
    }
    window.addEventListener('keydown', go)
    boot.addEventListener('click', go)
  })
  resumeAudio()
  boot.style.display = 'none'
  ;(window as any).__uber = { G, game, net, L, R: r }
  startGame()

  let acc = 0
  let last = performance.now()
  const frame = (now: number) => {
    const dt = Math.min(250, now - last)
    last = now
    acc += dt
    let n = 0
    let stepMs = 1000 / (game.room?.speed || 30)
    while (acc >= stepMs && n < 8) {
      step()
      acc -= stepMs
      n++
      stepMs = 1000 / (game.room?.speed || 30)
    }
    if (n >= 8) acc = 0
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

main().catch((e) => {
  console.error(e)
  bootmsg.textContent = 'Error: ' + (e?.message || e)
})
