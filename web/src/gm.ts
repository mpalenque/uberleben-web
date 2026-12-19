// Funciones y constantes equivalentes a las de Game Maker 6 que usa Uberleben.

export type RGB = [number, number, number] // 0..255

export const c_white: RGB = [255, 255, 255]
export const c_black: RGB = [0, 0, 0]
export const c_red: RGB = [255, 0, 0]
export const c_blue: RGB = [0, 0, 255]
export const c_lime: RGB = [0, 255, 0]
export const c_aqua: RGB = [0, 255, 255]
export const c_yellow: RGB = [255, 255, 0]
export const c_purple: RGB = [128, 0, 128]
export const c_maroon: RGB = [128, 0, 0]
export const c_gray: RGB = [128, 128, 128]
export const c_ltgray: RGB = [192, 192, 192]

export function make_color_rgb(r: number, g: number, b: number): RGB {
  return [r, g, b]
}

/** GM usa Round de Delphi (redondeo bancario). */
export function round(x: number): number {
  const f = Math.floor(x)
  const d = x - f
  if (d > 0.5) return f + 1
  if (d < 0.5) return f
  return f % 2 === 0 ? f : f + 1
}

export function merge_color(a: RGB, b: RGB, amount: number): RGB {
  return [
    round(a[0] * (1 - amount) + b[0] * amount),
    round(a[1] * (1 - amount) + b[1] * amount),
    round(a[2] * (1 - amount) + b[2] * amount),
  ]
}

export function random(n: number): number {
  return Math.random() * n
}

/** script dice(n) = round(random(n)) */
export function dice(n: number): number {
  return round(random(n))
}

/** script mid_value(a,b,f) */
export function mid_value(a: number, b: number, f: number): number {
  return a + f * (b - a)
}

const DEG = Math.PI / 180

export function lengthdir_x(len: number, dir: number): number {
  return len * Math.cos(dir * DEG)
}

export function lengthdir_y(len: number, dir: number): number {
  return -len * Math.sin(dir * DEG)
}

export function point_distance(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x2 - x1, y2 - y1)
}

export function point_direction(x1: number, y1: number, x2: number, y2: number): number {
  let d = Math.atan2(-(y2 - y1), x2 - x1) / DEG
  if (d < 0) d += 360
  return d
}

/** string() de GM para reales: enteros sin decimales, si no hasta 2 decimales. */
export function gmstring(v: number): string {
  if (Number.isInteger(v)) return String(v)
  const r = Math.round(v * 100) / 100
  return Number.isInteger(r) ? String(r) : r.toFixed(2)
}
