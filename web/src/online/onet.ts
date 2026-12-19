// Red de Uberleben ONLINE (PeerJS / WebRTC, sin servidor propio).
// El que crea la sala es el "host": recibe a todos y retransmite el mundo.
import Peer, { type DataConnection } from 'peerjs'
import { MAX_PLAYERS } from './world'

export const PEER_PREFIX = 'uberleben-online-'
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

export function randomCode(): string {
  let s = ''
  for (let i = 0; i < 5; i++) s += ALPHA[Math.floor(Math.random() * ALPHA.length)]
  return s
}

export function cleanCode(s: string): string {
  return (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)
}

export function roomUrl(code: string): string {
  const base = location.href.split(/[?#]/)[0].replace(/[^/]*$/, '')
  return base + 'online.html?r=' + code
}

const CONN_OPTS = { serialization: 'raw', reliable: true } as const

// ------------------------------------------------------------------ host
interface HClient {
  slot: number
  token: string
  name: string
  conn: DataConnection | null
  connected: boolean
}

export interface HostHandlers {
  onJoin(slot: number, name: string): void
  onLeave(slot: number): void
  onMsg(slot: number, m: any): void
  onStatus(s: string): void
}

export class Host {
  code = ''
  peer: Peer | null = null
  clients = new Map<number, HClient>()
  byToken = new Map<string, HClient>()
  private h: HostHandlers

  constructor(h: HostHandlers) {
    this.h = h
  }

  open(): Promise<string> {
    return new Promise((resolve, reject) => {
      const tryOpen = (attempt: number) => {
        const code = randomCode()
        const peer = new Peer(PEER_PREFIX + code, { debug: 0 })
        this.peer = peer
        let opened = false
        peer.on('open', () => {
          opened = true
          this.code = code
          this.h.onStatus('')
          resolve(code)
        })
        peer.on('connection', (c) => this.handle(c))
        peer.on('disconnected', () => {
          this.h.onStatus('Reconectando con el servidor de salas…')
          setTimeout(() => {
            try {
              if (!peer.destroyed) peer.reconnect()
            } catch {
              /* nada */
            }
          }, 1000)
        })
        peer.on('error', (e: any) => {
          if (e?.type === 'unavailable-id' && attempt < 6) {
            peer.destroy()
            tryOpen(attempt + 1)
            return
          }
          if (!opened) reject(new Error(e?.type || 'error'))
        })
      }
      tryOpen(0)
    })
  }

  private freeSlot(): number {
    for (let i = 1; i < MAX_PLAYERS; i++) if (!this.clients.has(i)) return i
    for (let i = 1; i < MAX_PLAYERS; i++) {
      const c = this.clients.get(i)!
      if (!c.connected) {
        this.byToken.delete(c.token)
        this.clients.delete(i)
        return i
      }
    }
    return -1
  }

  private handle(conn: DataConnection) {
    let client: HClient | null = null
    conn.on('data', (raw) => {
      if (typeof raw !== 'string') return
      let m: any
      try {
        m = JSON.parse(raw)
      } catch {
        return
      }
      if (!m || typeof m !== 'object') return
      if (m.t === 'hi') {
        const token = String(m.token || '').slice(0, 64) || Math.random().toString(36).slice(2)
        const name = cleanName(m.name)
        let c = this.byToken.get(token) || null
        if (!c) {
          const slot = this.freeSlot()
          if (slot < 0) {
            sendRaw(conn, JSON.stringify({ t: 'full' }))
            setTimeout(() => conn.close(), 500)
            return
          }
          c = { slot, token, name, conn, connected: true }
          this.clients.set(slot, c)
          this.byToken.set(token, c)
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
          c.name = name
        }
        client = c
        sendRaw(conn, JSON.stringify({ t: 'welcome', slot: c.slot, code: this.code }))
        this.h.onJoin(c.slot, c.name)
        return
      }
      if (client && client.conn === conn) this.h.onMsg(client.slot, m)
    })
    const gone = () => {
      if (client && client.conn === conn) {
        client.connected = false
        client.conn = null
        this.h.onLeave(client.slot)
      }
    }
    conn.on('close', gone)
    conn.on('error', gone)
  }

  send(slot: number, data: string | ArrayBuffer) {
    const c = this.clients.get(slot)
    if (c && c.connected && c.conn) sendRaw(c.conn, data)
  }

  broadcast(data: string | ArrayBuffer) {
    for (const c of this.clients.values()) if (c.connected && c.conn) sendRaw(c.conn, data)
  }

  connectedCount(): number {
    let n = 0
    for (const c of this.clients.values()) if (c.connected) n++
    return n
  }
}

function sendRaw(conn: DataConnection, data: string | ArrayBuffer) {
  if (!conn.open) return
  try {
    conn.send(data)
  } catch {
    /* conexion caida */
  }
}

export function cleanName(s: any): string {
  const n = String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/#/g, '')
    .trim()
    .slice(0, 10)
  return n
}

// ------------------------------------------------------------------ cliente
export interface ClientHandlers {
  onWelcome(slot: number): void
  onMsg(m: any): void
  onBinary(b: ArrayBuffer): void
  onStatus(s: string): void
  onClosed(reason: string): void
}

export class Client {
  peer: Peer | null = null
  conn: DataConnection | null = null
  private h: ClientHandlers
  private code: string
  private token: string
  private name: string
  private welcomed = false
  private retries = 0
  private closedForGood = false

  constructor(code: string, token: string, name: string, h: ClientHandlers) {
    this.code = code
    this.token = token
    this.name = name
    this.h = h
  }

  start() {
    const peer = new Peer({ debug: 0 })
    this.peer = peer
    this.h.onStatus('Conectando…')
    peer.on('open', () => this.connect())
    peer.on('disconnected', () => {
      setTimeout(() => {
        try {
          if (!peer.destroyed) peer.reconnect()
        } catch {
          /* nada */
        }
      }, 1000)
    })
    peer.on('error', (e: any) => {
      if (e?.type === 'peer-unavailable') {
        if (this.welcomed) this.retry()
        else this.fail('No existe la sala ' + this.code + ' (o el que la creo cerro la pagina)')
        return
      }
      if (!this.welcomed && (e?.type === 'network' || e?.type === 'server-error' || e?.type === 'socket-error')) this.fail('Sin conexion con el servidor de salas')
    })
  }

  private connect() {
    const peer = this.peer!
    const conn = peer.connect(PEER_PREFIX + this.code, CONN_OPTS as any)
    this.conn = conn
    const timeout = setTimeout(() => {
      if (!conn.open) {
        try {
          conn.close()
        } catch {
          /* nada */
        }
        if (this.welcomed) this.retry()
        else this.fail('No se pudo conectar con la sala ' + this.code)
      }
    }, 15000)
    conn.on('open', () => {
      clearTimeout(timeout)
      this.retries = 0
      sendRaw(conn, JSON.stringify({ t: 'hi', token: this.token, name: this.name }))
    })
    conn.on('data', (raw) => {
      if (conn !== this.conn) return
      if (typeof raw === 'string') {
        let m: any
        try {
          m = JSON.parse(raw)
        } catch {
          return
        }
        if (m.t === 'welcome') {
          this.welcomed = true
          this.h.onStatus('')
          this.h.onWelcome(m.slot)
          return
        }
        if (m.t === 'full') {
          this.fail('La sala esta llena (100 jugadores)')
          return
        }
        this.h.onMsg(m)
      } else if (raw instanceof ArrayBuffer) this.h.onBinary(raw)
      else if (ArrayBuffer.isView(raw)) this.h.onBinary((raw as Uint8Array).slice().buffer)
    })
    const gone = () => {
      clearTimeout(timeout)
      if (conn !== this.conn || this.closedForGood) return
      if (this.welcomed) this.retry()
    }
    conn.on('close', gone)
    conn.on('error', gone)
  }

  private retry() {
    if (this.closedForGood) return
    this.retries++
    if (this.retries > 4) {
      this.fail('La sala se cerro (el que la creo se fue)')
      return
    }
    this.h.onStatus('Se corto la conexion, reconectando…')
    setTimeout(() => this.connect(), 1500)
  }

  private fail(reason: string) {
    if (this.closedForGood) return
    this.closedForGood = true
    this.h.onClosed(reason)
  }

  send(m: any) {
    if (this.conn) sendRaw(this.conn, JSON.stringify(m))
  }
}
