// Uberleben ONLINE: cada jugador juega desde su PC.
// - El "director" corre en el navegador de quien crea la sala: decide los huecos, anillos, eventos,
//   velocidad, giro y rondas, y los transmite como "ticks" (40 por segundo).
// - Cada navegador (incluido el del creador) aplica los mismos ticks, simula su propio jugador con la
//   logica original (movimiento, choques, anillos) y muestra a los demas interpolados.
import { G, R, Inst, game, instance_create, instancesOf, firstOf, spr } from '../engine'
import { spriteTex, projectToScreen } from '../gl'
import { sprites } from '../assets'
import { c_white, c_black, random, dice, round, mid_value, lengthdir_x, lengthdir_y, merge_color, point_distance, point_direction, gmstring, type RGB } from '../gm'
import { sound_play, sound_loop, sound_stop_all, sound_volume, sound_pan } from '../audio'
import { vk, ord, keyboard_check, joystick_xpos, joystick_ypos } from '../input'
import { Coin, Air, Blood, Fadein, Camera, type Dir } from '../objects'
import { LHoles, LTinyhole, LPlayer, Confetti, L, HOLE_SETS, FRAME_SETS } from '../locura/lobjects'
import { playerColor, hsl } from '../locura/colors'

export const MAX_PLAYERS = 100
const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)]

// ------------------------------------------------------------------ protocolo
export interface HoleP {
  k: 'h' | 'f' | 'l'
  sp: string
  im: number
  mo: number
  ro: number
  rs: number
  sc: number
  am: number
  ph: number
  ti: RGB
  z?: number
  zp?: number
  t?: number
}
export interface CoinP {
  id: number
  x: number
  y: number
  im: number
  an: number
  z?: number
}
export interface RoundP {
  n: number
  lo: number // nivel LOCURA
  bl: number // sangre
  fi: number // peleas
  hue: number
  mu?: number // tema de musica de la ronda (-1 = tema original)
}
export interface WParams {
  fogT?: number
  gT?: number
  hs?: number
  cf?: number
  bg?: RGB
}
export interface Tick {
  t: 'tk'
  n: number
  s: number // global.speeds
  d: number // angulo de camara
  tm: number // tiempo de la ronda (ticks con alguien vivo)
  al: number // vivos
  to: number // participantes
  rnd?: RoundP
  h?: HoleP[]
  c?: CoinP[]
  cg?: number[]
  w?: WParams
  b?: string
  th?: 1
  res?: string
}
export interface Sync {
  t: 'sync'
  n: number
  rnd: RoundP
  s: number
  d: number
  tm: number
  al: number
  to: number
  hue: number
  w: WParams
  holes: HoleP[]
  coins: CoinP[]
  res: string
}
/** Reporte del propio jugador (cliente -> director) */
export interface Report {
  t: 'p'
  r: number
  x: number
  y: number
  z: number
  s: number
  f: number
  fl: number
  st: number
  pt: number // puntos de la ronda
}

export const PSPR = ['spr_guy', 'spr_hit', 'spr_punch', 'spr_hurt', 'spr_hurtnoblood', 'spr_parachute', 'spr_land', 'spr_explosion']
export const FL_DEAD = 1, FL_VIS = 2, FL_LANDED = 8, FL_INV = 16, FL_WIN = 32

// ------------------------------------------------------------------ estado de la vista local
export const W = {
  slot: -1,
  name: '',
  code: '',
  isHost: false,
  round: 0,
  locura: 1,
  tm: 0,
  alive: 0,
  total: 0,
  hue: 0,
  hs: 0.35,
  fogT: 3000,
  gT: 1,
  cf: 1,
  bg: [0, 128, 192] as RGB,
  banner: '',
  bannerT: 0,
  results: '',
  names: new Map<number, string>(),
  me: null as NetPlayer | null,
  remotes: new Map<number, RemotePlayer>(),
  lastTime: '',
  bestTime: '',
  status: '',
  ticks: 0,
  /** ranking de la sala: [slot, puntos] ordenado */
  board: [] as [number, number][],
  /** se llama al empezar cada ronda (para cambiar la musica) */
  onRound: (_r: RoundP) => {},
  /** envia un mensaje al director (por red, o directo si somos el creador) */
  send: (_m: any) => {},
}

function fmtTime(tm: number): string {
  // el HUD original suma 2 por frame (t+=1 al principio y al final del draw)
  const total = tm * 2
  const t = total % 40
  const secs = Math.floor(total / 40) % 60
  const mins = Math.floor(total / 2400)
  return gmstring(mins) + ':' + gmstring(secs) + ':' + gmstring(round(t * 1.5))
}

const BEST_KEY = 'uberleben.online.best'
try {
  W.bestTime = localStorage.getItem(BEST_KEY) || ''
} catch {
  /* nada */
}
let bestTm = Number((W.bestTime.split('|')[1]) || 0)

// ------------------------------------------------------------------ objetos de la vista
export class NetHoles extends LHoles {
  static objName = 'holes'
  synced = false
  onAlarm(i: number) {
    const before = game.instances.length
    super.onAlarm(i)
    if (this.synced) {
      for (const o of game.instances.slice(before)) {
        if (o instanceof LTinyhole) {
          o.z = this.z
          o.zprev = o.z
        }
      }
    }
  }
}

export class NetCoin extends Coin {
  static objName = 'coin'
  nid = 0
  netGone = false
  onDestroy() {
    // destruida por el propio jugador al agarrarla (no por salir de pantalla ni por aviso del director)
    if (!this.netGone && this.z > -260 && this.z < -220) W.send({ t: 'coin', id: this.nid })
  }
}

export class ViewCamera extends Camera {
  static objName = 'camera'
  fogEnd = 3000
  fov = 45
  create() {
    R.d3dStart()
  }
  roomStart() {}
  onAlarm() {}
  keyPress() {}
  step() {
    W.hue += W.hs
    this.fogEnd = mid_value(this.fogEnd, W.fogT, 0.05)
    L.giant = mid_value(L.giant, W.gT, 0.08)
    if (this.flashy > 0) this.flashy--
    if (W.bannerT > 0) W.bannerT--
    if (W.locura) for (let k = 0; k < W.cf; k++) instance_create(random(320), random(240), Confetti)
    else instance_create(random(320), random(240), Air)
  }
  draw() {
    // la camara sigue a tu jugador; si moriste, al promedio de los que siguen vivos
    let tx = 160, ty = 120, follow = false
    const me = W.me
    if (me && me.dead === 0) {
      tx = me.x
      ty = me.y
      follow = true
    } else {
      let n = 0, sx = 0, sy = 0
      for (const r of W.remotes.values())
        if (r.alive) {
          sx += r.x
          sy += r.y
          n++
        }
      if (n) {
        tx = sx / n
        ty = sy / n
        follow = true
      }
    }
    this.xxx = mid_value(this.xxx, tx, follow ? 0.2 : 0.01)
    this.yyy = mid_value(this.yyy, ty, follow ? 0.2 : 0.01)

    // si estas muerto, la camara se abre para ver a todos
    let want = 45
    if (!(me && me.dead === 0)) {
      let need = 0
      for (const r of W.remotes.values())
        if (r.alive) need = Math.max(need, (Math.abs(r.y - this.yyy) + 22) / 240, (Math.abs(r.x - this.xxx) + 22) / 320)
      want = Math.min(62, Math.max(45, (2 * Math.atan(need) * 180) / Math.PI))
    }
    this.fov = mid_value(this.fov, want, 0.06)
    R.fov = this.fov

    const fog = W.locura ? hsl(W.hue, 0.75, 0.42) : W.bg
    game.background_color = fog
    R.setFog(true, fog, 0, this.fogEnd)
    R.setProjection(
      this.xxx + lengthdir_x(5, this.dd), this.yyy + lengthdir_y(5, this.dd) + 1, 0,
      this.xxx, this.yyy, -3000,
      0, 0, 1,
    )
    R.color = W.locura ? hsl(W.hue + 180, 0.7, 0.88) : c_white
    R.drawBlock(0, 0, 100, 320, 240, -3000, spriteTex(spr('spr_block'), 0), 1, 1)
    R.color = c_white
    if (this.flashy > 0) {
      R.setBlendAdd(true)
      R.alpha = this.flashy / 3
      R.drawFloor(0, 0, -4, 320, 240, -4, spriteTex(spr('spr_block'), 0), 1, 1)
      R.alpha = 1
      R.setBlendAdd(false)
    }
  }
}

/** Tu jugador: logica original completa, entrada por teclado (flechas o WASD) o joystick. */
export class NetPlayer extends LPlayer {
  static objName = 'player'
  invuln = 0
  name = ''
  /** puntos de la ronda: 10 por segundo vivo, anillo 50, anillo del hueco 150, golpe 25, aterrizar 1000 */
  pts = 0
  private ptAcc = 0
  private lastStr = 0
  private landedScored = false
  private reported = false

  private score() {
    if (this.str > this.lastStr) {
      this.pts += (this.str - this.lastStr) * 50
      this.lastStr = this.str
    }
    if (this.dead === 0) {
      if (++this.ptAcc >= 4) {
        this.ptAcc = 0
        this.pts += 1
      }
    }
    if (!this.landedScored && this.sprite === spr('spr_land')) {
      this.landedScored = true
      this.pts += 1000
      sound_play('s_got')
    }
  }

  inputDir(d: Dir): boolean {
    const k: Record<Dir, [string, string]> = {
      left: [vk.left, ord('A')],
      right: [vk.right, ord('D')],
      up: [vk.up, ord('W')],
      down: [vk.down, ord('S')],
    }
    if (keyboard_check(k[d][0]) || keyboard_check(k[d][1])) return true
    const jx = joystick_xpos(1), jy = joystick_ypos(1)
    if (d === 'left') return jx < -0.5
    if (d === 'right') return jx > 0.5
    if (d === 'up') return jy < -0.5
    return jy > 0.5
  }

  protected die() {
    if (this.invuln > 0) return
    super.die()
  }

  collisions() {
    return super.collisions().map(([C, h]) => [
      C,
      (o: any) => {
        if (this.invuln > 0 && C === LHoles && o.sprite !== spr('spr_landing')) return
        const s = G.speeds // la velocidad la decide el director
        h(o)
        G.speeds = s
      },
    ]) as any
  }

  step() {
    if (this.invuln > 0) this.invuln--
    this.score()
    super.step()
    // golpes a jugadores remotos (el original solo veia jugadores locales)
    // misma condicion que el original (precedencia GML: left or right or up or (down and fight))
    if (this.dead === 0 && (this.left === 1 || this.right === 1 || this.up === 1 || (this.down === 1 && G.fight === 1))) {
      for (const r of W.remotes.values()) {
        if (!r.alive || Math.abs(r.z - this.z) > 1) continue
        const dist = point_distance(r.x, r.y, this.x, this.y)
        if (dist < 10) {
          this.image_single = 0
          this.image_single = -1
          if (this.win === 0) this.sprite = spr('spr_punch')
          sound_play(['s_punch', 's_punch2', 's_punch3'][dice(2)])
          this.pts += 25
          W.send({ t: 'punch', v: r.slot, dir: point_direction(r.x, r.y, this.x, this.y) - 180, pow: 12 - dist + this.str })
        }
      }
    }
    if (this.dead === 1 && !this.reported) {
      this.reported = true
      W.lastTime = fmtTime(W.tm)
      if (W.tm > bestTm) {
        bestTm = W.tm
        W.bestTime = W.lastTime + '|' + bestTm
        try {
          localStorage.setItem(BEST_KEY, W.bestTime)
        } catch {
          /* nada */
        }
      }
    }
  }

  /** Te pego alguien (llega por red) */
  receiveHit(dir: number, pow: number) {
    if (this.dead !== 0) return
    this.image_single = 0
    this.image_single = -1
    this.sprite = spr('spr_hit')
    if (this.win === 1) {
      this.fall = 1
      this.win = 0
    }
    sound_play(['s_punch', 's_punch2', 's_punch3'][dice(2)])
    this.motion_add(dir, pow)
  }

  draw() {
    if (this.invuln > 0 && Math.floor(this.invuln / 3) % 2 === 0) return
    super.draw()
  }

  report(): Report {
    const sp = this.sprite!
    let fl = 0
    if (this.dead) fl |= FL_DEAD
    if (this.visible) fl |= FL_VIS
    if (sp === spr('spr_land')) fl |= FL_LANDED
    if (this.invuln > 0) fl |= FL_INV
    if (this.win) fl |= FL_WIN
    return {
      t: 'p', r: W.round,
      x: Math.round(this.x * 8) / 8, y: Math.round(this.y * 8) / 8, z: Math.round(this.z),
      s: Math.max(0, PSPR.indexOf(sp.name)), f: Math.floor(this.image_index) % sp.n, fl, st: this.str, pt: this.pts,
    }
  }
}

interface Sample {
  time: number
  x: number
  y: number
  z: number
  s: number
  f: number
  fl: number
}

/** Otro jugador: se dibuja con su ultimo estado recibido, interpolado. */
export class RemotePlayer extends Inst {
  static objName = 'remote'
  slot = 0
  color: RGB = c_white
  samples: Sample[] = []
  alive = true
  fl = 0
  frame = 0
  lastHeard = 0

  create() {
    this.depth = -1
    this.sprite = spr('spr_guy')
    this.image_speed = 0
  }

  push(s: Sample) {
    const wasDead = this.samples.length > 0 && (this.samples[this.samples.length - 1].fl & FL_DEAD) !== 0
    this.samples.push(s)
    if (this.samples.length > 12) this.samples.shift()
    this.lastHeard = s.time
    if (!wasDead && s.fl & FL_DEAD && this.samples.length > 1) {
      if (G.bloodon === 1) for (let i = 0; i < 40; i++) instance_create(s.x, s.y, Blood).z = s.z
      if (W.total <= 8) sound_play('s_hit')
    }
  }

  step() {
    const rt = performance.now() - 110
    const ss = this.samples
    if (!ss.length) return
    let a = ss[0], b = ss[0]
    for (let i = 0; i < ss.length; i++) {
      if (ss[i].time <= rt) a = ss[i]
      if (ss[i].time >= rt) {
        b = ss[i]
        break
      }
      b = ss[i]
    }
    const span = b.time - a.time
    const k = span > 0 ? Math.max(0, Math.min(1, (rt - a.time) / span)) : 1
    const big = Math.abs(b.x - a.x) > 40 || Math.abs(b.y - a.y) > 40
    this.x = big ? b.x : a.x + (b.x - a.x) * k
    this.y = big ? b.y : a.y + (b.y - a.y) * k
    this.z = Math.abs(b.z - a.z) > 200 ? b.z : a.z + (b.z - a.z) * k
    const cur = k < 0.5 ? a : b
    this.sprite = sprites[PSPR[cur.s]] || spr('spr_guy')
    this.frame = cur.f
    this.fl = cur.fl
    this.alive = (cur.fl & FL_DEAD) === 0
    this.visible = true
  }

  draw() {
    if ((this.fl & FL_VIS) === 0) return
    if (this.fl & FL_INV && Math.floor(W.ticks / 3) % 2 === 0) return
    const cam = firstOf<Camera>(Camera)
    if (!cam) return
    R.transformIdentity()
    R.transformAddScaling(L.giant, L.giant, 1)
    R.transformAddRotationZ(cam.dd + 90)
    R.transformAddTranslation(this.x, this.y, this.z)
    R.color = this.color
    const sp = this.sprite!
    R.drawFloor(-sp.ox, -sp.oy, 0, sp.w - sp.ox, sp.h - sp.oy, 0, spriteTex(sp, this.frame), 1, 1)
    R.color = c_white
    R.transformIdentity()
  }
}

// ------------------------------------------------------------------ HUD
export class Hud extends Inst {
  static objName = 'hud'
  create() {
    this.depth = -3000
  }

  private shadow(x: number, y: number, s: string, col: RGB, scale = 1) {
    R.drawText(x + 1, y + 1, s, c_black, c_black, c_black, c_black, 1, scale)
    R.drawText(x, y, s, col, col, col, col, 1, scale)
  }

  draw() {
    const labels: [number, number, string, RGB][] = []
    const lab = (x: number, y: number, z: number, slot: number, col: RGB) => {
      const [sx, sy, ok] = projectToScreen(R, x, y, z)
      if (ok) labels.push([sx, sy - 34 - 18 * (L.giant - 1), W.names.get(slot) || '#' + (slot + 1), col])
    }
    for (const r of W.remotes.values()) if (r.alive && r.fl & FL_VIS) lab(r.x, r.y, r.z, r.slot, r.color)
    const me = W.me
    if (me && me.dead === 0) lab(me.x, me.y, me.z, W.slot, me.color)

    R.setOrtho(0, 0, 640, 480)
    R.setFont('font0')
    R.halign = 1
    for (const [x, y, s, c] of labels) this.shadow(Math.round(x), Math.round(y), s, c)

    const col: RGB = W.locura ? c_white : c_black
    R.halign = 0
    this.shadow(2, 2, fmtTime(W.tm) + '#' + (W.lastTime || '0:0:0'), col)
    R.halign = 2
    this.shadow(636, 2, 'SALA ' + W.code + '#VIVOS ' + W.alive + '/' + W.total, col)
    if (me) this.shadow(636, 34, 'PUNTOS ' + me.pts, [255, 220, 0])

    if (W.bannerT > 0) {
      R.setFont('font1')
      R.halign = 1
      const h = (W.ticks * 12) % 360
      const a = Math.min(1, W.bannerT / 20)
      R.drawText(322, 152, W.banner, c_black, c_black, c_black, c_black, a)
      R.drawText(320, 150, W.banner, hsl(h, 1, 0.6), hsl(h + 60, 1, 0.6), hsl(h + 180, 1, 0.5), hsl(h + 120, 1, 0.5), a)
    }

    R.setFont('font0')
    R.halign = 1
    if (W.alive === 0 && W.results) {
      R.setFont('font1')
      const h = (W.ticks * 8) % 360
      R.drawText(322, 182, W.results, c_black, c_black, c_black, c_black, 1)
      R.drawText(320, 180, W.results, hsl(h, 1, 0.65), hsl(h, 1, 0.65), hsl(h + 90, 1, 0.5), hsl(h + 90, 1, 0.5), 1)
      R.setFont('font0')
      this.shadow(320, 230, 'Nueva ronda en un momento...', c_white)
      const top = W.board.slice(0, 5)
      if (top.length) {
        this.shadow(320, 270, 'RANKING DE LA SALA', [255, 220, 0])
        top.forEach(([slot, pts], i) => this.shadow(320, 290 + i * 16, i + 1 + '. ' + (W.names.get(slot) || '#' + (slot + 1)) + '  ' + pts, playerColor(slot)))
      }
    } else if (!me) {
      this.shadow(320, 440, 'Entrando a la sala...', c_white)
    } else if (me.dead !== 0 && me.sprite !== spr('spr_land')) {
      this.shadow(320, 440, 'Te diste un golpe! Mira a los demas o chatea (Enter)', c_white)
    } else if (me.invuln > 0) {
      this.shadow(320, 440, 'Apareciste! Esquiva las paredes (flechas o WASD)', c_white)
    }
    if (W.status) this.shadow(320, 460, W.status, [255, 120, 120])
    if (W.bestTime) {
      R.halign = 0
      this.shadow(2, 34, 'Mejor: ' + W.bestTime.split('|')[0], col)
    }
    R.halign = 0
    R.color = c_white
  }
}

// ------------------------------------------------------------------ aplicar ticks / sincronizar
function spawnPos(slot: number): [number, number] {
  if (slot < 7) return [130 + 10 * slot, 120]
  const k = slot - 7
  return [106 + (k % 10) * 12, 78 + Math.floor(k / 10) * 10]
}

export function spawnMe(late: boolean) {
  if (W.slot < 0) return
  const [x, y] = late ? [140 + random(40), 100 + random(40)] : spawnPos(W.slot)
  const me = instance_create(x, y, NetPlayer)
  me.slot = W.slot
  me.color = playerColor(W.slot)
  me.name = W.name
  if (late) me.invuln = 80
  W.me = me
}

export function resetRound(rnd: RoundP, spawn: 'start' | 'late' | 'none') {
  sound_stop_all()
  sound_loop('s_fall')
  game.instances = []
  W.remotes.clear()
  W.me = null
  W.round = rnd.n
  W.locura = rnd.lo
  G.bloodon = rnd.bl
  G.fight = rnd.fi
  G.d = 0
  G.replay = 0
  G.spin = 0
  W.tm = 0
  W.results = ''
  W.bannerT = 0
  W.hue = rnd.hue
  W.hs = 0.35
  W.fogT = 3000
  W.gT = 1
  W.cf = 1
  W.bg = [0, 128, 192]
  L.giant = 1
  L.giantTarget = 1
  L.locura = false
  instance_create(0, 0, ViewCamera)
  instance_create(0, 0, Fadein)
  instance_create(0, 32, Hud)
  if (spawn !== 'none') spawnMe(spawn === 'late')
  W.onRound(rnd)
}

function spawnHole(p: HoleP): NetHoles {
  const h = instance_create(0, 0, NetHoles)
  h.sprite = spr(p.sp)
  h.image_single = p.im
  h.mode = p.mo
  h.rot = p.ro
  h.rotSpeed = p.rs
  h.scale = p.sc
  h.amp = p.am
  h.phase = p.ph
  h.tint = p.ti
  h.offx = h.offy = 0
  if (p.z !== undefined) {
    h.z = p.z
    h.zprev = p.zp ?? p.z
    h.t = p.t ?? 0
    h.synced = true
  }
  h.update()
  return h
}

function spawnCoin(p: CoinP) {
  const c = instance_create(p.x, p.y, NetCoin)
  c.nid = p.id
  c.image_single = p.im
  c.image_angle = p.an
  if (p.z !== undefined) c.z = p.z
}

function applyParams(w: WParams) {
  if (w.fogT !== undefined) W.fogT = w.fogT
  if (w.gT !== undefined) W.gT = w.gT
  if (w.hs !== undefined) W.hs = w.hs
  if (w.cf !== undefined) W.cf = w.cf
  if (w.bg) W.bg = w.bg
}

export function applyTick(t: Tick) {
  if (t.rnd) resetRound(t.rnd, 'start')
  G.speeds = t.s
  const cam = firstOf<ViewCamera>(ViewCamera)
  if (cam) cam.dd = t.d
  W.tm = t.tm
  W.alive = t.al
  W.total = t.to
  W.ticks++
  if (t.h) for (const p of t.h) spawnHole(p)
  if (t.c) for (const p of t.c) spawnCoin(p)
  if (t.cg)
    for (const c of instancesOf<NetCoin>(NetCoin))
      if (t.cg.includes(c.nid)) {
        c.netGone = true
        c.instance_destroy()
      }
  if (t.w) applyParams(t.w)
  if (t.b) {
    W.banner = t.b
    W.bannerT = 100
    sound_play('s_got')
    sound_play('s_beep')
  }
  if (t.th) {
    const s = dice(1) === 0 ? 's_thunder' : 's_thunder2'
    sound_volume(s, 0.7 + random(0.3))
    sound_pan(s, -1 + random(2))
    sound_play(s)
    if (cam) cam.flashy = 3
  }
  if (t.res !== undefined) W.results = t.res
}

export function applySync(s: Sync) {
  resetRound(s.rnd, s.al === 0 && s.res ? 'none' : 'late')
  G.speeds = s.s
  const cam = firstOf<ViewCamera>(ViewCamera)
  if (cam) cam.dd = s.d
  W.tm = s.tm
  W.alive = s.al
  W.total = s.to
  W.hue = s.hue
  W.results = s.res
  applyParams(s.w)
  if (cam) cam.fogEnd = W.fogT
  L.giant = W.gT
  for (const h of s.holes) spawnHole(h)
  for (const c of s.coins) spawnCoin(c)
}

/** Estado de los otros jugadores: Int16 x6 por jugador [slot|fl<<8, x*8, y*8, z, s<<8|f, str] */
export function applyPlayers(buf: ArrayBuffer) {
  const a = new Int16Array(buf)
  const now = performance.now()
  const seen = new Set<number>()
  for (let i = 0; i + 5 < a.length; i += 6) {
    const slot = a[i] & 0xff
    const fl = (a[i] >> 8) & 0xff
    if (slot === W.slot) continue
    seen.add(slot)
    let r = W.remotes.get(slot)
    if (!r) {
      r = instance_create(a[i + 1] / 8, a[i + 2] / 8, RemotePlayer)
      r.slot = slot
      r.color = playerColor(slot)
      W.remotes.set(slot, r)
    }
    r.push({ time: now, x: a[i + 1] / 8, y: a[i + 2] / 8, z: a[i + 3], s: (a[i + 4] >> 8) & 0xff, f: a[i + 4] & 0xff, fl })
  }
  for (const [slot, r] of W.remotes)
    if (!seen.has(slot) && now - r.lastHeard > 1500) {
      r.instance_destroy()
      W.remotes.delete(slot)
    }
}

// ------------------------------------------------------------------ director (solo en el navegador del creador)
interface PState {
  slot: number
  name: string
  connected: boolean
  lastSeen: number
  round: number
  alive: boolean
  deathTick: number
  landed: boolean
  rep: Report | null
}

export interface Settings {
  locura: number
  blood: number
  fight: number
  enddis: number
  spin: number
}

interface Ev {
  name: string
  dur: number
  start?: (d: Director) => void
  tick?: (d: Director, t: number) => void
  end?: (d: Director) => void
}

const EVENTS: Ev[] = [
  { name: 'CAMARA LENTA', dur: 170, start: (d) => { if (d.speeds === 20) d.speeds = 10 }, end: (d) => { if (d.speeds === 10) d.speeds = 20 } },
  { name: 'GIRO LOCO!', dur: 200, start: (d) => { d.spinOverride = (random(1) < 0.5 ? -1 : 1) * (2.5 + random(1.5)) }, end: (d) => { d.spinOverride = 0 } },
  { name: 'ESPEJO!', dur: 240, start: (d) => { d.mirror = 180 }, end: (d) => { d.mirror = 0 } },
  { name: 'LLUVIA DE ANILLOS!', dur: 90, tick: (d, t) => { if (t % 3 === 0) d.spawnCoin() } },
  { name: 'APAGON!', dur: 230, start: (d) => { d.setW({ fogT: 700 }); d.thunder = true }, tick: (d, t) => { if (t > 30 && dice(90) === 0) d.thunder = true }, end: (d) => { d.setW({ fogT: 3000 }) } },
  { name: 'GIGANTES!', dur: 260, start: (d) => { d.setW({ gT: 2.3 }) }, end: (d) => { d.setW({ gT: 1 }) } },
  { name: 'ENANOS!', dur: 220, start: (d) => { d.setW({ gT: 0.5 }) }, end: (d) => { d.setW({ gT: 1 }) } },
  { name: 'CUEVA VIVA!', dur: 380, start: (d) => { d.crazy = 1 }, end: (d) => { d.crazy = 0 } },
  { name: 'FIESTA!', dur: 220, start: (d) => { d.setW({ hs: 4, cf: 6 }) }, end: (d) => { d.setW({ hs: 0.35, cf: 1 }) } },
]

export class Director {
  settings: Settings = { locura: 1, blood: 0, fight: 1, enddis: 0, spin: 0 }
  players = new Map<number, PState>()
  n = 0
  round = 0
  rtick = 0
  tm = 0
  speeds = 20
  dd = -90
  ddaccel = 0
  ddd = 0
  rewt = 0
  acceltarget = 0
  a = [-1, -1, -1, -1]
  time = 50
  d = 0
  ev: Ev | null = null
  evT = 0
  lastEv = ''
  nextEv = 400
  spinOverride = 0
  mirror = 0
  mirrorCur = 0
  crazy = 0
  deadT = 0
  results = ''
  coinId = 1
  thunder = false
  hue = random(360)
  w: Required<WParams> = { fogT: 3000, gT: 1, hs: 0.35, cf: 1, bg: [0, 128, 192] }
  private pending: { h: HoleP[]; c: CoinP[]; cg: number[]; w: WParams | null; b: string; res: string | undefined; rnd: RoundP | null } = { h: [], c: [], cg: [], w: null, b: '', res: undefined, rnd: null }
  private wantNewRound = true
  private landingSpawned = 0
  takenCoins = new Set<number>()
  /** puntos acumulados en la sala por jugador */
  totals = new Map<number, number>()
  private banked = false
  /** elige el tema de cada ronda (lo define online-main) */
  pickSong: () => number = () => -1
  curSong = -1

  setW(w: WParams) {
    Object.assign(this.w, w)
    this.pending.w = { ...(this.pending.w || {}), ...w }
  }

  forceNewRound() {
    this.wantNewRound = true
  }

  addPlayer(slot: number, name: string) {
    const p = this.players.get(slot)
    if (p) {
      p.connected = true
      p.name = name
      p.lastSeen = performance.now()
      return
    }
    this.players.set(slot, { slot, name, connected: true, lastSeen: performance.now(), round: -1, alive: false, deathTick: 0, landed: false, rep: null })
  }

  removePlayer(slot: number) {
    const p = this.players.get(slot)
    if (p) {
      p.connected = false
      p.alive = false
    }
  }

  onReport(slot: number, r: Report) {
    const p = this.players.get(slot)
    if (!p) return
    p.lastSeen = performance.now()
    p.connected = true
    p.rep = r
    if (r.r !== this.round) return
    if (p.round !== this.round) {
      // se sumo en medio de la ronda
      p.round = this.round
      p.alive = this.deadT === 0
      p.landed = false
    }
    const dead = (r.fl & FL_DEAD) !== 0
    if (dead && p.alive) {
      p.alive = false
      p.deathTick = this.rtick
      p.landed = (r.fl & FL_LANDED) !== 0
    }
    if (!dead && !p.alive && this.deadT === 0) p.alive = true
    if (r.fl & FL_LANDED) p.landed = true
  }

  coinTaken(id: number) {
    if (this.takenCoins.has(id)) return
    this.takenCoins.add(id)
    this.pending.cg.push(id)
  }

  spawnCoin() {
    this.pending.c.push({ id: this.coinId++, x: random(310), y: random(230), im: Math.floor(random(2)), an: random(360) })
  }

  private holeParams(): HoleP {
    if (!this.settings.locura) {
      return { k: 'h', sp: 'spr_holes', im: Math.floor(random(sprites['spr_holes'].n)), mo: 0, ro: 0, rs: 0, sc: 1, am: 0, ph: 0, ti: c_white }
    }
    const sp = pick(HOLE_SETS)
    const p: HoleP = { k: 'h', sp, im: Math.floor(random(sprites[sp].n)), mo: 0, ro: 0, rs: 0, sc: 1, am: 0, ph: random(Math.PI * 2), ti: c_white }
    const r = random(1)
    const k = this.crazy ? 1.8 : 1
    if (r < 0.35 && !this.crazy) {
      p.ro = random(1) < 0.5 ? 0 : 180
    } else if (r < 0.6) {
      p.mo = 1
      p.ro = random(360)
      p.rs = (random(1) < 0.5 ? -1 : 1) * (0.35 + random(0.7)) * k
      p.sc = 1.32
    } else if (r < 0.8) {
      p.mo = 2
      p.am = 0.14 * k
      p.ro = random(1) < 0.5 ? 0 : 180
    } else {
      p.mo = 3
      p.am = 32 * k
      p.sc = 1.3
    }
    if (random(1) < 0.55) p.ti = hsl(random(360), 0.9, 0.78)
    return p
  }

  private frameParams(): HoleP {
    const sp = this.settings.locura ? pick(FRAME_SETS) : 'spr_sframe'
    return { k: 'f', sp, im: random(sprites[sp].n), mo: 0, ro: 0, rs: 0, sc: 1, am: 0, ph: 0, ti: this.settings.locura ? hsl(random(360), 0.8, 0.8) : c_white }
  }

  private newRound() {
    this.round++
    this.rtick = 0
    this.tm = 0
    this.speeds = 20
    this.dd = -90
    this.ddaccel = 0
    this.spinOverride = 0
    this.mirror = this.mirrorCur = 0
    this.crazy = 0
    this.ev = null
    this.nextEv = 320 + dice(120)
    this.deadT = 0
    this.results = ''
    this.d = 0
    this.time = 50
    this.landingSpawned = 0
    this.takenCoins.clear()
    this.banked = false
    this.curSong = this.pickSong()
    const s = this.settings
    if (s.spin === 2) this.ddaccel = dice(1) === 0 ? -1 - random(1) : 1 + random(1)
    if (s.spin === 1) this.dd = random(360)
    this.a = [this.time, 20, s.enddis === 4 ? 99999999999999 : 2300 + s.enddis * 700, 0]
    this.a[3] = this.a[2] - 140
    this.w = { fogT: 3000, gT: 1, hs: 0.35, cf: 1, bg: [0, 128, 192] }
    for (const p of this.players.values()) {
      p.round = this.round
      p.alive = p.connected
      p.deathTick = 0
      p.landed = false
      p.rep = null
    }
    this.pending = { h: [], c: [], cg: [], w: null, b: '', res: undefined, rnd: { n: this.round, lo: s.locura, bl: s.blood, fi: s.fight, hue: this.hue, mu: this.curSong } }
  }

  private startEvent() {
    let e = pick(EVENTS)
    while (e.name === this.lastEv) e = pick(EVENTS)
    this.ev = e
    this.evT = 0
    this.lastEv = e.name
    this.pending.b = e.name
    e.start?.(this)
  }

  /** Avanza un tick del mundo y devuelve lo que hay que aplicar/transmitir. */
  produce(): Tick {
    if (this.wantNewRound) {
      this.wantNewRound = false
      this.newRound()
    }
    this.n++
    this.rtick++
    const now = performance.now()
    for (const p of this.players.values()) if (p.connected && now - p.lastSeen > 5000) p.connected = false
    for (const p of this.players.values()) if (!p.connected) p.alive = false

    // alarmas del controlador original (camera.gml)
    for (let i = 0; i < 4; i++) {
      if (this.a[i] > 0) {
        this.a[i] -= 1
        if (this.a[i] <= 0) {
          this.a[i] = -1
          this.alarm(i)
        }
      }
    }

    // giro de camara
    const s = this.settings
    this.dd += this.ddaccel
    if (this.rewt > 0) this.rewt--
    if (s.spin === 4) {
      if (this.ddaccel < this.acceltarget) this.ddaccel += 0.1
      if (this.ddaccel > this.acceltarget) this.ddaccel -= 0.1
      if (this.rewt < 1) {
        this.rewt = 50 + dice(140)
        const rew = dice(2)
        this.acceltarget = rew === 0 ? 1 + dice(3) : rew === 1 ? -1 - dice(3) : 0
      }
    }
    if (s.spin === 5) {
      if (dice(50) === 0) this.ddd = random(360)
      this.dd = mid_value(this.dd, this.ddd, 0.1)
    }

    const alivePs = [...this.players.values()].filter((p) => p.alive && p.round === this.round)
    const alive = alivePs.length
    const total = [...this.players.values()].filter((p) => p.round === this.round && (p.connected || p.deathTick > 0)).length

    // eventos de LOCURA
    if (s.locura) {
      if (this.spinOverride) this.dd += this.spinOverride
      else if (s.spin === 0) {
        const base = -90 + this.mirrorCur + 360 * Math.round((this.dd + 90 - this.mirrorCur) / 360)
        this.dd = mid_value(this.dd, base, 0.06)
      }
      const prev = this.mirrorCur
      this.mirrorCur = mid_value(this.mirrorCur, this.mirror, 0.08)
      if (!this.spinOverride && s.spin !== 0) this.dd += this.mirrorCur - prev
      this.hue += this.w.hs
      if (this.ev) {
        this.evT++
        this.ev.tick?.(this, this.evT)
        if (this.evT >= this.ev.dur || alive === 0) {
          this.ev.end?.(this)
          this.ev = null
          this.nextEv = 300 + dice(180)
        }
      } else if (this.d === 0 && alive > 0) {
        if (--this.nextEv <= 0) this.startEvent()
      }
    }

    // aterrizaje: el original pone global.speeds=5 apenas alguien toca la plataforma
    if (this.landingSpawned === 1 && alive > 0) {
      this.landingSpawned = 2
      this.speeds = 5
      if (this.ev) {
        this.ev.end?.(this)
        this.ev = null
      }
    }

    if (alive > 0) this.tm++
    if (alive === 0 && this.rtick > 30) {
      this.deadT++
      if (this.deadT === 1) this.computeResults()
      if (this.speeds > -45) this.speeds -= 1
      if (this.deadT > 150) this.wantNewRound = true
    }

    const pd = this.pending
    const t: Tick = { t: 'tk', n: this.n, s: this.speeds, d: Math.round(this.dd * 1000) / 1000, tm: this.tm, al: alive, to: total }
    if (pd.rnd) t.rnd = pd.rnd
    if (pd.h.length) t.h = pd.h
    if (pd.c.length) t.c = pd.c
    if (pd.cg.length) t.cg = pd.cg
    if (pd.w) t.w = pd.w
    if (pd.b) t.b = pd.b
    if (this.thunder) t.th = 1
    if (pd.res !== undefined) t.res = pd.res
    this.pending = { h: [], c: [], cg: [], w: null, b: '', res: undefined, rnd: null }
    this.thunder = false
    return t
  }

  private alarm(i: number) {
    if (i === 3) this.a[0] = 999999
    if (i === 2) {
      this.d = 1
      this.pending.h.push({ k: 'l', sp: 'spr_landing', im: 0, mo: 0, ro: 0, rs: 0, sc: 1, am: 0, ph: 0, ti: c_white })
      this.landingSpawned = 1
    }
    if (i === 1) {
      if (this.d === 0) this.pending.h.push(this.frameParams())
      this.a[1] = 5
    }
    if (i === 0) {
      this.pending.h.push(this.holeParams())
      this.spawnCoin()
      this.a[0] = this.time
      if (this.time > 19) this.time -= 0.4
      if (!this.settings.locura) this.setW({ bg: merge_color(this.w.bg, c_black, 0.01) })
    }
  }

  private computeResults() {
    const ps = [...this.players.values()].filter((p) => p.round === this.round && p.deathTick > 0)
    const nm = (p: PState) => p.name || '#' + (p.slot + 1)
    let winners: PState[] = []
    if (!ps.length) {
      this.results = ''
    } else {
      const landed = ps.filter((p) => p.landed)
      if (landed.length) {
        winners = landed
        this.results = (landed.length === 1 ? 'LLEGO ' : 'LLEGARON ') + landed.slice(0, 4).map(nm).join(', ')
      } else {
        const last = Math.max(...ps.map((p) => p.deathTick))
        winners = ps.filter((p) => p.deathTick === last)
        this.results = 'GANO ' + winners.slice(0, 3).map(nm).join(', ')
      }
      if (ps.length > 1) this.results += ' +500'
    }
    // sumar los puntos de la ronda al total de la sala (+500 al ganador si jugaron 2 o mas)
    for (const p of this.players.values()) {
      if (!p.rep || p.rep.r !== this.round) continue
      let add = Math.max(0, Math.min(1000000, Math.floor(p.rep.pt || 0)))
      if (ps.length > 1 && winners.includes(p)) add += 500
      this.totals.set(p.slot, (this.totals.get(p.slot) || 0) + add)
    }
    this.banked = true
    this.pending.res = this.results
  }

  resetScores() {
    this.totals.clear()
  }

  /** Ranking: total de la sala + lo que lleva en la ronda actual. */
  scoreBoard(): [number, number][] {
    const l: [number, number][] = []
    for (const p of this.players.values()) {
      if (!p.connected) continue
      let pts = this.totals.get(p.slot) || 0
      if (!this.banked && p.rep && p.rep.r === this.round) pts += Math.max(0, Math.floor(p.rep.pt || 0))
      l.push([p.slot, pts])
    }
    return l.sort((a, b) => b[1] - a[1] || a[0] - b[0])
  }

  /** Estado completo para alguien que entra en medio de la ronda. */
  makeSync(): Sync {
    const holes: HoleP[] = instancesOf<NetHoles>(NetHoles).map((h) => ({
      k: h.sprite === spr('spr_landing') ? 'l' : 'h',
      sp: h.sprite!.name, im: h.image_index, mo: h.mode, ro: h.rot, rs: h.rotSpeed, sc: h.scale, am: h.amp, ph: h.phase,
      ti: h.tint, z: h.z, zp: h.zprev, t: h.t,
    }))
    const coins: CoinP[] = instancesOf<NetCoin>(NetCoin).map((c) => ({ id: c.nid, x: c.x, y: c.y, im: c.image_index, an: c.image_angle, z: c.z }))
    return {
      t: 'sync', n: this.n,
      rnd: { n: this.round, lo: this.settings.locura, bl: this.settings.blood, fi: this.settings.fight, hue: W.hue, mu: this.curSong },
      s: this.speeds, d: this.dd, tm: this.tm, al: W.alive, to: W.total, hue: W.hue,
      w: { ...this.w }, holes, coins, res: this.results,
    }
  }

  /** Paquete binario con el estado de todos los jugadores de la ronda. */
  packPlayers(): ArrayBuffer {
    const list = [...this.players.values()].filter((p) => p.rep && p.rep.r === this.round && p.connected)
    const a = new Int16Array(list.length * 6)
    list.forEach((p, i) => {
      const r = p.rep!
      a[i * 6] = (p.slot & 0xff) | ((r.fl & 0x7f) << 8)
      a[i * 6 + 1] = Math.round(r.x * 8)
      a[i * 6 + 2] = Math.round(r.y * 8)
      a[i * 6 + 3] = Math.max(-32000, Math.min(32000, Math.round(r.z)))
      a[i * 6 + 4] = ((r.s & 0xff) << 8) | (r.f & 0xff)
      a[i * 6 + 5] = r.st
    })
    return a.buffer
  }
}
