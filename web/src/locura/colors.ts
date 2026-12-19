// Colores de jugador: los 7 originales (en el mismo orden que start.gml) y 93 mas, bien distintos.
import type { RGB } from '../gm'

const ORIGINAL: RGB[] = [
  [255, 255, 255], // P1 blanco
  [255, 0, 0], // P2 rojo
  [0, 0, 255], // P3 azul
  [0, 255, 0], // P4 lima
  [251, 119, 0], // P5 naranja
  [128, 0, 128], // P6 violeta
  [255, 255, 0], // P7 amarillo
]

export function hsl(h: number, s: number, l: number): RGB {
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

const cache: RGB[] = []

/** Color del jugador del lugar `slot` (0..99). */
export function playerColor(slot: number): RGB {
  if (slot < ORIGINAL.length) return ORIGINAL[slot]
  if (cache[slot]) return cache[slot]
  const k = slot - ORIGINAL.length
  const hue = (k * 137.508 + 15) % 360 // angulo dorado: tonos bien repartidos
  const light = [0.55, 0.38, 0.72][k % 3]
  const sat = [1, 0.85, 0.65][Math.floor(k / 3) % 3]
  const c = hsl(hue, sat, light)
  cache[slot] = c
  return c
}

export function cssColor(c: RGB): string {
  return `rgb(${c[0]},${c[1]},${c[2]})`
}
