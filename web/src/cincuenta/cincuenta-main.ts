// Version local de 50 jugadores: el juego original (nivel Snow), sin nada online.
// Los 50 arrancan en formacion de 10x5 y TODOS se mueven a la vez con las flechas.
import { loadAll } from '../assets'
import { initAudio, resumeAudio } from '../audio'
import { Renderer } from '../gl'
import { G, R, game, setRenderer, startGame, step, instance_create, instancesOf } from '../engine'
import { initInput, vk, keyboard_check_pressed } from '../input'
import { Camera, Timer, Player, start } from '../objects'
import { playerColor } from '../locura/colors'
import { c_black } from '../gm'

const N = 50
const COLS = 10
const GAP = 18
const BEST_KEY = 'uberleben.50.best'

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

// ------------------------------------------------------------------ camara: 50 jugadores con flechas
class Camera50 extends Camera {
  static objName = 'camera'
  paths: [number, number, number][][] = Array.from({ length: N }, () => [])

  spawnPlayers() {
    const rows = Math.ceil(N / COLS)
    for (let k = 0; k < N; k++) {
      const col = k % COLS, row = Math.floor(k / COLS)
      const pl = instance_create(160 + (col - (COLS - 1) / 2) * GAP, 120 + (row - (rows - 1) / 2) * GAP, Player)
      pl.p = k
      start(pl)
      pl.color = playerColor(k)
      pl.joystick = 0
      pl.k_up = vk.up
      pl.k_down = vk.down
      pl.k_left = vk.left
      pl.k_right = vk.right
      this.colors[k] = pl.color
      if (k === 0) this.color = pl.color
    }
  }

  step() {
    super.step()
    // B: sangre on/off
    if (keyboard_check_pressed('KeyB')) G.bloodon = G.bloodon ? 0 : 1
  }
}

// ------------------------------------------------------------------ HUD: tiempo + cuantos quedan vivos; record aparte
class Timer50 extends Timer {
  static objName = 'timer'

  roomEnd() {
    const now = this.mins * 60 * 40 + this.secs * 40 + this.t
    if (now > G.bestmins * 60 * 40 + G.bestsecs * 40 + G.bestt) {
      G.bestmins = this.mins
      G.bestsecs = this.secs
      G.bestt = this.t
    }
    G.lastmins = this.mins
    G.lastsecs = this.secs
    G.lastt = this.t
    try {
      localStorage.setItem(BEST_KEY, JSON.stringify([G.bestmins, G.bestsecs, G.bestt, G.lastmins, G.lastsecs, G.lastt]))
    } catch {
      /* sin almacenamiento */
    }
  }

  draw() {
    super.draw()
    const vivos = instancesOf<Player>(Player).filter((p) => p.dead === 0).length
    R.setOrtho(0, 0, 640, 480)
    R.setFont('font0')
    R.halign = 2
    R.color = c_black
    R.drawText(638, 2, 'Vivos: ' + vivos + '/' + N)
    R.halign = 0
    R.color = [255, 255, 255]
  }
}

function loadBest() {
  try {
    const v = JSON.parse(localStorage.getItem(BEST_KEY) || 'null')
    if (Array.isArray(v) && v.length === 6) [G.bestmins, G.bestsecs, G.bestt, G.lastmins, G.lastsecs, G.lastt] = v
  } catch {
    /* nada */
  }
}

async function main() {
  const r = new Renderer(canvas)
  setRenderer(r)
  initInput(canvas)

  await loadAll((d, t) => (bootmsg.textContent = `Cargando gráficos… ${d}/${t}`))
  r.uploadAll()
  await initAudio((d, t) => (bootmsg.textContent = `Cargando sonidos… ${d}/${t}`))

  // una sola room: Enter o Esc reinician
  game.rooms = [{ name: 'room50', speed: 40, bg: [0, 128, 192], drawBg: true, instances: [[0, 0, Camera50], [0, 32, Timer50]] }]
  G.area = 0
  G.players = N
  G.enddis = 0
  G.spin = 0
  G.bloodon = 1
  loadBest()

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
    acc += dt
    let n = 0
    const stepMs = 1000 / 40
    while (acc >= stepMs && n < 8) {
      step()
      acc -= stepMs
      n++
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
