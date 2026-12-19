// Uberleben ONLINE: cada uno juega desde su PC en la misma sala (hasta 100).
// online.html          -> crear sala (vos sos el host)
// online.html?r=CODIGO -> entrar a la sala de otro
import { loadAll } from '../assets'
import { initAudio, resumeAudio, sound_global_volume } from '../audio'
import { Renderer } from '../gl'
import { G, game, setRenderer, startGame, step } from '../engine'
import { initInput } from '../input'
import { L } from '../locura/lobjects'
import { cssColor, playerColor } from '../locura/colors'
import { Host, Client, cleanCode, cleanName, roomUrl } from './onet'
import { W, Director, applyTick, applySync, applyPlayers, type Tick, type Sync, type Report } from './world'
import { music, playOriginal, playSong, parseMidi, toggleMute, toB64, fromB64 } from './music'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const canvas = $<HTMLCanvasElement>('game')
const menu = $<HTMLDivElement>('menu')
const msg = $<HTMLDivElement>('msg')
const nameIn = $<HTMLInputElement>('name')
const goBtn = $<HTMLButtonElement>('go')
const bar = $<HTMLDivElement>('bar')
const linkIn = $<HTMLInputElement>('link')
const copyBtn = $<HTMLButtonElement>('copy')
const countEl = $<HTMLSpanElement>('count')
const hostOpts = $<HTMLDivElement>('hostopts')
const closedEl = $<HTMLDivElement>('closed')
const youEl = $<HTMLSpanElement>('you')
const chatEl = $<HTMLDivElement>('chat')
const chatLog = $<HTMLDivElement>('chatlog')
const chatIn = $<HTMLInputElement>('chatin')
const musicEl = $<HTMLSpanElement>('musicname')
const muteBtn = $<HTMLButtonElement>('mute')

const params = new URLSearchParams(location.search)
const joinCode = cleanCode(params.get('r') || '')
const NAME_KEY = 'uberleben.online.name'

function fit() {
  const top = bar.hidden ? 0 : bar.offsetHeight
  $('wrap').style.top = top + 'px'
  const w = window.innerWidth
  const h = window.innerHeight - top
  let s = Math.min(w / 640, h / 480)
  if (s >= 1 && s < 1.5) s = 1
  canvas.style.width = Math.floor(640 * s) + 'px'
  canvas.style.height = Math.floor(480 * s) + 'px'
}
window.addEventListener('resize', fit)
document.addEventListener('fullscreenchange', fit)

// ------------------------------------------------------------------ bucle
const TICK_MS = 25 // 40 por segundo, como room0 del original
let reportEvery = 2

function sendReport() {
  if (W.me && !W.me.destroyed) W.send(W.me.report())
}

/** Host: produce el mundo, lo manda a todos y lo juega en su propia pantalla. */
function runHost(host: Host, dir: Director) {
  let acc = 0
  let last = performance.now()
  let n = 0
  const tick = () => {
    const t = dir.produce()
    const str = JSON.stringify(t)
    host.broadcast(str)
    applyTick(t)
    step()
    n++
    if (n % reportEvery === 0) sendReport()
    const pEvery = dir.players.size > 25 ? 4 : 2
    if (n % pEvery === 0) {
      const buf = dir.packPlayers()
      host.broadcast(buf)
      applyPlayers(buf.slice(0))
    }
  }
  setInterval(() => {
    const now = performance.now()
    acc += now - last
    last = now
    let k = 0
    while (acc >= TICK_MS && k < 40) {
      tick()
      acc -= TICK_MS
      k++
    }
    if (acc > TICK_MS * 40) acc = 0
  }, 4)
}

/** Cliente: aplica los ticks que llegan del host a 40 por segundo (con un pequeño colchon). */
const queue: Tick[] = []
let lastN = -1
let synced = false
function runClient() {
  let acc = 0
  let last = performance.now()
  let n = 0
  let lastCatch = 0
  const one = () => {
    const t = queue.shift()!
    lastN = t.n
    applyTick(t)
    step()
    n++
    if (n % reportEvery === 0) sendReport()
  }
  setInterval(() => {
    const now = performance.now()
    acc += now - last
    last = now
    if (acc > TICK_MS * 40) acc = TICK_MS * 40
    while (acc >= TICK_MS) {
      if (!queue.length) {
        acc = 0 // sin datos: esperar
        break
      }
      one()
      acc -= TICK_MS
    }
    // si se acumulo retraso, ponerse al dia de a poco
    // (de a un paso extra cada 100 ms, para que no se sienta que el juego se acelera)
    if (queue.length > 10 && now - lastCatch > 100) {
      lastCatch = now
      one()
    }
  }, 4)
}

// ------------------------------------------------------------------ chat de los que perdieron
/** Estas afuera de la ronda: te chocaste, aterrizaste, o estas esperando la proxima. */
function isOut(): boolean {
  return !W.me || W.me.dead !== 0 || W.alive === 0
}

function addChat(slot: number, name: string, text: string) {
  const line = document.createElement('div')
  const who = document.createElement('b')
  who.textContent = (name || '#' + (slot + 1)) + ': '
  who.style.color = cssColor(playerColor(slot))
  line.appendChild(who)
  line.appendChild(document.createTextNode(text))
  chatLog.appendChild(line)
  while (chatLog.childElementCount > 40) chatLog.firstElementChild!.remove()
  chatLog.scrollTop = chatLog.scrollHeight
}

export function cleanChat(s: any): string {
  return String(s || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, 100)
}

function setupChat() {
  setInterval(() => {
    const out = isOut()
    if (out !== !chatEl.hidden) {
      chatEl.hidden = !out
      if (!out && document.activeElement === chatIn) {
        chatIn.blur()
        canvas.focus()
      }
    }
  }, 150)
  chatIn.onkeydown = (e) => {
    e.stopPropagation()
    if (e.key === 'Enter') {
      const t = cleanChat(chatIn.value)
      chatIn.value = ''
      if (t) W.send({ t: 'chat', s: t })
    } else if (e.key === 'Escape') {
      chatIn.blur()
      canvas.focus()
    }
  }
  window.addEventListener('keydown', (e) => {
    const tag = (e.target as HTMLElement)?.tagName
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return
    if ((e.code === 'Enter' || e.code === 'KeyT') && !chatEl.hidden) {
      e.preventDefault()
      chatIn.focus()
    }
    if (e.code === 'KeyM') muteBtn.click()
  })
}

// ------------------------------------------------------------------ musica
let currentMidi: { b: string; n: string } | null = null

function setupMusic() {
  music.onChange = () => (musicEl.textContent = music.name || 'sin musica')
  muteBtn.onclick = () => {
    const m = toggleMute()
    muteBtn.textContent = m ? 'Musica: OFF' : 'Musica: ON'
    muteBtn.blur()
  }
  playOriginal()
}

function playMidiB64(b: string, n: string) {
  try {
    playSong(parseMidi(fromB64(b), n))
  } catch (e: any) {
    W.status = 'No se pudo leer el MIDI: ' + (e?.message || e)
    playOriginal()
  }
}

// ------------------------------------------------------------------ UI
function showBar(code: string, isHost: boolean) {
  bar.hidden = false
  linkIn.value = roomUrl(code)
  hostOpts.hidden = !isHost
  youEl.textContent = (W.name || 'Jugador') + ' (#' + (W.slot + 1) + ')'
  youEl.style.color = cssColor(playerColor(W.slot))
  fit()
}

copyBtn.onclick = async () => {
  try {
    await navigator.clipboard.writeText(linkIn.value)
  } catch {
    linkIn.select()
    document.execCommand('copy')
  }
  copyBtn.textContent = 'Copiado!'
  setTimeout(() => (copyBtn.textContent = 'Copiar link'), 1500)
  copyBtn.blur()
}
linkIn.onclick = () => linkIn.select()

function setCount(n: number) {
  countEl.textContent = n + '/100 jugadores'
}

function closed(reason: string) {
  closedEl.hidden = false
  closedEl.querySelector('p')!.textContent = reason
}

// ------------------------------------------------------------------ arranque
async function boot(): Promise<Renderer> {
  const r = new Renderer(canvas)
  setRenderer(r)
  msg.textContent = 'Cargando…'
  await loadAll((d, t) => (msg.textContent = `Cargando gráficos… ${d}/${t}`))
  r.uploadAll()
  await initAudio((d, t) => (msg.textContent = `Cargando sonidos… ${d}/${t}`))
  msg.textContent = ''
  game.rooms = [{ name: 'online', speed: 40, bg: [0, 128, 192], drawBg: true, instances: [] }]
  return r
}

function token(code: string): string {
  const k = 'uberleben.online.tok.' + code
  let t = sessionStorage.getItem(k)
  if (!t) {
    t = Math.random().toString(36).slice(2) + Date.now().toString(36)
    sessionStorage.setItem(k, t)
  }
  return t
}

async function createRoom(r: Renderer) {
  const dir = new Director()
  let host: Host
  const names = () => {
    const l: [number, string][] = []
    for (const p of dir.players.values()) if (p.connected) l.push([p.slot, p.name])
    return l
  }
  const sendNames = () => {
    const l = names()
    W.names = new Map(l)
    host.broadcast(JSON.stringify({ t: 'names', l }))
    setCount(l.length)
  }
  host = new Host({
    onJoin(slot, name) {
      dir.addPlayer(slot, name)
      sendNames()
      host.send(slot, JSON.stringify(dir.makeSync()))
      if (currentMidi) host.send(slot, JSON.stringify({ t: 'music', ...currentMidi }))
    },
    onLeave(slot) {
      dir.removePlayer(slot)
      sendNames()
    },
    onMsg(slot, m) {
      hostMsg(slot, m)
    },
    onStatus(s) {
      W.status = s
    },
  })
  const hostMsg = (slot: number, m: any) => {
    if (m.t === 'p') dir.onReport(slot, m as Report)
    else if (m.t === 'coin') dir.coinTaken(Number(m.id))
    else if (m.t === 'punch') {
      const v = Number(m.v)
      const hit = { t: 'hit', dir: Number(m.dir) || 0, pow: Math.max(0, Math.min(60, Number(m.pow) || 0)) }
      if (v === W.slot) W.me?.receiveHit(hit.dir, hit.pow)
      else host.send(v, JSON.stringify(hit))
    } else if (m.t === 'resync') host.send(slot, JSON.stringify(dir.makeSync()))
    else if (m.t === 'chat') {
      // solo pueden escribir los que estan afuera de la ronda
      const p = dir.players.get(slot)
      const text = cleanChat(m.s)
      const now = performance.now()
      if (!p || !text || (p.alive && p.round === dir.round && dir.deadT === 0)) return
      if (now - (lastChat.get(slot) || 0) < 600) return
      lastChat.set(slot, now)
      const out = { t: 'chat', slot, n: p.name, s: text }
      host.broadcast(JSON.stringify(out))
      addChat(slot, p.name, text)
    }
  }
  const lastChat = new Map<number, number>()

  msg.textContent = 'Creando sala…'
  let code: string
  try {
    code = await host.open()
  } catch (e: any) {
    msg.textContent = 'No se pudo crear la sala (' + (e?.message || e) + '). Proba de nuevo.'
    goBtn.disabled = false
    return
  }
  W.isHost = true
  W.code = code
  W.slot = 0
  W.send = (m) => hostMsg(0, m)
  dir.addPlayer(0, W.name)
  sendNames()
  history.replaceState(null, '', location.pathname + '?r=' + code + '&host=1')
  startPlaying(r)
  showBar(code, true)
  setupHostOptions(dir)
  setupHostMusic(host)
  ;(window as any).__online = { W, dir, host, G, game, L }
  const bots = Math.min(99, Number(params.get('bots') || 0))
  if (bots > 0) addBots(dir, bots)
  runHost(host, dir)
}

/** ?bots=N (solo para pruebas de carga): jugadores falsos que se mueven al azar. */
function addBots(dir: Director, n: number) {
  const bs: { slot: number; x: number; y: number; vx: number; vy: number }[] = []
  for (let i = 1; i <= n; i++) {
    dir.addPlayer(100 - i, 'Bot' + i)
    bs.push({ slot: 100 - i, x: 60 + Math.random() * 200, y: 50 + Math.random() * 140, vx: 0, vy: 0 })
  }
  W.names = new Map([...dir.players.values()].map((p) => [p.slot, p.name]))
  setInterval(() => {
    for (const b of bs) {
      if (Math.random() < 0.05) {
        b.vx = (Math.random() - 0.5) * 3
        b.vy = (Math.random() - 0.5) * 3
      }
      b.x = Math.max(20, Math.min(300, b.x + b.vx))
      b.y = Math.max(20, Math.min(220, b.y + b.vy))
      dir.onReport(b.slot, { t: 'p', r: dir.round, x: b.x, y: b.y, z: -240, s: 0, f: 0, fl: 2, st: 0 })
    }
  }, 50)
}

function setupHostMusic(host: Host) {
  const file = $<HTMLInputElement>('midifile')
  $<HTMLButtonElement>('o-midi').onclick = (e) => {
    ;(e.target as HTMLElement).blur()
    file.click()
  }
  file.onchange = async () => {
    const f = file.files?.[0]
    file.value = ''
    if (!f) return
    if (f.size > 400 * 1024) {
      W.status = 'El MIDI es muy grande (maximo 400 KB)'
      return
    }
    const buf = await f.arrayBuffer()
    const n = f.name.replace(/\.midi?$/i, '').slice(0, 40)
    try {
      playSong(parseMidi(buf, n))
    } catch (e: any) {
      W.status = 'No se pudo leer el MIDI: ' + (e?.message || e)
      return
    }
    W.status = ''
    currentMidi = { b: toB64(buf), n }
    host.broadcast(JSON.stringify({ t: 'music', ...currentMidi }))
  }
  $<HTMLButtonElement>('o-orig').onclick = (e) => {
    ;(e.target as HTMLElement).blur()
    currentMidi = null
    playOriginal()
    host.broadcast(JSON.stringify({ t: 'music', b: '', n: '' }))
  }
}

function setupHostOptions(dir: Director) {
  const sel = (id: string, key: keyof Director['settings']) => {
    const el = $<HTMLSelectElement>(id)
    const saved = localStorage.getItem('uberleben.online.opt.' + key)
    if (saved !== null) el.value = saved
    dir.settings[key] = Number(el.value)
    el.onchange = () => {
      dir.settings[key] = Number(el.value)
      localStorage.setItem('uberleben.online.opt.' + key, el.value)
      el.blur()
    }
  }
  sel('o-level', 'locura')
  sel('o-fight', 'fight')
  sel('o-blood', 'blood')
  sel('o-len', 'enddis')
  sel('o-spin', 'spin')
  $<HTMLButtonElement>('o-new').onclick = (e) => {
    dir.forceNewRound()
    ;(e.target as HTMLElement).blur()
  }
}

async function joinRoom(r: Renderer, code: string) {
  msg.textContent = 'Entrando a la sala ' + code + '…'
  W.code = code
  W.isHost = false
  let started = false
  const client = new Client(code, token(code), W.name, {
    onWelcome(slot) {
      W.slot = slot
      if (!started) {
        started = true
        startPlaying(r)
        runClient()
      }
      showBar(code, false)
    },
    onMsg(m) {
      if (m.t === 'tk') {
        if (!synced || m.n <= lastN) return
        const expected = (queue.length ? queue[queue.length - 1].n : lastN) + 1
        if (m.n !== expected) {
          // se perdio el hilo: pedir el estado completo
          synced = false
          queue.length = 0
          client.send({ t: 'resync' })
          return
        }
        queue.push(m as Tick)
        if (queue.length > 400) {
          synced = false
          queue.length = 0
          client.send({ t: 'resync' })
        }
      } else if (m.t === 'sync') {
        const s = m as Sync
        queue.length = 0
        lastN = s.n
        synced = true
        applySync(s)
      } else if (m.t === 'names') {
        W.names = new Map(m.l)
        setCount(m.l.length)
      } else if (m.t === 'chat') {
        addChat(Number(m.slot) || 0, cleanChat(m.n), cleanChat(m.s))
      } else if (m.t === 'music') {
        if (m.b) playMidiB64(String(m.b), cleanChat(m.n))
        else playOriginal()
      } else if (m.t === 'hit') {
        W.me?.receiveHit(Number(m.dir) || 0, Number(m.pow) || 0)
      }
    },
    onBinary(b) {
      if (synced) applyPlayers(b)
    },
    onStatus(s) {
      W.status = s
      if (!started) msg.textContent = s
    },
    onClosed(reason) {
      if (!started) {
        msg.textContent = reason
        goBtn.disabled = false
        goBtn.textContent = 'Reintentar'
        goBtn.onclick = () => location.reload()
      } else closed(reason)
    },
  })
  W.send = (m) => client.send(m)
  client.start()
  ;(window as any).__online = { W, client, G, game, L, queue }
}

function startPlaying(_r: Renderer) {
  menu.hidden = true
  initInput(canvas)
  resumeAudio()
  sound_global_volume(1)
  startGame()
  setupMusic()
  setupChat()
  canvas.focus()
}

async function main() {
  const r = await boot()
  if (joinCode && !params.get('host')) {
    $('title2').textContent = 'Te invitaron a la sala ' + joinCode
    goBtn.textContent = 'ENTRAR A JUGAR'
  } else {
    $('title2').textContent = 'Crea una sala y pasales el link a tus amigos (hasta 100)'
    goBtn.textContent = 'CREAR SALA'
  }
  nameIn.value = localStorage.getItem(NAME_KEY) || ''
  goBtn.disabled = false
  nameIn.focus()
  const go = () => {
    const name = cleanName(nameIn.value)
    if (!name) {
      msg.textContent = 'Escribi tu nombre'
      nameIn.focus()
      return
    }
    localStorage.setItem(NAME_KEY, name)
    W.name = name
    goBtn.disabled = true
    nameIn.blur()
    // si recargo la pagina del host, crea una sala nueva
    if (joinCode && !params.get('host')) joinRoom(r, joinCode)
    else createRoom(r)
  }
  goBtn.onclick = go
  nameIn.onkeydown = (e) => {
    if (e.key === 'Enter') go()
  }
  const auto = params.get('auto')
  if (auto) {
    nameIn.value = auto
    go()
  }
}

main().catch((e) => {
  console.error(e)
  msg.textContent = 'Error: ' + (e?.message || e)
})
