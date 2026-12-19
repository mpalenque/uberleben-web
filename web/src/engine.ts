// Mini runtime compatible con Game Maker 6: instancias, alarmas, movimiento, animacion,
// colisiones (precisas por pixel) y orden de eventos por step:
//   alarmas -> teclado -> step -> movimiento/animacion -> colisiones -> draw -> cambio de room
import { sprites, getMask, type SpriteDef } from './assets'
import { Renderer } from './gl'
import { lengthdir_x, lengthdir_y, point_direction, round, type RGB } from './gm'
import * as input from './input'

/** Variables globales de GM. Todo lo no inicializado vale 0 (opcion "uninitialized_as_0"). */
export const G: any = new Proxy({} as Record<string, any>, {
  get: (t, k: string) => (k in t ? t[k] : 0),
})
G.controls = [0, 0, 0, 0, 0, 0, 0, 0]

export let R: Renderer

export function setRenderer(r: Renderer) {
  R = r
}

export interface ObjClass {
  new (): Inst
  objName: string
  parent?: ObjClass
}

let nextId = 100000

export class Inst {
  static objName = 'object'
  static parent?: ObjClass
  id = nextId++
  x = 0
  y = 0
  xprevious = 0
  yprevious = 0
  hspeed = 0
  vspeed = 0
  private _dir = 0
  friction = 0
  depth = 0
  visible = true
  sprite: SpriteDef | null = null
  mask: SpriteDef | null = null
  image_index = 0
  image_speed = 1
  image_angle = 0
  alarm: number[] = new Array(12).fill(-1)
  destroyed = false
  z = 0

  get obj(): ObjClass {
    return this.constructor as ObjClass
  }
  get image_number(): number {
    return this.sprite ? this.sprite.n : 0
  }
  get speed(): number {
    return Math.hypot(this.hspeed, this.vspeed)
  }
  set speed(s: number) {
    const cur = this.speed
    if (cur > 0) this._dir = point_direction(0, 0, this.hspeed, this.vspeed)
    this.hspeed = lengthdir_x(s, this._dir)
    this.vspeed = lengthdir_y(s, this._dir)
  }
  get direction(): number {
    if (this.speed > 0) this._dir = point_direction(0, 0, this.hspeed, this.vspeed)
    return this._dir
  }
  set direction(d: number) {
    const s = this.speed
    this._dir = d
    this.hspeed = lengthdir_x(s, d)
    this.vspeed = lengthdir_y(s, d)
  }
  /** image_single de GM5/6: -1 = animar; otro valor = fijar subimagen y detener. */
  set image_single(v: number) {
    if (v === -1) this.image_speed = 1
    else {
      this.image_index = v
      this.image_speed = 0
    }
  }
  get image_single(): number {
    return this.image_index
  }
  motion_add(dir: number, spd: number) {
    this.hspeed += lengthdir_x(spd, dir)
    this.vspeed += lengthdir_y(spd, dir)
    if (this.speed > 0) this._dir = point_direction(0, 0, this.hspeed, this.vspeed)
  }
  instance_destroy() {
    if (this.destroyed) return
    this.destroyed = true
    this.onDestroy()
  }

  // eventos (se sobreescriben)
  create() {}
  onDestroy() {}
  step() {}
  draw() {}
  onAlarm(_i: number) {}
  animationEnd() {}
  roomStart() {}
  roomEnd() {}
  gameStart() {}
  keyPress(_code: string) {}
  /** pares [objeto, handler] para eventos de colision */
  collisions(): [ObjClass, (other: any) => void][] {
    return []
  }
}

// ------------------------------------------------------------------ rooms
export interface RoomDef {
  name: string
  speed: number
  bg: RGB
  drawBg: boolean
  backgroundImage?: string
  instances: [number, number, ObjClass][]
  creation?: () => void
}

export const game = {
  rooms: [] as RoomDef[],
  room: null as RoomDef | null,
  roomIndex: 0,
  instances: [] as Inst[],
  pending: null as null | { kind: 'goto'; index: number },
  started: false,
  background_color: [0, 0, 0] as RGB,
  ended: false,
}

export function instance_create<T extends Inst>(x: number, y: number, C: new () => T): T {
  const o = new C()
  o.x = x
  o.y = y
  o.xprevious = x
  o.yprevious = y
  game.instances.push(o)
  o.create()
  return o
}

function isA(o: Inst, C: ObjClass): boolean {
  if (o instanceof (C as any)) return true
  let k: ObjClass | undefined = o.obj
  while (k) {
    if (k === C) return true
    k = k.parent
  }
  return false
}

export function instancesOf<T extends Inst>(C: ObjClass): T[] {
  return game.instances.filter((o) => !o.destroyed && isA(o, C)) as T[]
}

export function instance_number(C: ObjClass): number {
  return instancesOf(C).length
}

export function firstOf<T extends Inst>(C: ObjClass): T | null {
  return (instancesOf(C)[0] as T) || null
}

export function room_restart() {
  game.pending = { kind: 'goto', index: game.roomIndex }
}
export function room_goto(index: number) {
  game.pending = { kind: 'goto', index }
}
export function room_goto_next() {
  room_goto(game.roomIndex + 1)
}

export function background_color(): RGB {
  return game.background_color
}

function loadRoom(index: number, first: boolean) {
  const rd = game.rooms[index]
  game.room = rd
  game.roomIndex = index
  game.instances = []
  game.background_color = [rd.bg[0], rd.bg[1], rd.bg[2]]
  for (const [x, y, C] of rd.instances) instance_create(x, y, C)
  rd.creation?.()
  if (first) for (const o of game.instances.slice()) if (!o.destroyed) o.gameStart()
  for (const o of game.instances.slice()) if (!o.destroyed) o.roomStart()
}

export function startGame() {
  game.started = true
  loadRoom(0, true)
}

// ------------------------------------------------------------------ colisiones
interface MaskInfo {
  spr: SpriteDef
  frame: number
  left: number
  top: number
  right: number
  bottom: number
  ox: number // posicion en el mundo del pixel (0,0) de la mascara
  oy: number
}

function maskInfo(o: Inst): MaskInfo | null {
  const spr = o.mask || o.sprite
  if (!spr) return null
  let frame = Math.floor(o.image_index) % spr.n
  if (frame < 0) frame += spr.n
  const ox = round(o.x) - spr.ox
  const oy = round(o.y) - spr.oy
  return {
    spr,
    frame,
    ox,
    oy,
    left: ox + spr.bbox[0],
    top: oy + spr.bbox[1],
    right: ox + spr.bbox[2],
    bottom: oy + spr.bbox[3],
  }
}

export function place_meeting_inst(a: Inst, b: Inst): boolean {
  const ma = maskInfo(a)
  const mb = maskInfo(b)
  if (!ma || !mb) return false
  const l = Math.max(ma.left, mb.left)
  const r = Math.min(ma.right, mb.right)
  const t = Math.max(ma.top, mb.top)
  const btm = Math.min(ma.bottom, mb.bottom)
  if (l > r || t > btm) return false
  // Mascara con transformacion propia (rotacion/escala): se prueba punto a punto contra la mascara de a.
  const hb = (b as any).pointHit as undefined | ((x: number, y: number) => boolean)
  if (hb) {
    const m = ma.spr.precise ? getMask(ma.spr, ma.frame) : null
    for (let y = ma.top; y <= ma.bottom; y++)
      for (let x = ma.left; x <= ma.right; x++) {
        const ax = x - ma.ox, ay = y - ma.oy
        if (m && m[ay * ma.spr.w + ax] !== 1) continue
        if (hb.call(b, x, y)) return true
      }
    return false
  }
  const pa = ma.spr.precise ? getMask(ma.spr, ma.frame) : null
  const pb = mb.spr.precise ? getMask(mb.spr, mb.frame) : null
  if (!pa && !pb) return true
  for (let y = t; y <= btm; y++) {
    for (let x = l; x <= r; x++) {
      const ax = x - ma.ox, ay = y - ma.oy
      const bx = x - mb.ox, by = y - mb.oy
      const ina = pa ? ax >= 0 && ay >= 0 && ax < ma.spr.w && ay < ma.spr.h && pa[ay * ma.spr.w + ax] === 1 : true
      if (!ina) continue
      const inb = pb ? bx >= 0 && by >= 0 && bx < mb.spr.w && by < mb.spr.h && pb[by * mb.spr.w + bx] === 1 : true
      if (inb) return true
    }
  }
  return false
}

/** collision_circle(x,y,r,obj,prec=false,notme): usa la caja (rotada por image_angle) de cada instancia. */
export function collision_circle(x: number, y: number, r: number, C: ObjClass, self: Inst | null): Inst | null {
  for (const o of instancesOf(C)) {
    if (o === self) continue
    const spr = o.mask || o.sprite
    if (!spr) continue
    const l0 = spr.bbox[0] - spr.ox, t0 = spr.bbox[1] - spr.oy
    const r0 = spr.bbox[2] + 1 - spr.ox, b0 = spr.bbox[3] + 1 - spr.oy
    let l = l0, t = t0, rr = r0, b = b0
    if (o.image_angle !== 0) {
      const a = (o.image_angle * Math.PI) / 180
      const c = Math.cos(a), s = Math.sin(a)
      const xs: number[] = [], ys: number[] = []
      for (const [px, py] of [[l0, t0], [r0, t0], [r0, b0], [l0, b0]]) {
        xs.push(px * c + py * s)
        ys.push(-px * s + py * c)
      }
      l = Math.min(...xs); rr = Math.max(...xs); t = Math.min(...ys); b = Math.max(...ys)
    }
    l += o.x; rr += o.x; t += o.y; b += o.y
    const cx = Math.max(l, Math.min(x, rr))
    const cy = Math.max(t, Math.min(y, b))
    if ((cx - x) ** 2 + (cy - y) ** 2 <= r * r) return o
  }
  return null
}

// ------------------------------------------------------------------ step
export function step() {
  input.beginStep()
  const list = () => game.instances.filter((o) => !o.destroyed)

  // alarmas
  for (const o of list()) {
    for (let i = 0; i < 12; i++) {
      if (o.destroyed) break
      if (o.alarm[i] > 0) {
        o.alarm[i] -= 1
        if (o.alarm[i] <= 0) {
          o.alarm[i] = -1
          o.onAlarm(i)
        }
      }
    }
  }
  // eventos de teclado (key press)
  for (const code of [input.vk.enter, input.vk.escape]) {
    if (input.keyboard_check_pressed(code)) for (const o of list()) if (!o.destroyed) o.keyPress(code)
  }
  // step
  for (const o of list()) if (!o.destroyed) o.step()
  // movimiento + animacion
  for (const o of list()) {
    if (o.destroyed) continue
    o.xprevious = o.x
    o.yprevious = o.y
    if (o.friction !== 0) {
      const s = o.speed
      if (s > 0) o.speed = Math.max(0, s - o.friction)
    }
    o.x += o.hspeed
    o.y += o.vspeed
    if (o.sprite && o.image_speed !== 0) {
      o.image_index += o.image_speed
      const n = o.sprite.n
      if (o.image_index >= n) {
        o.image_index -= n
        o.animationEnd()
      } else if (o.image_index < 0) {
        o.image_index += n
        o.animationEnd()
      }
    }
  }
  // colisiones
  for (const o of list()) {
    if (o.destroyed) continue
    for (const [C, handler] of o.collisions()) {
      for (const other of instancesOf(C)) {
        if (o.destroyed) break
        if (other === o || other.destroyed) continue
        if (place_meeting_inst(o, other)) handler(other)
      }
    }
  }
  // draw
  const rd = game.room!
  R.beginFrame(rd.drawBg ? game.background_color : null)
  if (!R.d3d) {
    R.set2D()
    if (rd.backgroundImage) R.drawBackground(rd.backgroundImage, 0, 0)
  }
  const drawList = list()
    .filter((o) => o.visible)
    .sort((a, b) => b.depth - a.depth || a.id - b.id)
  for (const o of drawList) if (!o.destroyed) o.draw()
  R.endFrame()

  game.instances = game.instances.filter((o) => !o.destroyed)

  // cambio de room
  if (game.pending) {
    const p = game.pending
    game.pending = null
    for (const o of game.instances.slice()) o.roomEnd()
    loadRoom(p.index, false)
  }
}

export function spr(name: string): SpriteDef {
  const s = sprites[name]
  if (!s) throw new Error('sprite ' + name)
  return s
}
