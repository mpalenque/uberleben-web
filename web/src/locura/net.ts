// Red de la version LOCURA: la pantalla grande es el "host" (PeerJS / WebRTC) y cada celular
// se conecta como control. Solo viajan entradas (celular -> host) y estado chico (host -> celular).
import Peer, { type DataConnection } from 'peerjs'
import { playerColor } from './colors'

export const MAX_PLAYERS = 100
export const PEER_PREFIX = 'uberleben-locura-'

export interface Input {
  left: boolean
  right: boolean
  up: boolean
  down: boolean
}

export interface Client {
  slot: number
  token: string
  conn: DataConnection | null
  connected: boolean
  input: Input
  lastStatus: string
}

/** Mensajes celular -> host */
export type ToHost =
  | { t: 'hi'; token: string }
  | { t: 'in'; l: number; r: number; u: number; d: number }

/** Mensajes host -> celular */
export type ToPhone =
  | { t: 'welcome'; slot: number; color: [number, number, number] }
  | { t: 'full' }
  | { t: 'st'; s: 'lobby' | 'alive' | 'dead' | 'win' | 'landed' | 'wait'; rings: number; alive: number; total: number; ev: string }

export const net = {
  code: '',
  status: 'Conectando al servidor…',
  ok: false,
  clients: new Map<number, Client>(), // slot -> cliente
  byToken: new Map<string, Client>(),
  peer: null as Peer | null,
}

const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
function randomCode(): string {
  let s = ''
  for (let i = 0; i < 4; i++) s += ALPHA[Math.floor(Math.random() * ALPHA.length)]
  return s
}

function freeSlot(): number {
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const c = net.clients.get(i)
    if (!c) return i
  }
  // reciclar un lugar de alguien desconectado
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const c = net.clients.get(i)
    if (c && !c.connected) {
      net.byToken.delete(c.token)
      net.clients.delete(i)
      return i
    }
  }
  return -1
}

export function connectedClients(): Client[] {
  return [...net.clients.values()].filter((c) => c.connected).sort((a, b) => a.slot - b.slot)
}

export function sendTo(c: Client, msg: ToPhone) {
  if (c.conn && c.connected && c.conn.open) {
    try {
      c.conn.send(msg)
    } catch {
      /* conexion caida */
    }
  }
}

function handleConnection(conn: DataConnection) {
  let client: Client | null = null
  conn.on('data', (raw) => {
    const m = raw as ToHost
    if (!m || typeof m !== 'object') return
    if (m.t === 'hi') {
      const token = String(m.token || '').slice(0, 64) || Math.random().toString(36).slice(2)
      let c = net.byToken.get(token) || null
      if (!c) {
        const slot = freeSlot()
        if (slot < 0) {
          conn.send({ t: 'full' } satisfies ToPhone)
          setTimeout(() => conn.close(), 500)
          return
        }
        c = { slot, token, conn, connected: true, input: { left: false, right: false, up: false, down: false }, lastStatus: '' }
        net.clients.set(slot, c)
        net.byToken.set(token, c)
      } else {
        if (c.conn && c.conn !== conn) {
          try {
            c.conn.close()
          } catch {
            /* nada */
          }
        }
        c.conn = conn
        c.connected = true
      }
      client = c
      c.lastStatus = ''
      conn.send({ t: 'welcome', slot: c.slot, color: playerColor(c.slot) } satisfies ToPhone)
    } else if (m.t === 'in' && client) {
      client.input.left = !!m.l
      client.input.right = !!m.r
      client.input.up = !!m.u
      client.input.down = !!m.d
    }
  })
  const gone = () => {
    if (client && client.conn === conn) {
      client.connected = false
      client.input = { left: false, right: false, up: false, down: false }
    }
  }
  conn.on('close', gone)
  conn.on('error', gone)
}

export function startHost(): Promise<void> {
  return new Promise((resolve) => {
    const tryOpen = (attempt: number) => {
      const code = randomCode()
      const peer = new Peer(PEER_PREFIX + code, { debug: 0 })
      net.peer = peer
      peer.on('open', () => {
        net.code = code
        net.ok = true
        net.status = ''
        resolve()
      })
      peer.on('connection', handleConnection)
      peer.on('disconnected', () => {
        net.status = 'Reconectando al servidor…'
        try {
          peer.reconnect()
        } catch {
          /* nada */
        }
      })
      peer.on('error', (e: any) => {
        if (e?.type === 'unavailable-id' && attempt < 5) {
          peer.destroy()
          tryOpen(attempt + 1)
          return
        }
        if (!net.ok) {
          net.status = 'Sin conexion online (' + (e?.type || 'error') + ')'
          resolve()
        }
      })
    }
    tryOpen(0)
  })
}

export function joinUrl(): string {
  const base = location.href.replace(/[^/]*$/, '')
  return base + 'control.html?c=' + net.code
}
