import { loadAll } from './assets'
import { initAudio, resumeAudio } from './audio'
import { Renderer } from './gl'
import { G, game, setRenderer, startGame, step } from './engine'
import { initInput } from './input'
import { Camera, Timer, Title } from './objects'

const canvas = document.getElementById('game') as HTMLCanvasElement
const boot = document.getElementById('boot') as HTMLDivElement
const bootmsg = document.getElementById('bootmsg') as HTMLDivElement

function fit() {
  // Escala entera si entra; si no, la mayor que mantenga 4:3.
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

  await loadAll((d, t) => (bootmsg.textContent = `Cargando gráficos… ${d}/${t}`))
  r.uploadAll()
  await initAudio((d, t) => (bootmsg.textContent = `Cargando sonidos… ${d}/${t}`))

  // Orden de rooms del .exe: title, room0
  game.rooms = [
    { name: 'title', speed: 30, bg: [255, 255, 255], drawBg: true, backgroundImage: 'background1', instances: [[0, 0, Title]] },
    { name: 'room0', speed: 40, bg: [0, 128, 192], drawBg: true, instances: [[0, 0, Camera], [0, 32, Timer]] },
  ]

  bootmsg.innerHTML = 'Click o tecla para empezar'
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
  canvas.focus()

  ;(window as any).__uber = { G, game }
  startGame()

  let acc = 0
  let last = performance.now()
  const frame = (now: number) => {
    const dt = Math.min(250, now - last)
    last = now
    if (!game.ended) {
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
    } else {
      boot.style.display = 'flex'
      bootmsg.textContent = 'Fin del juego. Recargá la página para volver a jugar.'
      return
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

main().catch((e) => {
  console.error(e)
  bootmsg.textContent = 'Error: ' + (e?.message || e)
})
