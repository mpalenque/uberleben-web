// Carga de assets extraidos del .exe original (ver tools/build_web_assets.py).

export interface SpriteDef {
  name: string
  n: number
  w: number
  h: number
  ox: number
  oy: number
  bbox: [number, number, number, number] // left, top, right, bottom
  precise: boolean
  images: HTMLImageElement[]
  textures: WebGLTexture[]
  masks: (Uint8Array | null)[]
}

export interface FontDef {
  name: string
  texW: number
  texH: number
  glyphs: Map<number, [number, number, number, number, number, number]>
  image: HTMLImageElement
  texture: WebGLTexture | null
  lineH: number
}

export interface Manifest {
  sprites: Record<string, { n: number; w: number; h: number; ox: number; oy: number; bbox: [number, number, number, number]; precise: boolean }>
  sounds: Record<string, { file: string; volume: number; pan: number }>
  fonts: Record<string, { tex_w: number; tex_h: number; glyphs: Record<string, [number, number, number, number, number, number]> }>
  backgrounds: Record<string, { w: number; h: number }>
}

export const sprites: Record<string, SpriteDef> = {}
export const fonts: Record<string, FontDef> = {}
export const backgrounds: Record<string, { image: HTMLImageElement; texture: WebGLTexture | null; w: number; h: number }> = {}
export let manifest: Manifest

const BASE = './assets/'

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const im = new Image()
    im.onload = () => res(im)
    im.onerror = () => rej(new Error('No se pudo cargar ' + url))
    im.src = url
  })
}

export async function loadAll(onProgress: (done: number, total: number) => void): Promise<void> {
  manifest = await (await fetch(BASE + 'manifest.json')).json()
  const jobs: (() => Promise<void>)[] = []

  for (const [name, d] of Object.entries(manifest.sprites)) {
    const def: SpriteDef = { name, ...d, images: [], textures: [], masks: [] }
    sprites[name] = def
    for (let i = 0; i < d.n; i++) {
      const idx = i
      jobs.push(async () => {
        def.images[idx] = await loadImage(`${BASE}sprites/${name}/${String(idx).padStart(2, '0')}.png`)
      })
    }
  }
  for (const [name, f] of Object.entries(manifest.fonts)) {
    jobs.push(async () => {
      const image = await loadImage(`${BASE}fonts/${name}.png`)
      const glyphs = new Map<number, [number, number, number, number, number, number]>()
      for (const [code, g] of Object.entries(f.glyphs)) glyphs.set(Number(code), g)
      const m = glyphs.get(77) // 'M'
      fonts[name] = { name, texW: f.tex_w, texH: f.tex_h, glyphs, image, texture: null, lineH: m ? m[3] : 16 }
    })
  }
  for (const [name, b] of Object.entries(manifest.backgrounds)) {
    jobs.push(async () => {
      const image = await loadImage(`${BASE}backgrounds/${name}.png`)
      backgrounds[name] = { image, texture: null, w: b.w, h: b.h }
    })
  }

  let done = 0
  const total = jobs.length
  const queue = jobs.slice()
  const workers = Array.from({ length: 12 }, async () => {
    while (queue.length) {
      const j = queue.shift()!
      await j()
      done++
      onProgress(done, total)
    }
  })
  await Promise.all(workers)
}

/** Mascara de colision (precisa) de un subimage: 1 = pixel no transparente. */
export function getMask(spr: SpriteDef, frame: number): Uint8Array {
  let m = spr.masks[frame]
  if (m) return m
  const im = spr.images[frame]
  const c = document.createElement('canvas')
  c.width = spr.w
  c.height = spr.h
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(im, 0, 0)
  const data = ctx.getImageData(0, 0, spr.w, spr.h).data
  m = new Uint8Array(spr.w * spr.h)
  for (let i = 0; i < m.length; i++) m[i] = data[i * 4 + 3] > 0 ? 1 : 0
  spr.masks[frame] = m
  return m
}
