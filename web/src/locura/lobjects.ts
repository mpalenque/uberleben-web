// Version LOCURA: hasta 100 jugadores con el celular + nivel LOCURA.
// Reutiliza los objetos portados del original (../objects.ts) y les agrega lo nuevo.
import { G, R, Inst, game, instance_create, instancesOf, firstOf, room_restart, room_goto, spr, type ObjClass } from '../engine'
import { spriteTex, projectToScreen } from '../gl'
import { getMask, type SpriteDef } from '../assets'
import { c_white, c_black, random, dice, round, mid_value, lengthdir_x, lengthdir_y, merge_color, gmstring, type RGB } from '../gm'
import { sound_play, sound_loop, sound_stop_all, sound_volume, sound_pan, sound_global_volume } from '../audio'
import { vk, keyboard_check, keyboard_check_pressed } from '../input'
import { Holes, Tinyhole, Coin, Air, Ring, Blood, Fadein, Player, Camera, start, type Dir } from '../objects'
import { net, connectedClients, sendTo, joinUrl, MAX_PLAYERS, type Client } from './net'
import { playerColor, hsl } from './colors'
import QRCode from 'qrcode'

// ------------------------------------------------------------------ configuracion
export const L = {
  locura: true, // nivel: true = LOCURA, false = Snow
  numbers: 1,
  local: 0, // jugador con teclado en la pantalla grande
  step: 0,
  giant: 1,
  giantTarget: 1,
  crazy: 0,
  hueSpeed: 0.35,
  confetti: 1,
  testBots: 0,
}

const CFG_KEY = 'uberleben.locura.cfg'
const BEST_KEY = 'uberleben.locura.best'

export function loadCfg() {
  try {
    const c = JSON.parse(localStorage.getItem(CFG_KEY) || 'null')
    if (c) {
      L.locura = !!c.locura
      L.numbers = c.numbers ?? 1
      L.local = c.local ?? 0
      G.fight = c.fight ?? 1
      G.bloodon = c.bloodon ?? 0
      G.spin = c.spin ?? 0
      G.enddis = c.enddis ?? 0
    } else {
      G.fight = 1
    }
    const b = JSON.parse(localStorage.getItem(BEST_KEY) || 'null')
    if (b) [G.bestmins, G.bestsecs, G.bestt, G.lastmins, G.lastsecs, G.lastt] = b
  } catch {
    G.fight = 1
  }
}
function saveCfg() {
  try {
    localStorage.setItem(CFG_KEY, JSON.stringify({ locura: L.locura, numbers: L.numbers, local: L.local, fight: G.fight, bloodon: G.bloodon, spin: G.spin, enddis: G.enddis }))
  } catch {
    /* nada */
  }
}

// jugador local (teclado) y bots de prueba como "clientes" sin conexion
export function syncLocalClient() {
  const existing = net.byToken.get('local')
  if (L.local && !existing) {
    for (let i = 0; i < MAX_PLAYERS; i++)
      if (!net.clients.has(i)) {
        const c: Client = { slot: i, token: 'local', conn: null, connected: true, input: { left: false, right: false, up: false, down: false }, lastStatus: '' }
        net.clients.set(i, c)
        net.byToken.set('local', c)
        break
      }
  } else if (!L.local && existing) {
    net.clients.delete(existing.slot)
    net.byToken.delete('local')
  }
}
export function addTestBots(n: number) {
  L.testBots = n
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < MAX_PLAYERS; i++)
      if (!net.clients.has(i)) {
        const c: Client = { slot: i, token: 'bot' + k, conn: null, connected: true, input: { left: false, right: false, up: false, down: false }, lastStatus: '' }
        net.clients.set(i, c)
        net.byToken.set(c.token, c)
        break
      }
  }
}

const HOLE_SETS = ['spr_holes', 'spr_holes', 'spr_holes', 'spr_jhole', 'spr_dhole', 'spr_lhole', 'spr_sandhole', 'spr_chole']
const FRAME_SETS = ['spr_sframe', 'spr_jframe', 'spr_dframe', 'spr_lframe', 'spr_sandyframe', 'spr_cframe']
const FRAME_NAMES = new Set(FRAME_SETS)
const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)]

// Puntos de anillo (tinyhole) de cada cuadro de spr_holes: igual que holes.gml
const TINY: Record<number, [number, number][]> = {
  0: [[57, 19], [174, 216], [266, 95]],
  1: [[175, 11], [89, 237]],
  2: [[178, 45]],
  6: [[284, 121]],
  12: [[242, 131]],
  20: [[199, 26]],
  36: [[233, 46]],
}

/** El objeto cruzo el plano z del jugador en este step (robusto a cambios de velocidad). */
function crossed(zprev: number, z: number, pz: number): boolean {
  return (zprev < pz && z >= pz) || z === pz
}

// ------------------------------------------------------------------ huecos que se mueven
export class LHoles extends Holes {
  static objName = 'holes'
  zprev = -3000
  mode = 0 // 0 quieto, 1 gira, 2 late, 3 se desliza
  rot = 0
  rotSpeed = 0
  scale = 1
  offx = 0
  offy = 0
  t = 0
  amp = 0
  phase = random(Math.PI * 2)
  tint: RGB = c_white

  create() {
    super.create()
    this.zprev = this.z
    if (!L.locura) return
    this.sprite = spr(pick(HOLE_SETS))
    this.image_single = Math.floor(random(this.image_number))
    const r = random(1)
    const k = L.crazy ? 1.8 : 1
    if (r < 0.35 && !L.crazy) {
      this.mode = 0
      this.rot = random(1) < 0.5 ? 0 : 180
    } else if (r < 0.6) {
      this.mode = 1
      this.rot = random(360)
      this.rotSpeed = (random(1) < 0.5 ? -1 : 1) * (0.35 + random(0.7)) * k
      this.scale = 1.32
    } else if (r < 0.8) {
      this.mode = 2
      this.amp = 0.14 * k
      this.rot = random(1) < 0.5 ? 0 : 180
    } else {
      this.mode = 3
      this.amp = 32 * k
      this.scale = 1.3
    }
    if (random(1) < 0.55) this.tint = hsl(random(360), 0.9, 0.78)
    this.update()
  }

  makeFrame() {
    this.sprite = L.locura ? spr(pick(FRAME_SETS)) : spr('spr_sframe')
    this.image_single = random(this.image_number)
    this.mode = 0
    this.rot = 0
    this.scale = 1
    this.offx = this.offy = 0
    this.tint = L.locura ? hsl(random(360), 0.8, 0.8) : c_white
  }

  makeLanding() {
    this.sprite = spr('spr_landing')
    this.image_single = 0
    this.mode = 0
    this.rot = 0
    this.scale = 1
    this.offx = this.offy = 0
    this.tint = c_white
  }

  private update() {
    if (this.mode === 1) this.rot += this.rotSpeed
    if (this.mode === 2) this.scale = 1.15 + this.amp * Math.sin(this.t * 0.08 + this.phase)
    if (this.mode === 3) {
      this.offx = this.amp * Math.sin(this.t * 0.05 + this.phase)
      this.offy = this.amp * 0.6 * Math.cos(this.t * 0.04 + this.phase)
    }
  }

  onAlarm(i: number) {
    if (i !== 0) return
    if (this.sprite === spr('spr_holes')) {
      for (const [lx, ly] of TINY[this.image_single] || []) {
        const th = instance_create(0, 0, LTinyhole)
        th.owner = this
        th.lx = lx
        th.ly = ly
        th.follow()
      }
    }
  }

  step() {
    this.zprev = this.z
    this.z += G.speeds
    this.t++
    this.update()
    if (this.z > 0) {
      this.instance_destroy()
      return
    }
    if (crossed(this.zprev, this.z, -240) && !FRAME_NAMES.has(this.sprite!.name)) {
      this.s = round(random(2))
      this.ss = ['s_pass', 's_pass2', 's_pass3'][this.s]
      sound_volume(this.ss, random(1))
      sound_play(this.ss)
    }
  }

  /** local (pixel de la textura) -> mundo */
  toWorld(lx: number, ly: number): [number, number] {
    const a = (this.rot * Math.PI) / 180
    const c = Math.cos(a), s = Math.sin(a)
    const x = (lx - 160) * this.scale, y = (ly - 120) * this.scale
    return [x * c + y * s + 160 + this.offx, -x * s + y * c + 120 + this.offy]
  }

  /** mundo -> local, y prueba la mascara precisa del cuadro actual */
  pointHit(wx: number, wy: number): boolean {
    const a = (this.rot * Math.PI) / 180
    const c = Math.cos(a), s = Math.sin(a)
    const x = wx - 160 - this.offx, y = wy - 120 - this.offy
    const lx = Math.floor((x * c - y * s) / this.scale + 160)
    const ly = Math.floor((x * s + y * c) / this.scale + 120)
    if (lx < 0 || ly < 0 || lx >= 320 || ly >= 240) return false
    const sp = this.sprite!
    const m = getMask(sp, Math.floor(this.image_index) % sp.n)
    return m[ly * sp.w + lx] === 1
  }

  draw() {
    if (this.z < 0) {
      R.color = this.tint
      R.transformIdentity()
      R.transformAddTranslation(-160, -120, 0)
      R.transformAddScaling(this.scale, this.scale, 1)
      R.transformAddRotationZ(this.rot)
      R.transformAddTranslation(160 + this.offx, 120 + this.offy, 0)
      R.drawFloor(0, 0, this.z, 320, 240, this.z, spriteTex(this.sprite!, this.image_single), 0.625, 0.9375)
      R.transformIdentity()
      R.color = c_white
    }
    if (this.sprite === spr('spr_landing'))
      R.drawWall(100, 5, this.z, 100 + 128, 4, this.z + 40, spriteTex(spr('spr_door'), 0), 1, 1)
  }
}

export class LTinyhole extends Tinyhole {
  static objName = 'tinyhole'
  owner: LHoles | null = null
  lx = 0
  ly = 0
  zprev = -3000
  follow() {
    if (this.owner && !this.owner.destroyed) [this.x, this.y] = this.owner.toWorld(this.lx, this.ly)
  }
  step() {
    this.zprev = this.z
    this.z += G.speeds
    if (this.z > -150) {
      this.instance_destroy()
      return
    }
    this.follow()
  }
}

// ------------------------------------------------------------------ confeti (copos de colores)
export class Confetti extends Air {
  static objName = 'air'
  col: RGB = c_white
  create() {
    super.create()
    this.col = hsl(random(360), 1, 0.6)
    this.size = 2 + random(7)
  }
  draw() {
    R.color = this.col
    R.drawFloor(this.x, this.y, this.z, this.x + this.size, this.y + this.size, this.z, spriteTex(this.sprite!, 0), 1, 1)
    R.color = c_white
  }
}

// ------------------------------------------------------------------ jugador en red
export class LPlayer extends Player {
  static objName = 'player'
  client: Client | null = null
  slot = 0
  deathStep = 0

  inputDir(d: Dir): boolean {
    const c = this.client
    if (!c) return false
    if (c.token === 'local') return keyboard_check({ left: vk.left, right: vk.right, up: vk.up, down: vk.down }[d])
    return c.input[d]
  }

  protected die() {
    if (this.dead === 0) this.deathStep = L.step
    super.die()
  }

  collisions(): [ObjClass, (o: any) => void][] {
    return [
      [LTinyhole, (o: LTinyhole) => {
        if (crossed(o.zprev, o.z, this.z) && this.dead === 0) {
          this.str += 3
          this.maxspeed += 0.3
          this.accel += 0.03
          sound_play('s_got')
          instance_create(this.x + 8, this.y + 8, Ring)
        }
      }],
      [LHoles, (o: LHoles) => {
        if (o.z < 0 && o.sprite === spr('spr_landing') && this.sprite !== spr('spr_parachute') && this.dead === 0 && this.fall === 0) {
          this.sprite = spr('spr_parachute')
          this.win = 1
          G.speeds = 5
          this.image_speed = 0.3 + random(0.5)
        }
        if ((crossed(o.zprev, o.z, this.z) || (o.z > this.z - 10 && o.z < this.z + 10)) && this.dead === 0) {
          this.fall = 0
          this.dead = 1
          this.deathStep = L.step
          this.z = o.z + 10
          if (this.sprite === spr('spr_parachute') && o.sprite === spr('spr_landing')) this.sprite = spr('spr_land')
          else {
            this.sprite = G.bloodon === 0 ? spr('spr_hurtnoblood') : spr('spr_hurt')
            sound_play('s_hit')
            if (G.bloodon === 1) {
              const n = 40 + this.str * 3
              for (let i = 0; i < Math.min(n, 60); i++) instance_create(this.x, this.y, Blood).z = this.z
            }
          }
        }
        if (this.dead === 1) this.zspeed = -G.speeds
      }],
    ]
  }

  draw() {
    const cam = firstOf<Camera>(Camera)!
    R.transformIdentity()
    R.transformAddScaling(L.giant, L.giant, 1)
    R.transformAddRotationZ(cam.dd + 90)
    R.transformAddTranslation(this.x, this.y, this.z)
    R.color = this.color
    if (this.sprite === spr('spr_guy')) {
      if (this.speed > 0.2) {
        if (this.right > 0) this.s = 2
        if (this.left > 0) this.s = 6
        if (this.up > 0) this.s = 4
        if (this.down > 0) this.s = 8
        this.image_single = this.s + this.anim
      } else this.image_single = this.anim
      if (this.anim > 0.5) this.anim = 0
      else this.anim += 0.5
    } else if (this.image_speed !== 1) this.image_speed = 1
    const sp = this.sprite!
    R.drawFloor(-sp.ox, -sp.oy, 0, sp.w - sp.ox, sp.h - sp.oy, 0, spriteTex(sp, this.image_single), 1, 1)
    R.color = c_white
    R.transformIdentity()
  }
}

// ------------------------------------------------------------------ eventos locos
interface Ev {
  name: string
  dur: number
  start?: (c: LCamera) => void
  tick?: (c: LCamera, t: number) => void
  end?: (c: LCamera) => void
}

const EVENTS: Ev[] = [
  {
    name: 'TURBO!', dur: 140,
    start: () => { if (G.speeds === 20) G.speeds = 30 },
    end: () => { if (G.speeds === 30) G.speeds = 20 },
  },
  {
    name: 'CAMARA LENTA', dur: 170,
    start: () => { if (G.speeds === 20) G.speeds = 10 },
    end: () => { if (G.speeds === 10) G.speeds = 20 },
  },
  {
    name: 'GIRO LOCO!', dur: 200,
    start: (c) => { c.spinOverride = (random(1) < 0.5 ? -1 : 1) * (2.5 + random(1.5)) },
    end: (c) => { c.spinOverride = 0 },
  },
  {
    name: 'ESPEJO!', dur: 240,
    start: (c) => { c.mirror = 180 },
    end: (c) => { c.mirror = 0 },
  },
  {
    name: 'LLUVIA DE ANILLOS!', dur: 90,
    tick: (_c, t) => { if (t % 3 === 0) instance_create(random(310), random(230), Coin) },
  },
  {
    name: 'APAGON!', dur: 230,
    start: (c) => { c.fogTarget = 700; c.thunder() },
    tick: (c, t) => { if (t > 30 && dice(90) === 0) c.thunder() },
    end: (c) => { c.fogTarget = 3000 },
  },
  {
    name: 'GIGANTES!', dur: 260,
    start: () => { L.giantTarget = 2.3 },
    end: () => { L.giantTarget = 1 },
  },
  {
    name: 'ENANOS!', dur: 220,
    start: () => { L.giantTarget = 0.5 },
    end: () => { L.giantTarget = 1 },
  },
  {
    name: 'CUEVA VIVA!', dur: 380,
    start: () => { L.crazy = 1 },
    end: () => { L.crazy = 0 },
  },
  {
    name: 'FIESTA!', dur: 220,
    start: () => { L.hueSpeed = 4; L.confetti = 6 },
    end: () => { L.hueSpeed = 0.35; L.confetti = 1 },
  },
]

// ------------------------------------------------------------------ camara / controlador de la ronda
export class LCamera extends Camera {
  static objName = 'camera'
  ev: Ev | null = null
  evT = 0
  lastEv = ''
  nextEv = 0
  banner = ''
  bannerT = 0
  hue = random(360)
  fogEnd = 3000
  fogTarget = 3000
  spinOverride = 0
  mirror = 0
  mirrorCur = 0
  deadT = 0
  results = ''
  winners = new Set<number>()
  total = 0
  alive = 0
  fov = 45

  roomStart() {
    L.step = 0
    L.giant = L.giantTarget = 1
    L.crazy = 0
    L.hueSpeed = 0.35
    L.confetti = 1
    if (G.spinchoose === 1) G.spin = dice(5)
    this.dd = -90
    if (G.spin === 2) this.ddaccel = dice(1) === 0 ? -1 - random(1) : 1 + random(1)
    if (G.spin === 1) this.dd = random(360)

    instance_create(this.x, this.y, Fadein)
    sound_stop_all()
    G.d = 0
    G.replay = 0
    this.alarm[2] = G.enddis === 4 ? 99999999999999 : 2300 + G.enddis * 700
    this.alarm[3] = this.alarm[2] - 140
    sound_loop('s_fall')
    R.d3dStart()
    this.time = 50
    this.alarm[0] = this.time
    this.alarm[1] = 20
    G.speeds = 20
    this.nextEv = 320 + dice(120)

    const list = connectedClients()
    const n = list.length
    this.total = n
    G.players = Math.max(1, n)
    const cols = Math.ceil(Math.sqrt(n))
    list.forEach((c, k) => {
      let x: number, y: number
      if (n <= 7) {
        x = 130 + 10 * k
        y = 120
      } else {
        const col = k % cols, row = Math.floor(k / cols)
        const rows = Math.ceil(n / cols)
        x = 160 + (col - (cols - 1) / 2) * 12
        y = 120 + (row - (rows - 1) / 2) * 10
      }
      const pl = instance_create(x, y, LPlayer)
      pl.client = c
      pl.slot = c.slot
      pl.p = 0
      start(pl)
      pl.color = playerColor(c.slot)
      if (k === 0) this.color = pl.color
    })
  }

  thunder() {
    const s = dice(1) === 0 ? 's_thunder' : 's_thunder2'
    sound_volume(s, 0.7 + random(0.3))
    sound_pan(s, -1 + random(2))
    sound_play(s)
    this.flashy = 3
  }

  onAlarm(i: number) {
    if (i === 3) this.alarm[0] = 999999
    if (i === 2) {
      G.d = 1
      instance_create(0, 0, LHoles).makeLanding()
    }
    if (i === 1) {
      if (G.d === 0) instance_create(0, 0, LHoles).makeFrame()
      this.alarm[1] = 5
    }
    if (i === 0) {
      instance_create(0, 0, LHoles)
      instance_create(random(310), random(230), Coin)
      this.alarm[0] = this.time
      if (this.time > 19) this.time -= 0.4
      if (!L.locura) game.background_color = merge_color(game.background_color, c_black, 0.01)
    }
  }

  private players(): LPlayer[] {
    return instancesOf<LPlayer>(LPlayer)
  }

  step() {
    L.step++
    this.dd += this.ddaccel
    if (this.rewt > 0) this.rewt -= 1
    if (G.spin === 4) {
      if (this.ddaccel < this.acceltarget) this.ddaccel += 0.1
      if (this.ddaccel > this.acceltarget) this.ddaccel -= 0.1
      if (this.rewt < 1) {
        this.rewt = 50 + dice(140)
        this.rew = dice(2)
        if (this.rew === 0) this.acceltarget = 1 + dice(3)
        if (this.rew === 1) this.acceltarget = -1 - dice(3)
        if (this.rew > 1) this.acceltarget = 0
      }
    }
    if (G.spin === 5) {
      if (dice(50) === 0) this.ddd = random(360)
      this.dd = mid_value(this.dd, this.ddd, 0.1)
    }

    // eventos de LOCURA
    if (L.locura) {
      if (this.spinOverride) this.dd += this.spinOverride
      else if (G.spin === 0) {
        const base = -90 + this.mirrorCur + 360 * Math.round((this.dd + 90 - this.mirrorCur) / 360)
        this.dd = mid_value(this.dd, base, 0.06)
      }
      const prevMirror = this.mirrorCur
      this.mirrorCur = mid_value(this.mirrorCur, this.mirror, 0.08)
      if (!this.spinOverride && G.spin !== 0) this.dd += this.mirrorCur - prevMirror
      this.fogEnd = mid_value(this.fogEnd, this.fogTarget, 0.05)
      L.giant = mid_value(L.giant, L.giantTarget, 0.08)
      this.hue += L.hueSpeed

      if (this.ev) {
        this.evT++
        this.ev.tick?.(this, this.evT)
        if (this.evT >= this.ev.dur || this.alive === 0) {
          this.ev.end?.(this)
          this.ev = null
          this.nextEv = 300 + dice(180)
        }
      } else if (G.d === 0 && this.alive > 0) {
        this.nextEv--
        if (this.nextEv <= 0) {
          let e = pick(EVENTS)
          while (e.name === this.lastEv) e = pick(EVENTS)
          this.ev = e
          this.evT = 0
          this.lastEv = e.name
          this.banner = e.name
          this.bannerT = 100
          sound_play('s_got')
          sound_play('s_beep')
          e.start?.(this)
        }
      }
    }
    if (this.bannerT > 0) this.bannerT--

    this.sz -= G.speeds

    // ronda: cuando no queda nadie vivo se muestran los resultados y se reinicia
    const pls = this.players()
    this.alive = pls.filter((p) => p.dead === 0).length
    if (this.alive === 0) {
      this.deadT++
      if (this.deadT === 1) this.computeResults(pls)
      if (this.deadT > 150) room_restart()
    }

    if (L.locura) for (let k = 0; k < L.confetti; k++) instance_create(random(320), random(240), Confetti)
    else instance_create(random(320), random(240), Air)

    if (this.flashy > 0) this.flashy -= 1

    // bots de prueba (?bots=N)
    for (const p of pls) {
      const c = p.client
      if (c && c.token.startsWith('bot') && dice(25) === 0) {
        c.input = { left: random(1) < 0.3, right: random(1) < 0.3, up: random(1) < 0.3, down: random(1) < 0.3 }
      }
    }

    if (L.step % 10 === 0) this.sendStatus(pls)
  }

  private computeResults(pls: LPlayer[]) {
    this.winners.clear()
    if (pls.length === 0) {
      this.results = 'Sin jugadores'
      return
    }
    const landed = pls.filter((p) => p.sprite === spr('spr_land'))
    if (landed.length) {
      landed.forEach((p) => this.winners.add(p.slot))
      this.results = (landed.length === 1 ? 'LLEGO #' : 'LLEGARON #') + landed.map((p) => p.slot + 1).join(' #')
    } else {
      const last = Math.max(...pls.map((p) => p.deathStep))
      const best = pls.filter((p) => p.deathStep === last)
      best.forEach((p) => this.winners.add(p.slot))
      this.results = (best.length === 1 ? 'GANO #' : 'GANARON #') + best.map((p) => p.slot + 1).join(' #')
    }
    for (const p of pls) if (p.client) p.client.lastStatus = ''
    this.sendStatus(pls)
  }

  sendStatus(pls: LPlayer[]) {
    const bySlot = new Map(pls.map((p) => [p.slot, p]))
    for (const c of net.clients.values()) {
      if (!c.conn) continue
      const p = bySlot.get(c.slot)
      let s: 'alive' | 'dead' | 'win' | 'landed' | 'wait' = 'wait'
      if (p) {
        if (p.dead === 0) s = 'alive'
        else if (p.sprite === spr('spr_land')) s = 'landed'
        else if (this.alive === 0 && this.winners.has(p.slot)) s = 'win'
        else s = 'dead'
      }
      const ev = this.ev ? this.ev.name : ''
      const key = s + '|' + (p ? p.str : 0) + '|' + this.alive + '|' + ev
      if (key !== c.lastStatus || L.step % 80 === 0) {
        c.lastStatus = key
        sendTo(c, { t: 'st', s, rings: p ? p.str : 0, alive: this.alive, total: this.total, ev })
      }
    }
  }

  draw() {
    this.xx = 0
    this.yy = 0
    this.no = 0
    for (const pl of this.players()) {
      if (pl.dead === 0) {
        this.xx += pl.x
        this.yy += pl.y
        this.no += 1
      }
    }
    if (this.no !== 0) {
      this.xx /= this.no
      this.yy /= this.no
      this.xxx = mid_value(this.xxx, this.xx, 0.2)
      this.yyy = mid_value(this.yyy, this.yy, 0.2)
    } else {
      this.xxx = mid_value(this.xxx, 160, 0.01)
      this.yyy = mid_value(this.yyy, 120, 0.01)
    }
    // zoom automatico: abre la camara (45..62 grados) para que entren todos los jugadores vivos
    let need = 0
    for (const pl of this.players()) {
      if (pl.dead !== 0) continue
      need = Math.max(need, (Math.abs(pl.y - this.yyy) + 22) / 240, (Math.abs(pl.x - this.xxx) + 22) / 320)
    }
    const want = Math.min(62, Math.max(45, (2 * Math.atan(need) * 180) / Math.PI))
    this.fov = mid_value(this.fov, this.no ? want : 45, 0.06)
    R.fov = this.fov

    const fog = L.locura ? hsl(this.hue, 0.75, 0.42) : game.background_color
    if (L.locura) game.background_color = fog
    R.setFog(true, fog, 0, this.fogEnd)
    R.setProjection(
      this.xxx + lengthdir_x(5, this.dd), this.yyy + lengthdir_y(5, this.dd) + 1, 0,
      this.xxx, this.yyy, -3000,
      0, 0, 1,
    )
    if (this.no === 0 && G.speeds > -45) G.speeds -= 1

    R.color = L.locura ? hsl(this.hue + 180, 0.7, 0.88) : c_white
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

  roomEnd() {
    super.roomEnd()
    R.fov = 45
  }

  keyPress(code: string) {
    if (code === vk.escape) room_goto(0)
    if (code === vk.enter) room_restart()
  }
}

// ------------------------------------------------------------------ HUD
export class LTimer extends Inst {
  static objName = 'timer'
  mins = 0
  secs = 0
  t = 0
  no = 0

  create() {
    this.depth = -3000
  }

  roomEnd() {
    if (this.mins * 60 * 30 * 40 + this.secs * 40 + this.t > G.bestmins * 60 * 30 * 40 + G.bestsecs * 40 + G.bestt) {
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
      /* nada */
    }
  }

  private tick() {
    if (this.no > 0) {
      this.t += 1
      if (this.t > 39) {
        this.t = 0
        this.secs += 1
      }
      if (this.secs > 59) {
        this.secs = 0
        this.mins += 1
      }
    }
  }

  private shadowText(x: number, y: number, s: string, col: RGB, scale = 1) {
    R.drawText(x + 1, y + 1, s, c_black, c_black, c_black, c_black, 1, scale)
    R.drawText(x, y, s, col, col, col, col, 1, scale)
  }

  draw() {
    this.tick()
    const cam = firstOf<LCamera>(LCamera)!
    const pls = instancesOf<LPlayer>(LPlayer)
    this.no = pls.filter((p) => p.dead === 0).length

    // numeros sobre cada jugador (se proyectan con la camara 3D antes de pasar a 2D)
    const labels: [number, number, string, RGB][] = []
    if (L.numbers)
      for (const p of pls) {
        if (p.dead !== 0) continue
        const [sx, sy, ok] = projectToScreen(R, p.x, p.y, p.z)
        if (ok) labels.push([sx, sy - 34 - 18 * (L.giant - 1), String(p.slot + 1), p.color])
      }

    R.setOrtho(0, 0, 640, 480)
    R.setFont('font0')
    R.halign = 1
    for (const [x, y, s, c] of labels) this.shadowText(Math.round(x), Math.round(y), s, c, 1)

    R.halign = 0
    const col: RGB = L.locura ? c_white : c_black
    const str = gmstring(this.mins) + ':' + gmstring(this.secs) + ':' + gmstring(round(this.t * 1.5))
    const str2 = gmstring(G.lastmins) + ':' + gmstring(G.lastsecs) + ':' + gmstring(round(G.lastt * 1.5))
    if (L.locura) this.shadowText(2, 2, str + '#' + str2, col)
    else {
      R.color = col
      R.drawText(2, 2, str + '#' + str2)
    }
    R.halign = 2
    this.shadowText(636, 2, 'VIVOS ' + cam.alive + '/' + cam.total + (net.code ? '#CODIGO ' + net.code : ''), L.locura ? c_white : c_black)

    // cartel del evento
    if (cam.bannerT > 0) {
      R.setFont('font1')
      R.halign = 1
      const h = (L.step * 12) % 360
      const jx = -1 + random(2), jy = -1 + random(2)
      R.drawText(320 + 2 + jx, 150 + 2 + jy, cam.banner, c_black, c_black, c_black, c_black, Math.min(1, cam.bannerT / 20))
      R.drawText(320 + jx, 150 + jy, cam.banner, hsl(h, 1, 0.6), hsl(h + 60, 1, 0.6), hsl(h + 180, 1, 0.5), hsl(h + 120, 1, 0.5), Math.min(1, cam.bannerT / 20))
    }

    // resultados de la ronda
    if (this.no === 0 && cam.results) {
      R.setFont('font1')
      R.halign = 1
      const h = (L.step * 8) % 360
      R.drawText(322, 182, cam.results, c_black, c_black, c_black, c_black, 1)
      R.drawText(320, 180, cam.results, hsl(h, 1, 0.65), hsl(h, 1, 0.65), hsl(h + 90, 1, 0.5), hsl(h + 90, 1, 0.5), 1)
      R.setFont('font0')
      const best = gmstring(G.bestmins) + ':' + gmstring(G.bestsecs) + ':' + gmstring(round(G.bestt * 1.5))
      this.shadowText(320, 230, 'Mejor tiempo: ' + best + '#Enter: reiniciar   Esc: menu', c_white)
    }
    R.halign = 0
    R.color = c_white
    this.tick()
  }
}

// ------------------------------------------------------------------ lobby (menu + QR + jugadores)
let qrTex: WebGLTexture | null = null
let qrFor = ''

function ensureQR() {
  if (!net.code || qrFor === net.code) return
  qrFor = net.code
  const c = document.createElement('canvas')
  QRCode.toCanvas(c, joinUrl(), { margin: 1, scale: 4, color: { dark: '#000000', light: '#ffffff' } })
    .then(() => {
      qrTex = R.makeTexture(c)
    })
    .catch(() => {
      qrFor = ''
    })
}

const MENU = ['Nivel', 'Peleas', 'Sangre', 'Giro', 'Largo de cueva', 'Jugador con teclado', 'Numeros', 'Volumen', 'Pantalla completa', 'JUGAR'] as const

export class Lobby extends Inst {
  static objName = 'lobby'
  v = MENU.length - 1
  gv = 1
  msg = ''
  msgT = 0

  roomStart() {
    sound_stop_all()
    R.d3dEnd()
    this.v = MENU.length - 1
  }

  roomEnd() {
    G.spinchoose = G.spin === 6 ? 1 : 0
    saveCfg()
  }

  private change(dir: number) {
    const item = MENU[this.v]
    const cyc = (val: number, n: number) => (((val + dir) % n) + n) % n
    if (item === 'Nivel') L.locura = !L.locura
    if (item === 'Peleas') G.fight = cyc(G.fight, 2)
    if (item === 'Sangre') G.bloodon = cyc(G.bloodon, 2)
    if (item === 'Giro') G.spin = cyc(G.spin, 7)
    if (item === 'Largo de cueva') G.enddis = cyc(G.enddis, 5)
    if (item === 'Jugador con teclado') {
      L.local = L.local ? 0 : 1
      syncLocalClient()
    }
    if (item === 'Numeros') L.numbers = L.numbers ? 0 : 1
    if (item === 'Volumen') {
      this.gv += 0.025 * dir
      if (this.gv > 1) this.gv = 0.5
      if (this.gv < 0.5) this.gv = 1
      sound_global_volume(this.gv)
    }
    if (item === 'Pantalla completa') {
      const el = document.getElementById('wrap')!
      if (document.fullscreenElement) document.exitFullscreen()
      else el.requestFullscreen?.()
    }
    saveCfg()
  }

  step() {
    ensureQR()
    if (keyboard_check_pressed(vk.down)) this.v = (this.v + 1) % MENU.length
    if (keyboard_check_pressed(vk.up)) this.v = (this.v + MENU.length - 1) % MENU.length
    if (keyboard_check_pressed(vk.enter) || keyboard_check_pressed(vk.right)) {
      sound_play('s_beep')
      if (MENU[this.v] === 'JUGAR') {
        if (connectedClients().length > 0) room_goto(1)
        else {
          this.msg = 'Falta al menos un jugador: escanea el QR o activa "Jugador con teclado"'
          this.msgT = 120
        }
      } else this.change(1)
    }
    if (keyboard_check_pressed(vk.left)) {
      sound_play('s_beep2')
      if (MENU[this.v] !== 'JUGAR') this.change(-1)
    }
    if (this.msgT > 0) this.msgT--
    // estado "lobby" a los celulares
    {
      for (const c of net.clients.values()) {
        const key = 'lobby|' + connectedClients().length
        if (c.conn && c.lastStatus !== key) {
          c.lastStatus = key
          sendTo(c, { t: 'st', s: 'lobby', rings: 0, alive: 0, total: connectedClients().length, ev: '' })
        }
      }
    }
  }

  private value(item: string): string {
    if (item === 'Nivel') return L.locura ? 'LOCURA' : 'Snow (original)'
    if (item === 'Peleas') return G.fight ? 'ON' : 'Off'
    if (item === 'Sangre') return G.bloodon ? 'ON' : 'Off'
    if (item === 'Giro') return ['Off', 'Static', 'Constant', 'Player Guided', 'Random', 'Spastic', 'Random Spin Selection'][G.spin]
    if (item === 'Largo de cueva') return ['Easy', 'Medium', 'Hard', 'Ridiculous', 'Endless'][G.enddis]
    if (item === 'Jugador con teclado') return L.local ? 'ON (flechas)' : 'Off'
    if (item === 'Numeros') return L.numbers ? 'ON' : 'Off'
    if (item === 'Volumen') return gmstring(Math.round((this.gv * 2 - 1) * 100))
    if (item === 'Pantalla completa') return document.fullscreenElement ? 'ON' : 'Off'
    return ''
  }

  draw() {
    const h = (performance.now() / 12) % 360
    // titulo
    R.setFont('font1')
    R.halign = 1
    const jx = -1 + random(2), jy = -1 + random(2)
    R.drawText(322 + jx, 12 + jy, 'LOCURA', c_black, c_black, c_black, c_black, 1)
    R.drawText(320 + jx, 10 + jy, 'LOCURA', hsl(h, 1, 0.55), hsl(h + 90, 1, 0.55), hsl(h + 180, 1, 0.45), hsl(h + 270, 1, 0.45), 1)
    R.setFont('font0')
    R.drawText(320, 42, 'Das Uberleben - hasta 100 jugadores con el celular', c_black, c_black, [90, 90, 90], [90, 90, 90], 1)

    // menu
    const mx = 215, my = 75
    R.drawRectangleColor(0, my + 15 * this.v - 1 + random(2), 430, my + 15 * this.v + 15 - 1 + random(2), c_white, c_white, [192, 192, 192], [192, 192, 192])
    R.halign = 1
    MENU.forEach((item, i) => {
      const val = this.value(item)
      const s = val ? item + ': ' + val : item
      R.drawText(mx, my + i * 15, s, [0, 255, 255], [0, 255, 255], [0, 0, 255], [0, 0, 255], 1)
    })

    // QR + codigo
    R.halign = 1
    if (qrTex) {
      const x0 = 450, y0 = 62, sz = 170
      R.quad(qrTex, [
        [x0, y0, 0, 0, 0],
        [x0 + sz, y0, 0, 1, 0],
        [x0 + sz, y0 + sz, 0, 1, 1],
        [x0, y0 + sz, 0, 0, 1],
      ], [c_white, c_white, c_white, c_white], 1)
    }
    R.color = c_black
    if (net.code) {
      R.drawText(535, 238, 'Escanea y juga!', c_black, c_black, c_black, c_black, 1)
      R.setFont('font1')
      R.drawText(535, 252, net.code, [255, 0, 128], [255, 0, 128], [128, 0, 255], [128, 0, 255], 1)
      R.setFont('font0')
    } else {
      R.drawText(535, 140, net.status || 'Conectando…', c_black, c_black, c_black, c_black, 1)
    }

    // jugadores conectados
    const cl = connectedClients()
    R.halign = 0
    R.drawText(10, 290, 'Jugadores: ' + cl.length + '/' + MAX_PLAYERS + (net.code ? '   (o entra a la pagina /control.html con el codigo)' : ''), c_black, c_black, c_black, c_black, 1)
    const cw = 31, ch = 17
    cl.forEach((c, k) => {
      const col = k % 20, row = Math.floor(k / 20)
      const x = 10 + col * cw, y = 310 + row * (ch + 4)
      const pc = playerColor(c.slot)
      R.drawRectangleColor(x, y, x + cw - 4, y + ch, pc, pc, pc, pc)
      R.halign = 1
      const lum = pc[0] * 0.3 + pc[1] * 0.59 + pc[2] * 0.11
      const tc: RGB = lum > 140 ? c_black : c_white
      R.drawText(x + (cw - 4) / 2, y + 3, String(c.slot + 1), tc, tc, tc, tc, 1, 0.75)
      R.halign = 0
    })

    if (this.msgT > 0) {
      R.halign = 1
      R.drawText(320, 452, this.msg, [200, 0, 0], [200, 0, 0], [120, 0, 0], [120, 0, 0], 1)
    }
    R.halign = 0
    R.color = c_white
  }
}
