// FIESTA DEL PARACAIDAS: cuando alguien abre el paracaidas explota todo.
// Cohetes que suben desde el fondo del pozo, explosiones (peonia, anillo, sauce dorado, crossette,
// corazon, carita feliz, estroboscopicas), lluvia de confeti, brillitos alrededor del que se salvo,
// onda expansiva, flash, temblor de camara y sonidos chiptune sintetizados (sin samples).
// Todo vive en un solo objeto `Party` para que sea barato aunque haya 100 jugadores.
import { G, R, Inst, instance_create, firstOf, spr, game } from './engine'
import { spriteTex } from './gl'
import { random, type RGB } from './gm'
import { audioContext, audioOut } from './audio'

const W = 320
const H = 240
const MAX_SPARKS = 3600
const MAX_CONF = 800

const rnd = (a: number, b: number) => a + Math.random() * (b - a)
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)]

function hsl(h: number, s: number, l: number): RGB {
  h = ((h % 360) + 360) % 360
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  let r = 0, g = 0, b = 0
  if (h < 60) [r, g, b] = [c, x, 0]
  else if (h < 120) [r, g, b] = [x, c, 0]
  else if (h < 180) [r, g, b] = [0, c, x]
  else if (h < 240) [r, g, b] = [0, x, c]
  else if (h < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)]
}

const GOLD: RGB = [255, 200, 80]
const WHITE: RGB = [255, 255, 255]
const PINK: RGB = [255, 90, 170]
const vivid = () => hsl(random(360), 1, 0.6)

// ------------------------------------------------------------------ texturas pixel-art (se crean una vez)
let texDot: WebGLTexture | null = null
let texStar: WebGLTexture | null = null

function makeTex(size: number, alphaAt: (x: number, y: number) => number): WebGLTexture {
  const cv = document.createElement('canvas')
  cv.width = cv.height = size
  const c2 = cv.getContext('2d')!
  const img = c2.createImageData(size, size)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255
      img.data[i + 3] = Math.round(255 * Math.max(0, Math.min(1, alphaAt(x, y))))
    }
  c2.putImageData(img, 0, 0)
  return R.makeTexture(cv)
}

function ensureTextures() {
  if (texDot) return
  // bolita de 8x8: centro fuerte y borde suave (en pixeles grandes, bien retro)
  texDot = makeTex(8, (x, y) => {
    const d = Math.hypot(x - 3.5, y - 3.5)
    return d < 1.6 ? 1 : d < 2.9 ? 0.65 : d < 3.9 ? 0.22 : 0
  })
  // destello en cruz de 9x9
  texStar = makeTex(9, (x, y) => {
    const dx = Math.abs(x - 4), dy = Math.abs(y - 4)
    if (dx === 0 && dy === 0) return 1
    if (dx === 0 || dy === 0) return Math.max(0, 1 - (dx + dy) / 4.5)
    if (dx === 1 && dy === 1) return 0.45
    return 0
  })
}

// ------------------------------------------------------------------ sonido
let noiseBuf: AudioBuffer | null = null
let lastBoom = 0
let lastFanfare = -10

function sfxCtx(): [AudioContext, AudioNode] | null {
  const ctx = audioContext()
  const out = audioOut()
  if (!ctx || !out || ctx.state !== 'running') return null
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const d = noiseBuf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  return [ctx, out]
}

function noise(ctx: AudioContext, out: AudioNode, when: number, dur: number, type: BiquadFilterType, freq: number, amp: number, freqEnd?: number) {
  const src = ctx.createBufferSource()
  src.buffer = noiseBuf
  const f = ctx.createBiquadFilter()
  f.type = type
  f.frequency.setValueAtTime(freq, when)
  if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, when + dur)
  const g = ctx.createGain()
  g.gain.setValueAtTime(amp, when)
  g.gain.exponentialRampToValueAtTime(0.001, when + dur)
  src.connect(f).connect(g).connect(out)
  src.start(when, Math.random())
  src.stop(when + dur + 0.02)
}

function tone(ctx: AudioContext, out: AudioNode, when: number, dur: number, type: OscillatorType, f0: number, f1: number, amp: number) {
  const o = ctx.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(f0, when)
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, when + dur)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0, when)
  g.gain.linearRampToValueAtTime(amp, when + 0.01)
  g.gain.setValueAtTime(amp, Math.max(when + 0.011, when + dur - 0.05))
  g.gain.linearRampToValueAtTime(0, when + dur)
  o.connect(g).connect(out)
  o.start(when)
  o.stop(when + dur + 0.02)
}

/** Explosion: `dist` 0 (cerca) .. 1 (lejos). El sonido llega un poquito despues que la luz. */
function sfxBoom(dist: number, crackle: boolean) {
  const a = sfxCtx()
  if (!a) return
  const [ctx, out] = a
  const now = ctx.currentTime
  if (now - lastBoom < 0.07) return
  lastBoom = now
  const t = now + dist * 0.22
  const v = 0.75 - dist * 0.5
  noise(ctx, out, t, 0.9 + dist * 0.5, 'lowpass', 1600 - dist * 900, v, 120)
  tone(ctx, out, t, 0.28, 'sine', 120, 38, v * 0.9)
  if (crackle)
    for (let i = 0; i < 18; i++) noise(ctx, out, t + 0.25 + Math.random() * 0.9, 0.02, 'highpass', 4000 + Math.random() * 3000, 0.12 * v)
}

function sfxWhistle() {
  const a = sfxCtx()
  if (!a) return
  const [ctx, out] = a
  const t = ctx.currentTime
  const d = rnd(0.45, 0.8)
  tone(ctx, out, t, d, 'triangle', rnd(380, 520), rnd(1600, 2400), 0.035)
}

/** "Ta-ra-ta-TAAAN" chiptune al abrir el paracaidas. */
function sfxFanfare() {
  const a = sfxCtx()
  if (!a) return
  const [ctx, out] = a
  if (ctx.currentTime - lastFanfare < 2) return
  lastFanfare = ctx.currentTime
  const t = ctx.currentTime + 0.02
  const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12)
  const run = [67, 72, 76, 79, 84, 88]
  run.forEach((m, i) => tone(ctx, out, t + i * 0.065, 0.08, 'square', hz(m), hz(m), 0.07))
  const t2 = t + run.length * 0.065 + 0.03
  for (const m of [72, 76, 79, 84]) tone(ctx, out, t2, 0.75, 'square', hz(m), hz(m), 0.05)
  tone(ctx, out, t2, 0.75, 'triangle', hz(48), hz(48), 0.2)
  // arpegio brillante encima
  for (let i = 0; i < 10; i++) tone(ctx, out, t2 + 0.05 + i * 0.06, 0.05, 'square', hz(96 - (i % 4) * 5), hz(96 - (i % 4) * 5), 0.025)
  noise(ctx, out, t2, 0.6, 'highpass', 6000, 0.12) // platillo
}

// ------------------------------------------------------------------ particulas
interface Spark {
  x: number; y: number; z: number
  vx: number; vy: number; vz: number
  life: number; max: number
  c: RGB
  s: number // tamano
  g: number // gravedad (hacia el fondo del pozo)
  drag: number
  k: number // 0 normal, 1 estrobo, 2 deja estela, 3 se divide (crossette), 4 destello en cruz
}
interface Rocket {
  x: number; y: number; z: number
  vx: number; vy: number; vz: number
  boomZ: number
  delay: number
  c: RGB
  type: number
}
interface Conf {
  x: number; y: number; z: number
  vx: number; vy: number; vz: number
  c: RGB
  ph: number; dph: number
  ang: number; dang: number
  w: number; h: number
  life: number
}
interface Wave { x: number; y: number; z: number; r: number; dr: number; a: number; c: RGB }

const BURSTS = 9

export class Party extends Inst {
  static objName = 'party'
  sparks: Spark[] = []
  rockets: Rocket[] = []
  conf: Conf[] = []
  waves: Wave[] = []
  celebrants: Inst[] = []
  t = 0
  idle = 0
  flash = 0
  flashC: RGB = WHITE
  shake = 0
  nextRocket = 0
  nextSalvo = 140

  create() {
    this.depth = -900
    ensureTextures()
  }

  // -------------------------------------------------------------- emisores
  spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, c: RGB, life: number, s = 1.6, k = 0, g = 0.07, drag = 0.955) {
    if (this.sparks.length >= MAX_SPARKS) return
    this.sparks.push({ x, y, z, vx, vy, vz, life, max: life, c, s, g, drag, k })
  }

  /** direccion "arriba en pantalla" en el plano del piso (para dibujar corazones y caritas derechos) */
  private screenAxes(): [number, number, number, number] {
    const cam = game.instances.find((o: any) => typeof o.dd === 'number' && typeof o.xxx === 'number') as any
    const dd = cam ? cam.dd : -90
    const a = (dd * Math.PI) / 180
    // el ojo de la camara se corre (cos dd, -sin dd): la pantalla "mira" hacia el lado opuesto
    const ux = -Math.cos(a), uy = Math.sin(a)
    return [ux, uy, -uy, ux] // arriba (ux,uy), derecha (rx,ry)
  }

  burst(x: number, y: number, z: number, type: number, c1: RGB, c2: RGB, power = 1) {
    const dist = Math.min(1, -z / 1800)
    const sp = (a: number, b: number) => rnd(a, b) * power
    const sphere = (n: number, s0: number, s1: number, c: RGB | null, life: number, k = 0, size = 1.7, g = 0.07, drag = 0.955) => {
      for (let i = 0; i < n; i++) {
        const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u)
        const v = sp(s0, s1)
        this.spark(x, y, z, r * Math.cos(th) * v, r * Math.sin(th) * v, u * v, c ?? vivid(), life + rnd(-8, 8), size, k, g, drag)
      }
    }
    const [ux, uy, rx, ry] = this.screenAxes()
    const shape = (pts: [number, number][], scale: number, c: RGB, life: number) => {
      for (const [px, py] of pts) {
        const vx = (rx * px + ux * py) * scale, vy = (ry * px + uy * py) * scale
        this.spark(x, y, z, vx, vy, rnd(-0.15, 0.15), c, life, 2, 0, 0.015, 0.93)
      }
    }
    switch (type) {
      case 0: // peonia de un color + nucleo de otro
        sphere(90, 2.6, 4.2, c1, 55)
        sphere(30, 0.8, 1.8, c2, 45, 0, 1.4)
        break
      case 1: // crisantemo multicolor con estela
        sphere(110, 3, 4.6, null, 60, 2, 1.5)
        break
      case 2: { // anillo de frente a la camara + doble anillo
        const n = 56
        const tilt = rnd(-0.3, 0.3)
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2
          const v = 4 * power
          this.spark(x, y, z, Math.cos(a) * v, Math.sin(a) * v, Math.sin(a) * tilt * v, c1, 60, 2, 0, 0.03, 0.95)
          this.spark(x, y, z, Math.cos(a) * v * 0.55, Math.sin(a) * v * 0.55, 0, c2, 55, 1.4, 0, 0.03, 0.95)
        }
        break
      }
      case 3: // sauce dorado: chispas lentas que caen y dejan estela
        sphere(70, 2, 3.4, GOLD, 95, 2, 1.5, 0.12, 0.94)
        break
      case 4: // crossette: pocas bolas gordas que despues se parten en 4
        sphere(14, 2.8, 3.6, c1, 22, 3, 2.6, 0.04, 0.97)
        break
      case 5: { // corazon
        const pts: [number, number][] = []
        for (let i = 0; i < 70; i++) {
          const tt = (i / 70) * Math.PI * 2
          pts.push([16 * Math.pow(Math.sin(tt), 3), 13 * Math.cos(tt) - 5 * Math.cos(2 * tt) - 2 * Math.cos(3 * tt) - Math.cos(4 * tt)])
        }
        shape(pts, 0.24 * power, PINK, 70)
        sphere(25, 0.4, 1.2, WHITE, 40, 1, 1.2)
        break
      }
      case 6: { // carita feliz
        const pts: [number, number][] = []
        for (let i = 0; i < 48; i++) {
          const a = (i / 48) * Math.PI * 2
          pts.push([Math.cos(a) * 16, Math.sin(a) * 16])
        }
        for (let i = 0; i <= 14; i++) {
          const a = Math.PI * (1.15 + (i / 14) * 0.7)
          pts.push([Math.cos(a) * 9, Math.sin(a) * 9 - 1])
        }
        for (const ex of [-5.5, 5.5]) for (let i = 0; i < 4; i++) pts.push([ex + rnd(-0.6, 0.6), 5 + rnd(-0.6, 0.6)])
        shape(pts, 0.22 * power, [255, 230, 40], 70)
        break
      }
      case 7: // estroboscopica: chispas que titilan en blanco
        sphere(100, 1.5, 3.8, WHITE, 70, 1, 1.4, 0.05, 0.95)
        sphere(20, 2.5, 3.5, c1, 50)
        break
      case 8: // palmera: brazos gruesos con estela larga
        sphere(18, 3.5, 4.5, c1, 70, 2, 2.4, 0.09, 0.96)
        sphere(40, 1, 2, GOLD, 40, 1, 1.2)
        break
    }
    // destello central
    this.spark(x, y, z, 0, 0, 0, WHITE, 7, 5 * power, 4, 0, 1)
    if (z > -420) {
      this.flash = Math.max(this.flash, 0.14 * power)
      this.flashC = c1
      this.shake = Math.max(this.shake, 2.5 * power)
    }
    sfxBoom(dist, type === 3 || type === 7 || type === 1 || Math.random() < 0.3)
  }

  launch(delay = 0, close = false) {
    if (this.rockets.length > 40) return
    const type = Math.floor(random(BURSTS))
    this.rockets.push({
      x: rnd(30, W - 30), y: rnd(30, H - 30), z: rnd(-1900, -1300),
      vx: rnd(-0.6, 0.6), vy: rnd(-0.6, 0.6), vz: rnd(24, 31),
      boomZ: close ? rnd(-260, -110) : rnd(-950, -330),
      delay, c: vivid(), type,
    })
  }

  confetti(x: number, y: number, z: number, n: number, up: [number, number], spread = 3) {
    for (let i = 0; i < n && this.conf.length < MAX_CONF; i++)
      this.conf.push({
        x, y, z,
        vx: rnd(-spread, spread), vy: rnd(-spread, spread), vz: rnd(up[0], up[1]),
        c: Math.random() < 0.15 ? GOLD : hsl(random(360), 1, 0.58),
        ph: random(6.28), dph: rnd(0.15, 0.45),
        ang: random(6.28), dang: rnd(-0.12, 0.12),
        w: rnd(0.8, 1.5), h: rnd(0.45, 0.8),
        life: Math.floor(rnd(260, 420)),
      })
  }

  wave(x: number, y: number, z: number, c: RGB, dr = 6) {
    this.waves.push({ x, y, z, r: 4, dr, a: 1, c })
  }

  /** Arranque: alguien abrio el paracaidas. */
  celebrate(who: Inst, c: RGB) {
    const first = this.celebrants.length === 0
    if (!this.celebrants.includes(who)) this.celebrants.push(who)
    this.idle = 0
    const x = who.x, y = who.y
    if (first) {
      sfxFanfare()
      this.flash = 0.3
      this.flashC = WHITE
      this.shake = 7
      // gran explosion arcoiris entre la camara y el jugador
      this.burst(x, y, -150, 1, c, WHITE, 1)
      this.burst(Math.max(40, Math.min(280, x + rnd(-60, 60))), Math.max(40, Math.min(200, y + rnd(-50, 50))), -420, 5, PINK, WHITE, 1.2)
      this.confetti(x, y, -236, 260, [4, 13], 3.2)
      this.wave(x, y, -238, c, 6)
      this.wave(x, y, -238, WHITE, 3.5)
      for (let i = 0; i < 9; i++) this.launch(i * 6, i % 3 === 0)
    } else if (this.celebrants.length < 24) {
      this.burst(x, y, -200, Math.floor(random(BURSTS)), c, WHITE, 0.6)
      this.confetti(x, y, -236, 50, [3, 10], 2.5)
      this.wave(x, y, -238, c, 5)
    } else this.confetti(x, y, -236, 8, [3, 8], 2)
  }

  // -------------------------------------------------------------- paso
  step() {
    this.t++
    const drift = Math.max(-8, Math.min(25, G.speeds))
    const para = spr('spr_parachute')
    const alive = this.celebrants.filter((c) => !c.destroyed && c.sprite === para)
    if (alive.length) this.idle = 0
    else this.idle++
    const partying = this.idle < 60

    if (partying) {
      // cohetes: rafaga loca al principio, despues seguido y cada tanto una salva
      if (--this.nextRocket <= 0) {
        this.launch(0, Math.random() < 0.18)
        this.nextRocket = this.t < 90 ? 4 : Math.floor(rnd(7, 18))
      }
      if (--this.nextSalvo <= 0) {
        for (let i = 0; i < 6; i++) this.launch(i * 3, i === 2)
        this.nextSalvo = Math.floor(rnd(110, 170))
      }
      // lluvia de confeti desde arriba
      if (this.conf.length < MAX_CONF - 10) this.confetti(rnd(0, W), rnd(0, H), rnd(-130, -70), 3, [-1.5, -0.3], 0.6)
      // brillitos alrededor de cada uno que se salvo
      for (const p of alive.slice(0, 16)) {
        for (let i = 0; i < 2; i++) {
          const a = random(6.28), r = rnd(6, 16)
          this.spark(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, p.z + rnd(-4, 6), rnd(-0.2, 0.2), rnd(-0.2, 0.2), rnd(0.2, 1.2) - drift, Math.random() < 0.5 ? GOLD : hsl(this.t * 6 + random(60), 1, 0.7), 22, rnd(0.9, 1.6), 4, 0, 0.95)
        }
      }
    }

    // cohetes
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i]
      if (r.delay > 0) {
        if (--r.delay === 0) sfxWhistle()
        continue
      }
      r.vz -= 0.35
      r.x += r.vx
      r.y += r.vy
      r.z += r.vz + drift
      // estela
      this.spark(r.x + rnd(-0.5, 0.5), r.y + rnd(-0.5, 0.5), r.z, rnd(-0.3, 0.3), rnd(-0.3, 0.3), rnd(-1.5, -0.5), GOLD, 14, 1.1, 0, 0.05, 0.9)
      if (r.z >= r.boomZ || r.vz < 3) {
        this.burst(r.x, r.y, r.z, r.type, r.c, Math.random() < 0.5 ? WHITE : vivid(), r.z > -300 ? 0.85 : 1)
        this.rockets.splice(i, 1)
      }
    }

    // chispas
    const sp = this.sparks
    for (let i = sp.length - 1; i >= 0; i--) {
      const s = sp[i]
      s.vx *= s.drag
      s.vy *= s.drag
      s.vz = s.vz * s.drag - s.g
      s.x += s.vx
      s.y += s.vy
      s.z += s.vz + drift
      if (s.x < 1) { s.x = 1; s.vx = -s.vx * 0.4 }
      if (s.x > W - 1) { s.x = W - 1; s.vx = -s.vx * 0.4 }
      if (s.y < 1) { s.y = 1; s.vy = -s.vy * 0.4 }
      if (s.y > H - 1) { s.y = H - 1; s.vy = -s.vy * 0.4 }
      if (s.k === 2 && (this.t + i) % 2 === 0 && s.life > 6)
        this.spark(s.x, s.y, s.z, 0, 0, 0, s.c, 16, s.s * 0.7, 0, 0.04, 0.9)
      if (s.k === 3 && s.life === 1)
        for (let j = 0; j < 5; j++) {
          const a = (j / 5) * Math.PI * 2 + random(1)
          this.spark(s.x, s.y, s.z, Math.cos(a) * 2.4, Math.sin(a) * 2.4, rnd(-1, 1), j % 2 ? WHITE : s.c, 34, 1.4, 1, 0.06, 0.95)
        }
      if (--s.life <= 0 || s.z > -25 || s.z < -3200) {
        sp[i] = sp[sp.length - 1]
        sp.pop()
      }
    }

    // confeti: sube con el cañonazo, frena y despues cae flotando
    const cf = this.conf
    for (let i = cf.length - 1; i >= 0; i--) {
      const c = cf[i]
      c.vx *= 0.94
      c.vy *= 0.94
      c.vz = Math.max(-1.6, c.vz * 0.95 - 0.22)
      c.ph += c.dph
      c.ang += c.dang
      c.x += c.vx + Math.sin(c.ph * 0.5) * 0.35
      c.y += c.vy + Math.cos(c.ph * 0.4) * 0.35
      c.z += c.vz
      if (c.x < 0 || c.x > W) c.vx = -c.vx
      if (--c.life <= 0 || c.z > -40 || c.z < -2000) {
        cf[i] = cf[cf.length - 1]
        cf.pop()
      }
    }

    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i]
      w.r += w.dr
      w.dr *= 0.93
      w.a -= 0.05
      w.z += drift * 0.2
      if (w.a <= 0) this.waves.splice(i, 1)
    }

    this.flash *= 0.85
    this.shake *= 0.88
    R.shake = this.shake

    if (!partying && !sp.length && !cf.length && !this.rockets.length) this.instance_destroy()
  }

  // -------------------------------------------------------------- dibujo
  draw() {
    R.transformIdentity()
    const gl = R.gl

    // confeti (opaco, con niebla normal)
    R.alpha = 1
    for (const c of this.conf) {
      const fl = Math.cos(c.ph)
      const hw = c.w * Math.max(0.15, Math.abs(fl)), hh = c.h
      const ca = Math.cos(c.ang), sa = Math.sin(c.ang)
      const shade = fl > 0 ? 1 : 0.62
      R.color = [c.c[0] * shade, c.c[1] * shade, c.c[2] * shade]
      const ax = ca * hw, ay = sa * hw, bx = -sa * hh, by = ca * hh
      R.quad(null, [
        [c.x - ax - bx, c.y - ay - by, c.z, 0, 0],
        [c.x + ax - bx, c.y + ay - by, c.z, 1, 0],
        [c.x + ax + bx, c.y + ay + by, c.z, 1, 1],
        [c.x - ax + bx, c.y - ay + by, c.z, 0, 1],
      ])
    }

    // luces: sin escribir profundidad (no se tapan entre ellas); la niebla normal las funde con el fondo a lo lejos
    R.flush()
    gl.depthMask(false)

    const ring = spriteTex(spr('ring'), 0)
    for (const w of this.waves) {
      R.color = w.c
      R.alpha = Math.max(0, w.a) * 0.7
      R.drawFloor(w.x - w.r, w.y - w.r, w.z, w.x + w.r, w.y + w.r, w.z, ring, 1, 1)
    }

    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i]
      const f = s.life / s.max
      let a = f < 0.45 ? f / 0.45 : 1
      let c = s.c
      if (s.k === 1) {
        if ((this.t + i) % 5 < 2) continue
        if ((this.t + i) % 5 === 2) c = WHITE
      }
      if (f < 0.3 && (this.t + i) % 3 === 0) a *= 0.4 // titilan al apagarse
      const sz = s.s * 0.6 * (1 + -s.z / 450)
      R.color = c
      R.alpha = a
      R.drawFloor(s.x - sz, s.y - sz, s.z, s.x + sz, s.y + sz, s.z, s.k === 4 ? texStar : texDot, 1, 1)
    }

    // cohetes: punta brillante
    for (const r of this.rockets) {
      if (r.delay > 0) continue
      const sz = 1.2 * (1 + -r.z / 450)
      R.color = WHITE
      R.alpha = 1
      R.drawFloor(r.x - sz, r.y - sz, r.z, r.x + sz, r.y + sz, r.z, texStar, 1, 1)
    }

    if (this.flash > 0.01) {
      R.setBlendAdd(true)
      R.color = this.flashC
      R.alpha = Math.min(0.35, this.flash)
      R.drawFloor(0, 0, -4, W, H, -4, null, 1, 1)
      R.setBlendAdd(false)
    }

    R.flush()
    gl.depthMask(true)
    R.alpha = 1
    R.color = WHITE
  }
}

/** Llamalo cuando alguien abre el paracaidas. */
export function celebrate(who: Inst, color: RGB) {
  let p = firstOf<Party>(Party)
  if (!p) p = instance_create(0, 0, Party)
  p.celebrate(who, color)
}
