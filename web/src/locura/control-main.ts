// Control del celular: joystick tactil (8 direcciones) que manda la entrada a la pantalla grande.
import Peer, { type DataConnection } from 'peerjs'
import { PEER_PREFIX, type ToHost, type ToPhone } from './net'

const $ = (id: string) => document.getElementById(id)!
const joinEl = $('join'), padEl = $('pad'), codeEl = $('code') as HTMLInputElement, errEl = $('err')
const numEl = $('num'), infoEl = $('info'), statusEl = $('status'), evEl = $('ev'), zone = $('zone'), base = $('base'), knob = $('knob'), hint = $('hint')

const TOKEN_KEY = 'uberleben.locura.token'
let token = localStorage.getItem(TOKEN_KEY) || ''
if (!token) {
  token = Math.random().toString(36).slice(2) + Date.now().toString(36)
  localStorage.setItem(TOKEN_KEY, token)
}

let peer: Peer | null = null
let conn: DataConnection | null = null
let code = ''
let lastState = ''
const input = { l: 0, r: 0, u: 0, d: 0 }
let lastSent = ''

const params = new URLSearchParams(location.search)
const preset = (params.get('c') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4)
codeEl.value = preset

function send(m: ToHost) {
  if (conn && conn.open) {
    try {
      conn.send(m)
    } catch {
      /* nada */
    }
  }
}

function sendInput(force = false) {
  const key = `${input.l}${input.r}${input.u}${input.d}`
  if (force || key !== lastSent) {
    lastSent = key
    send({ t: 'in', ...input })
  }
}
setInterval(() => sendInput(true), 300)

function connect() {
  statusEl.textContent = 'Conectando…'
  if (!peer || peer.destroyed) {
    peer = new Peer({ debug: 0 })
    peer.on('open', () => openConn())
    peer.on('error', (e: any) => {
      if (e?.type === 'peer-unavailable') {
        statusEl.textContent = 'No encuentro la sala ' + code + '. Reintentando…'
        setTimeout(openConn, 2500)
      } else if (e?.type === 'network' || e?.type === 'server-error' || e?.type === 'socket-error') {
        statusEl.textContent = 'Sin conexión. Reintentando…'
        setTimeout(() => {
          peer?.destroy()
          peer = null
          connect()
        }, 3000)
      }
    })
    peer.on('disconnected', () => {
      try {
        peer?.reconnect()
      } catch {
        /* nada */
      }
    })
  } else openConn()
}

function openConn() {
  if (!peer || !peer.open) return
  if (conn && conn.open) return
  const c = peer.connect(PEER_PREFIX + code, { reliable: true })
  conn = c
  c.on('open', () => {
    send({ t: 'hi', token })
    sendInput(true)
  })
  c.on('data', (raw) => onMsg(raw as ToPhone))
  c.on('close', () => {
    if (conn === c) {
      statusEl.textContent = 'Se cortó. Reconectando…'
      conn = null
      setTimeout(openConn, 1500)
    }
  })
}

function onMsg(m: ToPhone) {
  if (m.t === 'welcome') {
    const [r, g, b] = m.color
    document.body.style.background = `rgb(${r},${g},${b})`
    numEl.textContent = '#' + (m.slot + 1)
    const lum = r * 0.3 + g * 0.59 + b * 0.11
    document.body.style.color = lum > 150 ? '#000' : '#fff'
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', `rgb(${r},${g},${b})`)
    statusEl.textContent = 'Conectado!'
  } else if (m.t === 'full') {
    statusEl.textContent = 'La sala está llena (100 jugadores)'
  } else if (m.t === 'st') {
    const txt: Record<string, string> = {
      lobby: 'En la sala. Esperando que empiece…',
      alive: 'VOLANDO!',
      dead: 'Te diste un golpe :( esperá la próxima',
      win: '¡GANASTE LA RONDA!',
      landed: '¡ATERRIZASTE!',
      wait: 'Entrás en la próxima ronda',
    }
    statusEl.textContent = txt[m.s] || ''
    infoEl.innerHTML = m.s === 'lobby' ? `${m.total} en la sala` : `anillos: ${m.rings}<br>vivos: ${m.alive}/${m.total}`
    evEl.textContent = m.ev
    if (m.s !== lastState) {
      if (m.s === 'dead' && lastState === 'alive') navigator.vibrate?.(200)
      if (m.s === 'win' || m.s === 'landed') navigator.vibrate?.([80, 60, 80, 60, 200])
      lastState = m.s
    }
  }
}

// ------------------------------------------------------------------ joystick tactil
let pid: number | null = null
let ox = 0, oy = 0
const DEAD = 16

function setDir(dx: number, dy: number) {
  const dist = Math.hypot(dx, dy)
  let l = 0, r = 0, u = 0, d = 0
  if (dist > DEAD) {
    const a = (Math.atan2(-dy, dx) * 180) / Math.PI // 0 = derecha, 90 = arriba
    const sector = Math.round((((a % 360) + 360) % 360) / 45) % 8
    // 0 der, 1 der-arr, 2 arr, 3 izq-arr, 4 izq, 5 izq-abj, 6 abj, 7 der-abj
    r = [1, 1, 0, 0, 0, 0, 0, 1][sector]
    u = [0, 1, 1, 1, 0, 0, 0, 0][sector]
    l = [0, 0, 0, 1, 1, 1, 0, 0][sector]
    d = [0, 0, 0, 0, 0, 1, 1, 1][sector]
  }
  input.l = l
  input.r = r
  input.u = u
  input.d = d
  sendInput()
}

zone.addEventListener('pointerdown', (e) => {
  if (pid !== null) return
  pid = e.pointerId
  zone.setPointerCapture(e.pointerId)
  const rc = zone.getBoundingClientRect()
  ox = e.clientX - rc.left
  oy = e.clientY - rc.top
  base.style.left = knob.style.left = ox + 'px'
  base.style.top = knob.style.top = oy + 'px'
  base.style.display = knob.style.display = 'block'
  hint.style.display = 'none'
  e.preventDefault()
})
zone.addEventListener('pointermove', (e) => {
  if (e.pointerId !== pid) return
  const rc = zone.getBoundingClientRect()
  let dx = e.clientX - rc.left - ox
  let dy = e.clientY - rc.top - oy
  const m = Math.hypot(dx, dy)
  const max = 60
  const kx = m > max ? (dx / m) * max : dx
  const ky = m > max ? (dy / m) * max : dy
  knob.style.left = ox + kx + 'px'
  knob.style.top = oy + ky + 'px'
  setDir(dx, dy)
  e.preventDefault()
})
const endTouch = (e: PointerEvent) => {
  if (e.pointerId !== pid) return
  pid = null
  base.style.display = knob.style.display = 'none'
  setDir(0, 0)
}
zone.addEventListener('pointerup', endTouch)
zone.addEventListener('pointercancel', endTouch)

// flechas del teclado (para jugar desde una PC)
const keys = new Set<string>()
function keyDir() {
  input.l = keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0
  input.r = keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0
  input.u = keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0
  input.d = keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0
  sendInput()
}
window.addEventListener('keydown', (e) => {
  if (document.activeElement === codeEl) return
  if (e.code.startsWith('Arrow')) e.preventDefault()
  keys.add(e.code)
  keyDir()
})
window.addEventListener('keyup', (e) => {
  keys.delete(e.code)
  keyDir()
})

// ------------------------------------------------------------------ entrar
async function enter() {
  const c = codeEl.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (c.length !== 4) {
    errEl.textContent = 'El código tiene 4 letras/números'
    return
  }
  code = c
  joinEl.style.display = 'none'
  padEl.style.display = 'flex'
  try {
    await (navigator as any).wakeLock?.request('screen')
  } catch {
    /* sin wake lock */
  }
  connect()
}
$('go').addEventListener('click', enter)
codeEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') enter()
})
if (preset.length === 4) enter()
