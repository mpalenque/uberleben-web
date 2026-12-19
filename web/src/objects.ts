// Port 1:1 de los objetos GML de Uberleben (ver extracted/objects/*.gml).
// Solo el nivel 1 (Snow, global.area = 0) esta portado; el resto de niveles queda bloqueado.
import {
  G, R, Inst, game, instance_create, instancesOf, instance_number, firstOf, room_restart, room_goto, room_goto_next,
  collision_circle, spr, type ObjClass,
} from './engine'
import { spriteTex } from './gl'
import {
  c_white, c_black, c_red, c_blue, c_lime, c_aqua, c_yellow, c_purple, c_gray, c_ltgray, make_color_rgb,
  merge_color, random, dice, round, mid_value, lengthdir_x, lengthdir_y, point_distance, point_direction, gmstring,
  type RGB,
} from './gm'
import { sound_play, sound_loop, sound_stop, sound_stop_all, sound_volume, sound_global_volume } from './audio'
import * as input from './input'
import { vk, ord, keyboard_check, keyboard_check_pressed, joystick_xpos, joystick_ypos, mouse, window_mouse_set } from './input'

// ------------------------------------------------------------------ guardado (loc.dat -> localStorage)
const SAVE_KEY = 'uberleben.loc.dat'

function saveLoc() {
  const v = [
    G.bestmins, G.lastmins, G.bestsecs, G.lastsecs, G.bestt, G.lastt, G.replay, G.bloodon, G.difficulty, G.players,
    G.controls[0], G.controls[1], G.controls[2], G.controls[3], G.controls[4], G.controls[5], G.controls[6], G.controls[7],
    G.spin,
  ]
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(v))
  } catch {
    /* sin almacenamiento */
  }
}

function loadLoc(): boolean {
  let v: number[] | null = null
  try {
    const s = localStorage.getItem(SAVE_KEY)
    if (s) v = JSON.parse(s)
  } catch {
    v = null
  }
  if (!v || v.length < 19) return false
  ;[G.bestmins, G.lastmins, G.bestsecs, G.lastsecs, G.bestt, G.lastt, G.replay, G.bloodon, G.difficulty, G.players] = v
  for (let i = 0; i < 8; i++) G.controls[i] = v[10 + i]
  G.spin = v[18]
  return true
}

// ------------------------------------------------------------------ scripts
/** script start() */
export function start(p: Player) {
  p.color = c_white
  p.z = -240
  p.fric = 0.7
  p.accel = 1
  p.maxspeed = 3.5
  if (p.p === 0) p.color = c_white
  if (p.p === 2) p.color = c_blue
  if (p.p === 3) p.color = c_lime
  if (p.p === 1) p.color = c_red
  if (p.p === 4) p.color = make_color_rgb(251, 119, 0)
  if (p.p === 5) p.color = c_purple
  if (p.p === 6) p.color = c_yellow
}

/** script controlset() */
export function controlset(p: Player) {
  const c = G.controls[p.p]
  if (c === 0) { p.k_up = vk.up; p.k_down = vk.down; p.k_left = vk.left; p.k_right = vk.right }
  if (c === 1) { p.k_right = ord('D'); p.k_left = ord('A'); p.k_up = ord('W'); p.k_down = ord('S') }
  if (c === 2) { p.k_right = ord('L'); p.k_left = ord('J'); p.k_up = ord('I'); p.k_down = ord('K') }
  if (c === 3) { p.joystick = 1; p.jid = 1 }
  if (c === 4) { p.joystick = 1; p.jid = 2 }
  if (c === 5) { p.k_right = vk.numpad3; p.k_left = vk.numpad1; p.k_up = vk.numpad5; p.k_down = vk.numpad2 }
  if (c === 6) { p.joystick = 2 }
}

export type Dir = 'left' | 'right' | 'up' | 'down'
/** scripts press()/release(): 1 = recien presionado, 2 = mantenido, -1 = recien soltado, 0 = nada */
function press(p: Player, k: Dir) {
  if (p[k] === 1) p[k] = 2
  else if (p[k] <= 0) p[k] = 1
}
function release(p: Player, k: Dir) {
  if (p[k] === -1) p[k] = 0
  else if (p[k] > 0) p[k] = -1
}

function holeSpriteForArea() {
  // Solo Snow esta portado.
  return spr('spr_holes')
}

// ------------------------------------------------------------------ holes
export class Holes extends Inst {
  static objName = 'holes'
  s = 0
  ss = ''
  ko = 0
  create() {
    this.sprite = holeSpriteForArea()
    this.z = -3000
    this.image_single = Math.floor(random(this.image_number))
    this.alarm[0] = 1
  }
  onAlarm(i: number) {
    if (i !== 0) return
    if (this.sprite === spr('spr_holes')) {
      const f = this.image_single
      const x = this.x, y = this.y
      if (f === 0) {
        instance_create(x + 57, y + 19, Tinyhole)
        instance_create(x + 174, y + 216, Tinyhole)
        instance_create(x + 266, y + 95, Tinyhole)
      }
      if (f === 1) {
        instance_create(x + 175, y + 11, Tinyhole)
        instance_create(x + 89, y + 237, Tinyhole)
      }
      if (f === 2) instance_create(x + 178, y + 45, Tinyhole)
      if (f === 6) instance_create(x + 284, y + 121, Tinyhole)
      if (f === 12) instance_create(x + 242, y + 131, Tinyhole)
      if (f === 20) instance_create(x + 199, y + 26, Tinyhole)
      if (f === 36) instance_create(x + 233, y + 46, Tinyhole)
    }
  }
  step() {
    this.z += G.speeds
    if (this.z > 0 && G.replay === 0) {
      this.instance_destroy()
      return
    }
    const frames = ['spr_cframe', 'spr_sandyframe', 'spr_jframe', 'spr_sframe', 'spr_dframe', 'spr_lframe']
    if (this.z === -240 && !frames.includes(this.sprite!.name)) {
      this.s = round(random(2))
      if (this.s === 0) this.ss = 's_pass'
      if (this.s === 1) this.ss = 's_pass2'
      if (this.s === 2) this.ss = 's_pass3'
      sound_volume(this.ss, random(1))
      sound_play(this.ss)
    }
  }
  draw() {
    if (this.z < 0) R.drawFloor(0, 0, this.z, 320, 240, this.z, spriteTex(this.sprite!, this.image_single), 0.625, 0.9375)
    if (this.sprite === spr('spr_landing'))
      R.drawWall(100, 5, this.z, 100 + 128, 4, this.z + 40, spriteTex(spr('spr_door'), 0), 1, 1)
  }
}

// ------------------------------------------------------------------ tinyhole (punto invisible que da anillo)
export class Tinyhole extends Inst {
  static objName = 'tinyhole'
  create() {
    this.sprite = spr('spr_get')
    this.visible = false
    this.z = -3000
    this.image_angle = random(360)
    this.image_single = random(this.image_number)
  }
  step() {
    this.z += G.speeds
    if (this.z > -150) this.instance_destroy()
  }
}

// ------------------------------------------------------------------ coin (anillo dorado)
export class Coin extends Inst {
  static objName = 'coin'
  create() {
    this.sprite = spr('ring')
    this.z = -2600
    this.image_angle = random(360)
    this.image_single = random(this.image_number)
  }
  step() {
    this.z += G.speeds
    if (this.z > -150) this.instance_destroy()
  }
  draw() {
    R.color = c_white
    R.drawFloor(this.x - 8, this.y - 8, this.z, this.x + 8, this.y + 8, this.z, spriteTex(this.sprite!, this.image_single), 1, 1)
  }
}

// ------------------------------------------------------------------ air (copos de nieve)
export class Air extends Inst {
  static objName = 'air'
  t = 0
  size = 0
  create() {
    this.sprite = spr('spr_air')
    this.t = random(20)
    this.z = -2600
    this.image_single = random(this.image_number)
    this.size = random(8)
  }
  step() {
    if (G.d === 1) this.z -= 10
    this.z += G.speeds
    if (this.z > 0) this.instance_destroy()
  }
  draw() {
    R.color = c_white
    R.drawFloor(this.x, this.y, this.z, this.x + this.size, this.y + this.size, this.z, spriteTex(this.sprite!, this.image_single), 1, 1)
  }
}

// ------------------------------------------------------------------ ring (destello al juntar anillo)
export class Ring extends Inst {
  static objName = 'ring'
  t = 0
  a = 1
  create() {
    this.sprite = spr('ring')
    this.z = -240
    this.a = 1
  }
  step() {
    this.t = mid_value(this.t, 32, 0.3)
    this.a -= 0.05
    if (this.a < 0) this.instance_destroy()
  }
  draw() {
    R.alpha = this.a
    R.drawFloor(this.x - this.t, this.y - this.t, this.z, this.x + this.t, this.y + this.t, this.z, spriteTex(this.sprite!, this.image_single), 1, 1)
    R.alpha = 1
  }
}

// ------------------------------------------------------------------ blood
export class Blood extends Inst {
  static objName = 'blood'
  zs = 0
  create() {
    this.sprite = spr('blood')
    this.image_speed = 0.1 + random(0.3)
    this.zs = -20 + random(40)
    this.direction = random(360)
    this.speed = random(5)
    this.friction = 0.1
  }
  step() {
    this.z += this.zs
    this.zs -= 0.5
  }
  animationEnd() {
    this.instance_destroy()
  }
  draw() {
    R.color = c_white
    R.drawFloor(this.x, this.y, this.z, this.x + 5, this.y + 5, this.z, spriteTex(this.sprite!, this.image_single), 1, 1)
  }
}

// ------------------------------------------------------------------ fadein
export class Fadein extends Inst {
  static objName = 'fadein'
  a = 1
  create() {
    this.sprite = spr('spr_black')
    this.depth = -1000
    this.a = 1
  }
  step() {
    this.a -= 0.1
    if (this.a < 0) this.instance_destroy()
  }
  draw() {
    R.alpha = this.a
    R.color = c_white
    R.drawFloor(0, 0, this.z - 3, 480, 640, this.z - 3, spriteTex(this.sprite!, this.image_single), 1, 1)
    R.alpha = 1
  }
}

// ------------------------------------------------------------------ player
export class Player extends Inst {
  static objName = 'player'
  p = 0
  color: RGB = c_white
  fric = 0.7
  accel = 1
  maxspeed = 3.5
  dead = 0
  win = 0
  fall = 0
  str = 0
  zspeed = 0
  anim = 0
  s = 0
  joystick = 0
  jid = 0
  k_right = ''
  k_left = ''
  k_up = ''
  k_down = ''
  left = 0
  right = 0
  up = 0
  down = 0
  mx = 0
  mxx = 0
  my = 0
  myy = 0
  e = 0

  create() {
    this.sprite = spr('spr_guy')
    this.mask = spr('playermask')
    this.depth = -1
    start(this)
  }

  /** Entrada de una direccion (teclado / joystick / mouse), igual que en el original. */
  inputDir(d: Dir): boolean {
    const e = this.e
    const j = this.joystick
    if (d === 'right') return (j === 0 && keyboard_check(this.k_right)) || (j === 1 && joystick_xpos(this.jid) > 0.5) || (j === 2 && mouse.x > 320 + e)
    if (d === 'left') return (j === 0 && keyboard_check(this.k_left)) || (j === 1 && joystick_xpos(this.jid) < -0.5) || (j === 2 && mouse.x < 320 - e)
    if (d === 'up') return (j === 0 && keyboard_check(this.k_up)) || (j === 1 && joystick_ypos(this.jid) < -0.5) || (j === 2 && mouse.y < 240 - e)
    return (j === 0 && keyboard_check(this.k_down)) || (j === 1 && joystick_ypos(this.jid) > 0.5) || (j === 2 && mouse.y > 240 + e)
  }

  protected die() {
    this.dead = 1
    this.sprite = spr('spr_hurt')
    sound_play('s_hit')
  }

  step() {
    const cam = firstOf<Camera>(Camera)!
    // (choque con rayos: solo existe en Lush Mine)

    if (this.win === 1) this.accel = 0.5
    if (this.fall === 1) this.z -= 10

    // precedencia GML: x<8 or x>312 or y<8 or (y>232 and dead=0)
    if (this.x < 8 || this.x > 320 - 8 || this.y < 8 || (this.y > 240 - 8 && this.dead === 0)) this.die()
    if (this.dead === 1) this.zspeed = -G.speeds

    if (this.joystick === 2) {
      this.mx = mouse.x - this.mxx
      this.mxx = mouse.x
      this.my = mouse.y - this.myy
      this.myy = mouse.y
    }
    this.e = 10
    this.z -= this.zspeed
    for (const d of ['right', 'left', 'up', 'down'] as Dir[]) {
      if (this.inputDir(d)) press(this, d)
      else release(this, d)
    }

    if (this.dead === 0) {
      // precedencia GML: left=1 or right=1 or up=1 or (down=1 and fight=1)
      if (this.left === 1 || this.right === 1 || this.up === 1 || (this.down === 1 && G.fight === 1)) {
        for (const o of instancesOf<Player>(Player)) {
          if (o.id !== this.id && point_distance(o.x, o.y, this.x, this.y) < 10 && o.dead === 0 && o.z === this.z) {
            o.image_single = 0
            o.image_single = -1
            o.sprite = spr('spr_hit')
            if (o.win === 1) {
              o.fall = 1
              o.win = 0
            }
            o.s = round(random(2))
            if (o.s === 0) sound_play('s_punch')
            if (o.s === 1) sound_play('s_punch2')
            if (o.s === 2) sound_play('s_punch3')
            this.image_single = 0
            this.image_single = -1
            if (this.win === 0) this.sprite = spr('spr_punch')
            o.motion_add(point_direction(o.x, o.y, this.x, this.y) - 180, 12 - point_distance(o.x, o.y, this.x, this.y) + this.str)
          }
        }
      }

      if (this.left > 0 && this.hspeed > -this.maxspeed) {
        if (G.spin === 3) cam.ddaccel -= 0.2 / G.players
        this.motion_add(cam.dd + 180 - 90, -this.accel)
      }
      if (this.right > 0 && this.hspeed < this.maxspeed) {
        if (G.spin === 3) cam.ddaccel += 0.2 / G.players
        this.motion_add(cam.dd - 90, -this.accel)
      }
      if (this.up > 0 && this.vspeed > -this.maxspeed) this.motion_add(cam.dd + 90 - 90, -this.accel)
      if (this.down > 0 && this.vspeed < this.maxspeed) this.motion_add(cam.dd + 270 - 90, -this.accel)
    }

    this.speed = this.speed * this.fric

    const col = collision_circle(this.x, this.y, 1.3, Coin, null)
    if (col && col.z > -260 && col.z < -220) {
      col.instance_destroy()
      sound_play('s_coin')
      this.str += 1
      this.maxspeed += 0.1
      this.accel += 0.005
    }
  }

  collisions(): [ObjClass, (o: any) => void][] {
    return [
      [Tinyhole, (o: Tinyhole) => {
        if (o.z === -240 && this.dead === 0) {
          this.str += 3
          this.maxspeed += 0.3
          this.accel += 0.03
          sound_play('s_got')
          instance_create(this.x + 8, this.y + 8, Ring)
        }
      }],
      [Holes, (o: Holes) => {
        if (o.z < 0 && o.sprite === spr('spr_landing') && this.sprite !== spr('spr_parachute') && this.dead === 0 && this.fall === 0) {
          this.sprite = spr('spr_parachute')
          this.win = 1
          G.speeds = 5
          this.image_speed = 0.3 + random(0.5)
        }
        if ((o.z === -240 || (o.z > this.z - 10 && o.z < this.z + 10)) && this.dead === 0) {
          this.fall = 0
          this.dead = 1
          this.z = o.z + 10
          if (this.sprite === spr('spr_parachute') && o.sprite === spr('spr_landing')) this.sprite = spr('spr_land')
          else {
            this.sprite = G.bloodon === 0 ? spr('spr_hurtnoblood') : spr('spr_hurt')
            sound_play('s_hit')
            if (o.ko > 0) this.visible = false
            if (G.bloodon === 1) {
              const n = 40 + this.str * 3 + o.ko
              for (let i = 0; i < n; i++) {
                const b = instance_create(this.x, this.y, Blood)
                b.z = this.z
              }
            }
          }
        }
        if (this.dead === 1) this.zspeed = -G.speeds
      }],
    ]
  }

  animationEnd() {
    if (this.sprite === spr('spr_parachute')) this.image_single = this.image_number - 1
    else if (this.dead === 0) this.sprite = spr('spr_guy')
  }

  draw() {
    const cam = firstOf<Camera>(Camera)!
    R.transformIdentity()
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

// ------------------------------------------------------------------ camera (controlador del nivel)
export class Camera extends Inst {
  static objName = 'camera'
  dd = 0
  ddaccel = 0
  acceltarget = 0
  rewt = 0
  rew = 0
  ddd = 0
  sz = 0
  time = 0
  flashy = 0
  shock = 0
  sgo = 0
  snd = ''
  xxx = 0
  yyy = 0
  xx = 0
  yy = 0
  no = 0
  d = 0
  j = 0
  color: RGB = c_white
  colors: RGB[] = []
  // replay: trayectoria de cada jugador [x, y, sz]
  paths: [number, number, number][][] = [[], [], [], [], [], [], []]

  roomStart() {
    if (G.spinchoose === 1) G.spin = dice(5)
    this.dd = -90
    if (G.spin === 2) {
      if (dice(1) === 0) this.ddaccel = -1 - random(1)
      else this.ddaccel = 1 + random(1)
    }
    if (G.spin === 1) this.dd = random(360)

    instance_create(this.x, this.y, Fadein)
    sound_stop_all()
    G.d = 0
    if (G.enddis === 4) this.alarm[2] = 99999999999999
    else this.alarm[2] = 2300 + G.enddis * 700
    this.alarm[3] = this.alarm[2] - 140

    sound_loop('s_fall')
    R.d3dStart()
    this.time = 50
    this.alarm[0] = this.time
    this.alarm[1] = 20
    G.speeds = 20
    for (let k = 0; k < Math.max(1, Math.min(7, G.players)); k++) {
      const pl = instance_create(130 + 10 * k, 120, Player)
      if (k > 0) {
        pl.p = k
        start(pl)
      }
      controlset(pl)
      this.colors[k] = pl.color
      if (k === 0) this.color = pl.color
    }
    input.mouse.wantLock = instancesOf<Player>(Player).some((p) => p.joystick === 2)
  }

  roomEnd() {
    sound_stop('s_lava')
    sound_stop('s_rain')
  }

  onAlarm(i: number) {
    if (i === 3) this.alarm[0] = 999999
    if (i === 2) {
      G.d = 1
      const h = instance_create(0, 0, Holes)
      h.sprite = spr('spr_landing')
      h.image_single = 0
    }
    if (i === 1) {
      if (G.area === 0 && G.d === 0) {
        const h = instance_create(0, 0, Holes)
        h.sprite = spr('spr_sframe')
        h.image_single = random(h.image_number)
      }
      if (G.replay === 1) {
        for (const pl of instancesOf<Player>(Player)) {
          if (pl.dead === 0) this.paths[pl.p].push([pl.x, pl.y, this.sz])
        }
      }
      this.alarm[1] = 5
      this.j = instancesOf<Player>(Player).some((p) => p.joystick === 2) ? 1 : 0
      if (this.j === 1) window_mouse_set(320, 240)
    }
    if (i === 0) {
      instance_create(0, 0, Holes)
      instance_create(random(310), random(230), Coin)
      this.alarm[0] = this.time
      if (this.time > 19) this.time -= 0.4
      if (G.area === 0) game.background_color = merge_color(game.background_color, c_black, 0.01)
    }
  }

  step() {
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

    this.sz -= G.speeds
    if (this.sz > 0) room_restart()
    if (G.speeds < 0 && G.replay === 0) room_restart()
    if (G.area === 0) instance_create(random(320), random(240), Air)

    if (this.flashy > 0) this.flashy -= 1
    if (this.sgo > -1) this.sgo -= 1
    if (this.sgo === 0 && this.snd) sound_play(this.snd)
  }

  draw() {
    this.xx = 0
    this.yy = 0
    this.no = 0
    for (const pl of instancesOf<Player>(Player)) {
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
    R.setFog(true, game.background_color, 0, 3000)
    R.setProjection(
      this.xxx + lengthdir_x(5, this.dd), this.yyy + lengthdir_y(5, this.dd) + 1, 0,
      this.xxx, this.yyy, -3000,
      0, 0, 1,
    )

    if (this.no === 0 && G.speeds > -45) G.speeds -= 1

    R.drawBlock(0, 0, 100, 320, 240, -3000, spriteTex(spr('spr_block'), G.area), 1, 1)

    this.d += 1

    if (G.replay === 1 && this.no === 0) {
      instancesOf<Player>(Player).forEach((pl) => {
        R.color = pl.color
        R.lineStrip(this.paths[pl.p].map(([x, y, c]) => [x, y, c - this.sz] as [number, number, number]))
      })
    }
    R.color = c_white
  }

  keyPress(code: string) {
    if (code === vk.escape) room_goto(0) // action_another_room(title)
    if (code === vk.enter) room_restart()
  }
}

// ------------------------------------------------------------------ timer (HUD)
export class Timer extends Inst {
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
    saveLoc()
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

  draw() {
    // el original incrementa el contador dos veces por frame (al principio y al final del draw)
    this.tick()
    this.no = instancesOf<Player>(Player).filter((p) => p.dead === 0).length
    R.setOrtho(0, 0, 640, 480)
    R.setFont('font0')
    R.halign = 0
    R.color = G.area === 0 ? c_black : c_white
    const str = gmstring(this.mins) + ':' + gmstring(this.secs) + ':' + gmstring(round(this.t * 1.5))
    const str2 = gmstring(G.lastmins) + ':' + gmstring(G.lastsecs) + ':' + gmstring(round(G.lastt * 1.5))
    R.drawText(2, 2, str + '#' + str2)
    if (this.no === 0) {
      const str3 = gmstring(G.bestmins) + ':' + gmstring(G.bestsecs) + ':' + gmstring(round(G.bestt * 1.5))
      R.drawText(2, 24, '#Best: ' + str3 + '#Press <Enter> to skip')
    }
    R.color = c_white
    this.tick()
  }
}

// ------------------------------------------------------------------ title (menu)
export class Title extends Inst {
  static objName = 'title'
  v = 13
  gv = 0 // variable de instancia: vale 1 solo tras game_start (al volver al menu muestra -100, como el original)
  i = 0

  gameStart() {
    G.enddis = 0
    this.gv = 1
    for (let i = 0; i < 7; i++) G.controls[i] = i
    G.players = 2
    sound_loop('s_fall')
  }

  roomStart() {
    sound_stop_all()
    R.d3dEnd()
    loadLoc()
    G.area = 0 // solo Snow esta portado
    this.v = 13
  }

  roomEnd() {
    G.spinchoose = G.spin === 6 ? 1 : 0
  }

  step() {
    if (keyboard_check_pressed(vk.down)) {
      this.v += 1
      if (this.v > 14) this.v = -3
    }
    if (keyboard_check_pressed(vk.up)) {
      this.v -= 1
      if (this.v < -3) this.v = 14
    }
    const v = this.v
    if (keyboard_check_pressed(vk.enter) || keyboard_check_pressed(vk.right)) {
      sound_play('s_beep')
      if (v === -3) { G.spin += 1; if (G.spin > 6) G.spin = 0 }
      if (v === -2) { G.bloodon += 1; if (G.bloodon > 1) G.bloodon = 0 }
      if (v === -1) { G.replay += 1; if (G.replay > 1) G.replay = 0 }
      if (v === 0) { G.players += 1; if (G.players > 7) G.players = 1 }
      if (v > 0 && v < 8) { G.controls[v - 1] += 1; if (G.controls[v - 1] > 6) G.controls[v - 1] = 0 }
      if (v === 8) { G.fight += 1; if (G.fight > 1) G.fight = 0 }
      // v === 9: nivel. Solo Snow esta portado: queda fijo.
      if (v === 10) { G.enddis += 1; if (G.enddis > 4) G.enddis = 0 }
      if (v === 12) toggleFullscreen()
      if (v === 11) { this.gv += 0.025; if (this.gv > 1) this.gv = 0.5; sound_global_volume(this.gv) }
      if (v === 13) room_goto_next()
      if (v === 14) quitGame()
    }
    if (keyboard_check_pressed(vk.left)) {
      sound_play('s_beep2')
      if (v === -3) { G.spin -= 1; if (G.spin < 0) G.spin = 6 }
      if (v === -2) { G.bloodon += 1; if (G.bloodon > 1) G.bloodon = 0 }
      if (v === -1) { G.replay += 1; if (G.replay > 1) G.replay = 0 }
      if (v === 0) { G.players -= 1; if (G.players < 1) G.players = 7 }
      if (v > 0 && v < 8) { G.controls[v - 1] -= 1; if (G.controls[v - 1] < 0) G.controls[v - 1] = 6 }
      if (v === 8) { G.fight += 1; if (G.fight > 1) G.fight = 0 }
      if (v === 10) { G.enddis -= 1; if (G.enddis < 0) G.enddis = 4 }
      if (v === 12) toggleFullscreen()
      if (v === 11) { this.gv -= 0.025; if (this.gv < 0.5) this.gv = 1; sound_global_volume(this.gv) }
    }
  }

  draw() {
    R.setFont('font1')
    R.halign = 1
    R.drawText(320 - 1 + random(2), 50 - 1 + random(2), 'Das Uberleben#Dem GroBen Sprung', c_aqua, c_aqua, c_blue, c_blue, 1)

    R.setFont('font0')
    R.drawText(320, 110, '#Collect rings to increase speed and punching strength#Tap in a direction near an opponent to attack him#Press <Enter> to restart the level quickly', c_black, c_black, c_gray, c_gray, 1)

    R.color = c_white
    const names = ['Arrow Keys', 'WASD', 'IJKL', 'Joystick 1', 'Joystick 2', 'Numpad (5123)', 'Mouse']
    const cont = [0, 1, 2, 3, 4, 5, 6].map((i) => names[G.controls[i]] ?? '')
    const de = G.fight === 1 ? 'ON' : 'Off'
    const fs = document.fullscreenElement ? 'ON' : 'Off'
    const lvl = ['Snow', 'Tree', 'Death Star', 'Molten', 'Dry Storm', 'Lush Mine'][G.area]
    const endis = ['Easy', 'Medium', 'Hard', 'Ridiculous', 'Endless'][G.enddis]
    const replayon = G.replay === 1 ? 'ON' : 'Off'
    const bn = G.bloodon === 1 ? 'ON' : 'Off'
    const sn = ['Off', 'Static', 'Constant', 'Player Guided', 'Random', 'Spastic', 'Random Spin Selection'][G.spin]

    R.color = c_black
    const str = gmstring(G.bestmins) + ':' + gmstring(G.bestsecs) + ':' + gmstring(round(G.bestt * 1.5))
    const str2 = gmstring(G.lastmins) + ':' + gmstring(G.lastsecs) + ':' + gmstring(round(G.lastt * 1.5))
    R.halign = 0
    R.drawText(2, 2, 'BEST: ' + str + '#LAST: ' + str2)
    R.halign = 1

    R.color = c_yellow
    const v = this.v
    R.drawRectangleColor(0, 240 + 15 * v - 1 + random(2), 639, 256 + 15 * v - 1 + random(2), c_white, c_white, c_ltgray, c_ltgray)
    R.drawText(
      320,
      240 - 45,
      'Spin: ' + sn + '#Blood: ' + bn + '#Replay: ' + replayon + '#Players: ' + gmstring(G.players) +
        '#P1 Controls: ' + cont[0] + '#P2 Controls: ' + cont[1] + '#P3 Controls: ' + cont[2] + '#P4 Controls: ' + cont[3] +
        '#P5 Controls: ' + cont[4] + '#P6 Controls: ' + cont[5] + '#P7 Controls: ' + cont[6] + '#Fighting: ' + de +
        '#Level: ' + lvl + '#Cave Length Difficulty: ' + endis + '#Master Volume: ' + gmstring((this.gv * 2 - 1) * 100) +
        '#Fullscreen: ' + fs + '#Play#Quit',
      c_aqua, c_aqua, c_blue, c_blue, 1,
    )
  }

  keyPress(code: string) {
    if (code === vk.escape) quitGame()
  }
}

function toggleFullscreen() {
  const el = document.getElementById('wrap')!
  if (document.fullscreenElement) document.exitFullscreen()
  else el.requestFullscreen?.()
}

function quitGame() {
  game.ended = true
}

export const unused = { instance_number, c_red, room_restart }
