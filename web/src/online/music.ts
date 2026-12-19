// Musica de la version online: un reproductor MIDI chiptune (Web Audio, sin samples).
// - Por defecto suena public/music/manuel.mid (si falla, un tema original compuesto en codigo).
// - El que crea la sala puede cargar un archivo .mid y se reproduce en todas las PCs de la sala.
import { audioContext } from '../audio'

export interface Note {
  t: number // segundos desde el inicio
  d: number // duracion en segundos
  p: number // nota MIDI
  v: number // 0..1
  w: 'square' | 'triangle' | 'sawtooth' | 'noise' | 'pulse'
}

export interface Song {
  name: string
  notes: Note[]
  length: number
}

// ------------------------------------------------------------------ lector de .mid (formato 0 y 1)
export function parseMidi(buf: ArrayBuffer, name = 'MIDI'): Song {
  const b = new Uint8Array(buf)
  let pos = 0
  const u32 = () => (b[pos++] << 24) | (b[pos++] << 16) | (b[pos++] << 8) | b[pos++]
  const u16 = () => (b[pos++] << 8) | b[pos++]
  const str4 = () => String.fromCharCode(b[pos++], b[pos++], b[pos++], b[pos++])
  const vlq = () => {
    let v = 0
    for (let i = 0; i < 4; i++) {
      const c = b[pos++]
      v = (v << 7) | (c & 0x7f)
      if (!(c & 0x80)) break
    }
    return v
  }
  if (str4() !== 'MThd') throw new Error('No es un archivo MIDI')
  const hlen = u32()
  const hstart = pos
  u16() // formato
  const ntracks = u16()
  const division = u16()
  pos = hstart + hlen
  if (division & 0x8000) throw new Error('MIDI con tiempo SMPTE no soportado')

  interface Ev { tick: number; kind: 'on' | 'off' | 'tempo' | 'prog'; ch: number; p: number; v: number }
  const evs: Ev[] = []
  for (let tr = 0; tr < ntracks && pos < b.length - 8; tr++) {
    const id = str4()
    const len = u32()
    const end = pos + len
    if (id !== 'MTrk') {
      pos = end
      continue
    }
    let tick = 0
    let status = 0
    while (pos < end) {
      tick += vlq()
      let st = b[pos]
      if (st & 0x80) pos++
      else st = status
      if (st === 0xff) {
        const type = b[pos++]
        const l = vlq()
        if (type === 0x51 && l === 3) evs.push({ tick, kind: 'tempo', ch: 0, p: (b[pos] << 16) | (b[pos + 1] << 8) | b[pos + 2], v: 0 })
        pos += l
        continue
      }
      if (st === 0xf0 || st === 0xf7) {
        pos += vlq()
        continue
      }
      status = st
      const hi = st & 0xf0, ch = st & 0x0f
      if (hi === 0x80 || hi === 0x90) {
        const p = b[pos++], v = b[pos++]
        evs.push({ tick, kind: hi === 0x90 && v > 0 ? 'on' : 'off', ch, p, v })
      } else if (hi === 0xc0) {
        evs.push({ tick, kind: 'prog', ch, p: b[pos++], v: 0 })
      } else if (hi === 0xd0) pos += 1
      else pos += 2
    }
    pos = end
  }
  evs.sort((a, c) => a.tick - c.tick || (a.kind === 'off' ? -1 : 0) - (c.kind === 'off' ? -1 : 0))

  // ticks -> segundos con el mapa de tempo
  let usPerBeat = 500000
  let lastTick = 0
  let sec = 0
  const prog = new Array(16).fill(0)
  const open = new Map<string, { t: number; v: number; w: Note['w'] }>()
  const notes: Note[] = []
  for (const e of evs) {
    sec += ((e.tick - lastTick) * usPerBeat) / 1e6 / division
    lastTick = e.tick
    if (e.kind === 'tempo') usPerBeat = e.p || 500000
    else if (e.kind === 'prog') prog[e.ch] = e.p
    else {
      const key = e.ch + ':' + e.p
      if (e.kind === 'on') {
        const prev = open.get(key)
        if (prev) notes.push({ t: prev.t, d: Math.max(0.03, sec - prev.t), p: e.p, v: prev.v, w: prev.w })
        open.set(key, { t: sec, v: e.v / 127, w: waveFor(e.ch, prog[e.ch]) })
      } else {
        const o = open.get(key)
        if (o) {
          open.delete(key)
          notes.push({ t: o.t, d: Math.max(0.03, sec - o.t), p: e.p, v: o.v, w: o.w })
        }
      }
    }
  }
  notes.sort((a, c) => a.t - c.t)
  const length = notes.reduce((m, n) => Math.max(m, n.t + n.d), 0) + 0.5
  if (!notes.length) throw new Error('El MIDI no tiene notas')
  return { name, notes, length }
}

function waveFor(ch: number, program: number): Note['w'] {
  if (ch === 9) return 'noise'
  if (program >= 32 && program < 40) return 'triangle' // bajos
  if (program >= 40 && program < 56) return 'sawtooth' // cuerdas
  if (program >= 24 && program < 32) return 'pulse' // guitarras
  return 'square'
}

// ------------------------------------------------------------------ tema original
// "Caida Libre": rock chiptune en La menor, 150 bpm. Compuesto para este port.
function originalSong(): Song {
  const bpm = 150
  const e = 60 / bpm / 2 // corchea
  const notes: Note[] = []
  const NN: Record<string, number> = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 }
  const midi = (s: string) => {
    const m = /^([A-G]#?)(\d)$/.exec(s)!
    return 12 * (Number(m[2]) + 1) + NN[m[1]]
  }
  const lead = [
    'E5:2 A5:2 G5:1 E5:1 D5:2', 'C5:2 D5:1 E5:1 F5:2 E5:2', 'D5:2 B4:1 D5:1 G5:3 F5:1', 'E5:6 R:2',
    'A4:1 C5:1 F5:2 E5:1 F5:1 G5:2', 'G5:1 A5:1 B5:2 A5:1 G5:1 D5:2', 'E5:2 C5:2 A4:2 B4:1 C5:1', 'A4:4 E5:2 G#5:2',
    'F5:2 A5:2 D6:2 C6:1 A5:1', 'B5:3 G5:1 D5:2 G5:2', 'E5:1 G5:1 C6:2 B5:1 C6:1 E6:2', 'A5:6 R:2',
    'D5:1 F5:1 A5:2 G5:1 F5:1 E5:2', 'E5:2 G#5:2 B5:2 D6:2', 'C6:2 B5:1 A5:1 E5:2 A5:2', 'G#5:4 B5:2 E6:2',
  ]
  // acordes por compas: raiz del bajo + tercera + quinta
  const chords: [string, string, string][] = [
    ['A2', 'C4', 'E4'], ['F2', 'A3', 'C4'], ['G2', 'B3', 'D4'], ['E2', 'G3', 'B3'],
    ['F2', 'A3', 'C4'], ['G2', 'B3', 'D4'], ['A2', 'C4', 'E4'], ['E2', 'G#3', 'B3'],
    ['D2', 'F3', 'A3'], ['G2', 'B3', 'D4'], ['C2', 'E3', 'G3'], ['A2', 'C4', 'E4'],
    ['D2', 'F3', 'A3'], ['E2', 'G#3', 'B3'], ['A2', 'C4', 'E4'], ['E2', 'G#3', 'B3'],
  ]
  const bar = 8 * e
  lead.forEach((line, i) => {
    let t = i * bar
    for (const tok of line.split(' ')) {
      const [n, len] = tok.split(':')
      const d = Number(len) * e
      if (n !== 'R') notes.push({ t, d: d * 0.9, p: midi(n), v: 0.55, w: 'square' })
      t += d
    }
    const [root, third, fifth] = chords[i]
    const r = midi(root)
    for (let k = 0; k < 8; k++) {
      // bajo en corcheas con octava
      notes.push({ t: i * bar + k * e, d: e * 0.8, p: k % 2 ? r + 12 : r, v: 0.8, w: 'triangle' })
      // acordes en contratiempo
      if (k % 2 === 1) for (const c of [third, fifth]) notes.push({ t: i * bar + k * e, d: e * 0.5, p: midi(c), v: 0.25, w: 'pulse' })
      // bateria: bombo 1 y 3 (+ un golpe extra), redoblante 2 y 4, platillo en corcheas
      if (k === 0 || k === 4 || k === 5) notes.push({ t: i * bar + k * e, d: 0.12, p: 36, v: 0.9, w: 'noise' })
      if (k === 2 || k === 6) notes.push({ t: i * bar + k * e, d: 0.15, p: 38, v: 0.7, w: 'noise' })
      notes.push({ t: i * bar + k * e, d: 0.04, p: 42, v: 0.25, w: 'noise' })
    }
  })
  notes.sort((a, c) => a.t - c.t)
  return { name: 'Caida Libre (tema original)', notes, length: 16 * bar }
}

// ------------------------------------------------------------------ reproductor
let out: GainNode | null = null
let noiseBuf: AudioBuffer | null = null
let pulseWave: PeriodicWave | null = null
let song: Song | null = null
let startAt = 0
let idx = 0
let timer = 0
let muted = false
let vol = 0.35
let voices = 0
export const music = { name: '', onChange: () => {} }

function setup(ctx: AudioContext) {
  if (out) return
  out = ctx.createGain()
  out.gain.value = muted ? 0 : vol
  out.connect(ctx.destination)
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
  const d = noiseBuf.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  // pulso al 25% (sonido "NES")
  const n = 32, re = new Float32Array(n), im = new Float32Array(n)
  for (let k = 1; k < n; k++) im[k] = ((2 / (k * Math.PI)) * Math.sin(k * Math.PI * 0.25)) * 1
  pulseWave = ctx.createPeriodicWave(re, im)
}

function playNote(ctx: AudioContext, n: Note, when: number) {
  if (voices > 28) return
  voices++
  const g = ctx.createGain()
  const end = when + n.d
  if (n.w === 'noise') {
    const src = ctx.createBufferSource()
    src.buffer = noiseBuf
    const f = ctx.createBiquadFilter()
    // bombo grave, redoblante medio, platillos agudos
    if (n.p === 35 || n.p === 36) {
      f.type = 'lowpass'
      f.frequency.value = 180
    } else if (n.p === 38 || n.p === 40 || n.p < 42) {
      f.type = 'bandpass'
      f.frequency.value = 1800
    } else {
      f.type = 'highpass'
      f.frequency.value = 7000
    }
    const amp = n.v * (n.p === 36 || n.p === 35 ? 1.6 : 0.6)
    g.gain.setValueAtTime(amp, when)
    g.gain.exponentialRampToValueAtTime(0.001, when + Math.min(0.25, Math.max(0.04, n.d)))
    src.connect(f).connect(g).connect(out!)
    src.start(when, Math.random() * 0.5)
    src.stop(when + 0.3)
    src.onended = () => voices--
    if (n.p === 36 || n.p === 35) {
      // golpe tonal del bombo
      const o = ctx.createOscillator()
      const og = ctx.createGain()
      o.frequency.setValueAtTime(150, when)
      o.frequency.exponentialRampToValueAtTime(45, when + 0.1)
      og.gain.setValueAtTime(n.v * 0.9, when)
      og.gain.exponentialRampToValueAtTime(0.001, when + 0.15)
      o.connect(og).connect(out!)
      o.start(when)
      o.stop(when + 0.16)
    }
    return
  }
  const o = ctx.createOscillator()
  if (n.w === 'pulse') o.setPeriodicWave(pulseWave!)
  else o.type = n.w
  o.frequency.value = 440 * Math.pow(2, (n.p - 69) / 12)
  const amp = n.v * (n.w === 'triangle' ? 0.5 : n.w === 'sawtooth' ? 0.12 : 0.16)
  g.gain.setValueAtTime(0, when)
  g.gain.linearRampToValueAtTime(amp, when + 0.008)
  g.gain.setValueAtTime(amp * 0.8, Math.max(when + 0.01, end - 0.03))
  g.gain.linearRampToValueAtTime(0, end)
  o.connect(g).connect(out!)
  o.start(when)
  o.stop(end + 0.01)
  o.onended = () => voices--
}

function schedule() {
  const ctx = audioContext()
  if (!ctx || !song) return
  const ahead = ctx.currentTime + 0.25
  for (;;) {
    if (idx >= song.notes.length) {
      // repetir
      startAt += song.length
      idx = 0
    }
    const n = song.notes[idx]
    const when = startAt + n.t
    if (when > ahead) break
    if (when >= ctx.currentTime - 0.05) playNote(ctx, n, Math.max(when, ctx.currentTime))
    idx++
  }
}

export function playSong(s: Song | null) {
  defaultToken++
  const ctx = audioContext()
  if (!ctx) return
  setup(ctx)
  song = s
  music.name = s ? s.name : ''
  music.onChange()
  idx = 0
  startAt = ctx.currentTime + 0.1
  if (!timer) timer = window.setInterval(schedule, 50)
}

// Tema por defecto: public/music/manuel.mid (cada PC lo baja del sitio, no viaja por la red).
// Si no se puede cargar, suena el tema original compuesto en codigo.
const DEFAULT_MIDI = 'music/manuel.mid'
let defaultSong: Promise<Song> | null = null
let defaultToken = 0

function loadDefault(): Promise<Song> {
  if (!defaultSong)
    defaultSong = fetch(DEFAULT_MIDI)
      .then((r) => {
        if (!r.ok) throw new Error('HTTP ' + r.status)
        return r.arrayBuffer()
      })
      .then((buf) => parseMidi(buf, 'Manuel'))
      .catch((e) => {
        console.warn('No se pudo cargar', DEFAULT_MIDI, e)
        return originalSong()
      })
  return defaultSong
}

export function playOriginal() {
  const token = ++defaultToken
  loadDefault().then((s) => {
    // si mientras cargaba ya se eligio otro tema, no pisarlo
    if (token === defaultToken) playSong(s)
  })
}

export function toggleMute(): boolean {
  muted = !muted
  if (out) out.gain.value = muted ? 0 : vol
  return muted
}

export function isMuted() {
  return muted
}

// bytes <-> base64 para mandar el .mid por la red
export function toB64(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return btoa(s)
}

export function fromB64(s: string): ArrayBuffer {
  const bin = atob(s)
  const b = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i)
  return b.buffer
}
