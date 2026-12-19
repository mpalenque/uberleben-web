// Sonido con Web Audio, imitando sound_play / sound_loop / sound_stop / sound_volume / sound_pan de GM6.
// Los WAV son los originales extraidos del .exe.
import { manifest } from './assets'

interface Snd {
  name: string
  buffer: AudioBuffer | null
  baseVolume: number // volumen del recurso (propiedad del sonido en el .gm6)
  volume: number // sound_volume()
  pan: number
  playing: { src: AudioBufferSourceNode; gain: GainNode; panner: StereoPannerNode }[]
}

let ctx: AudioContext | null = null
let master: GainNode | null = null
const snds: Record<string, Snd> = {}

/** GM6 manda el volumen (0..1) a DirectSound en una escala de atenuacion; usamos una curva en dB
 *  (0 -> -40 dB, 1 -> 0 dB) que suena parecida: 0.5 es muy bajo, igual que en el original. */
function gmGain(v: number): number {
  if (v <= 0) return 0
  return Math.pow(10, (v - 1) * 2)
}

export async function initAudio(onProgress: (done: number, total: number) => void) {
  ctx = new AudioContext()
  master = ctx.createGain()
  master.connect(ctx.destination)
  const entries = Object.entries(manifest.sounds)
  let done = 0
  await Promise.all(
    entries.map(async ([name, s]) => {
      const snd: Snd = { name, buffer: null, baseVolume: s.volume, volume: 1, pan: s.pan, playing: [] }
      snds[name] = snd
      try {
        const ab = await (await fetch('./assets/sounds/' + s.file)).arrayBuffer()
        snd.buffer = await ctx!.decodeAudioData(ab)
      } catch (e) {
        console.warn('sonido', name, e)
      }
      done++
      onProgress(done, entries.length)
    }),
  )
}

/** AudioContext compartido (lo usa la musica de la version online). */
export function audioContext(): AudioContext | null {
  return ctx
}

/** Salida general (respeta el volumen global): la usan los efectos sintetizados de fx.ts. */
export function audioOut(): AudioNode | null {
  return master
}

export function resumeAudio() {
  if (ctx && ctx.state !== 'running') ctx.resume()
}

function start(name: string, loop: boolean) {
  const s = snds[name]
  if (!ctx || !master || !s || !s.buffer) return
  if (!loop && s.playing.length >= 4) return
  const src = ctx.createBufferSource()
  src.buffer = s.buffer
  src.loop = loop
  const gain = ctx.createGain()
  gain.gain.value = gmGain(s.baseVolume) * gmGain(s.volume)
  const panner = ctx.createStereoPanner()
  panner.pan.value = s.pan
  src.connect(gain).connect(panner).connect(master)
  const entry = { src, gain, panner }
  s.playing.push(entry)
  src.onended = () => {
    const i = s.playing.indexOf(entry)
    if (i >= 0) s.playing.splice(i, 1)
  }
  src.start()
}

export function sound_play(name: string) {
  start(name, false)
}

export function sound_loop(name: string) {
  start(name, true)
}

export function sound_stop(name: string) {
  const s = snds[name]
  if (!s) return
  for (const p of s.playing.splice(0)) {
    try {
      p.src.stop()
    } catch {
      /* ya parado */
    }
  }
}

export function sound_stop_all() {
  for (const n of Object.keys(snds)) sound_stop(n)
}

export function sound_volume(name: string, v: number) {
  const s = snds[name]
  if (!s) return
  s.volume = v
  for (const p of s.playing) p.gain.gain.value = gmGain(s.baseVolume) * gmGain(v)
}

export function sound_pan(name: string, v: number) {
  const s = snds[name]
  if (!s) return
  s.pan = v
  for (const p of s.playing) p.panner.pan.value = v
}

/** sound_global_volume(gv): el menu muestra (gv*2-1)*100 %, asi que 0.5 = mudo y 1 = maximo. */
export function sound_global_volume(gv: number) {
  if (master) master.gain.value = Math.max(0, Math.min(1, gv * 2 - 1))
}
