// Renderer WebGL2 que imita las funciones d3d_* y de dibujo 2D de Game Maker 6.
// - Proyeccion: d3d_set_projection = lookAt mano izquierda (Direct3D), fov 45, aspect 4/3, znear 1, zfar 32000.
// - Niebla lineal por pixel (d3d_set_fog) sobre la profundidad en espacio de vista.
// - Alpha test (pixeles con alpha 0 no escriben profundidad), filtrado nearest, sin culling.

import type { RGB } from './gm'
import { sprites, fonts, backgrounds, type SpriteDef, type FontDef } from './assets'

const VS = `#version 300 es
in vec3 aPos; in vec2 aUV; in vec4 aCol;
uniform mat4 uVP; uniform mat4 uV;
out vec2 vUV; out vec4 vCol; out float vDepth;
void main(){
  vec4 p = vec4(aPos, 1.0);
  gl_Position = uVP * p;
  vDepth = (uV * p).z;
  vUV = aUV; vCol = aCol;
}`

const FS = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform int uFog; uniform vec3 uFogCol; uniform vec2 uFogRange;
in vec2 vUV; in vec4 vCol; in float vDepth;
out vec4 o;
void main(){
  vec4 t = texture(uTex, vUV) * vCol;
  if (t.a <= 0.0) discard;
  if (uFog == 1) {
    float f = clamp((uFogRange.y - vDepth) / (uFogRange.y - uFogRange.x), 0.0, 1.0);
    t.rgb = mix(uFogCol, t.rgb, f);
  }
  o = t;
}`

type Mat = number[] // 16, fila-mayor (row-major)

function mul(a: Mat, b: Mat): Mat {
  const r = new Array(16).fill(0)
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      let s = 0
      for (let k = 0; k < 4; k++) s += a[i * 4 + k] * b[k * 4 + j]
      r[i * 4 + j] = s
    }
  return r
}
function ident(): Mat {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
}
function toGL(m: Mat): Float32Array {
  const r = new Float32Array(16)
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) r[j * 4 + i] = m[i * 4 + j]
  return r
}

const FLOATS = 9 // x y z u v r g b a
const MAXQ = 4096

export class Renderer {
  gl: WebGL2RenderingContext
  prog: WebGLProgram
  vbo: WebGLBuffer
  ibo: WebGLBuffer
  data = new Float32Array(MAXQ * 4 * FLOATS)
  nq = 0
  white: WebGLTexture
  curTex: WebGLTexture | null = null
  uVP: WebGLUniformLocation
  uV: WebGLUniformLocation
  uFog: WebGLUniformLocation
  uFogCol: WebGLUniformLocation
  uFogRange: WebGLUniformLocation

  // estado tipo GM
  color: RGB = [255, 255, 255]
  alpha = 1
  halign = 0 // 0 izq, 1 centro, 2 der
  font: FontDef | null = null
  world: Mat = ident()
  d3d = false
  vp: Mat = ident()
  view: Mat = ident()
  fogOn = false
  fogCol: RGB = [0, 0, 0]
  fogStart = 0
  fogEnd = 1
  additive = false
  fov = 45 // grados (GM6 usa 45)

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, depth: true, alpha: false, premultipliedAlpha: false })
    if (!gl) throw new Error('Este navegador no soporta WebGL2')
    this.gl = gl
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader')
      return s
    }
    const p = gl.createProgram()!
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS))
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS))
    gl.bindAttribLocation(p, 0, 'aPos')
    gl.bindAttribLocation(p, 1, 'aUV')
    gl.bindAttribLocation(p, 2, 'aCol')
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link')
    this.prog = p
    gl.useProgram(p)
    this.uVP = gl.getUniformLocation(p, 'uVP')!
    this.uV = gl.getUniformLocation(p, 'uV')!
    this.uFog = gl.getUniformLocation(p, 'uFog')!
    this.uFogCol = gl.getUniformLocation(p, 'uFogCol')!
    this.uFogRange = gl.getUniformLocation(p, 'uFogRange')!
    gl.uniform1i(gl.getUniformLocation(p, 'uTex'), 0)

    this.vbo = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo)
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW)
    const st = FLOATS * 4
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, st, 0)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, st, 12)
    gl.enableVertexAttribArray(2)
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, st, 20)
    const idx = new Uint16Array(MAXQ * 6)
    for (let i = 0; i < MAXQ; i++) {
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6)
    }
    this.ibo = gl.createBuffer()!
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW)

    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
    this.white = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, this.white)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]))
    this.texParams()

    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    gl.disable(gl.CULL_FACE)
    gl.depthFunc(gl.LEQUAL)
    this.set2D()
  }

  private texParams() {
    const gl = this.gl
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT)
  }

  makeTexture(img: TexImageSource): WebGLTexture {
    const gl = this.gl
    const t = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
    this.texParams()
    return t
  }

  uploadAll() {
    for (const s of Object.values(sprites)) s.textures = s.images.map((im) => this.makeTexture(im))
    for (const f of Object.values(fonts)) f.texture = this.makeTexture(f.image)
    for (const b of Object.values(backgrounds)) b.texture = this.makeTexture(b.image)
  }

  // ---------------------------------------------------------------- frame / estado
  beginFrame(bg: RGB | null) {
    const gl = this.gl
    this.nq = 0
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
    gl.depthMask(true)
    if (bg) gl.clearColor(bg[0] / 255, bg[1] / 255, bg[2] / 255, 1)
    else gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    this.color = [255, 255, 255]
    this.alpha = 1
    this.world = ident()
    this.additive = false
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    if (this.d3d) {
      gl.enable(gl.DEPTH_TEST)
    } else {
      this.set2D()
    }
  }

  endFrame() {
    this.flush()
  }

  d3dStart() {
    this.d3d = true
  }
  d3dEnd() {
    this.d3d = false
    this.fogOn = false
    this.set2D()
  }

  /** Proyeccion ortogonal 2D de la room (640x480). */
  set2D(w = 640, h = 480) {
    this.flush()
    const gl = this.gl
    const P: Mat = [2 / w, 0, 0, -1, 0, -2 / h, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1]
    this.vp = P
    this.view = ident()
    gl.uniformMatrix4fv(this.uVP, false, toGL(P))
    gl.uniformMatrix4fv(this.uV, false, toGL(ident()))
    gl.disable(gl.DEPTH_TEST)
    this.applyFog(false)
  }

  /** d3d_set_projection(xfrom,yfrom,zfrom,xto,yto,zto,xup,yup,zup) */
  setProjection(fx: number, fy: number, fz: number, tx: number, ty: number, tz: number, ux: number, uy: number, uz: number) {
    this.flush()
    const gl = this.gl
    let zx = tx - fx, zy = ty - fy, zz = tz - fz
    let l = Math.hypot(zx, zy, zz)
    zx /= l; zy /= l; zz /= l
    // xaxis = normalize(cross(up, zaxis))
    let xx = uy * zz - uz * zy, xy = uz * zx - ux * zz, xz = ux * zy - uy * zx
    l = Math.hypot(xx, xy, xz)
    xx /= l; xy /= l; xz /= l
    // yaxis = cross(zaxis, xaxis)
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx
    const V: Mat = [
      xx, xy, xz, -(xx * fx + xy * fy + xz * fz),
      yx, yy, yz, -(yx * fx + yy * fy + yz * fz),
      zx, zy, zz, -(zx * fx + zy * fy + zz * fz),
      0, 0, 0, 1,
    ]
    const near = 1, far = 32000
    const f = 1 / Math.tan((this.fov * Math.PI) / 180 / 2)
    const aspect = 640 / 480
    const P: Mat = [
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) / (far - near), (-2 * far * near) / (far - near),
      0, 0, 1, 0,
    ]
    this.view = V
    this.vp = mul(P, V)
    gl.uniformMatrix4fv(this.uVP, false, toGL(this.vp))
    gl.uniformMatrix4fv(this.uV, false, toGL(V))
    gl.enable(gl.DEPTH_TEST)
    this.applyFog(this.fogOn)
  }

  /** d3d_set_projection_ortho: lo usamos para el HUD, sin test de profundidad. */
  setOrtho(x: number, y: number, w: number, h: number) {
    this.flush()
    const gl = this.gl
    const P: Mat = [2 / w, 0, 0, -1 - (2 * x) / w, 0, -2 / h, 0, 1 + (2 * y) / h, 0, 0, 0, 0, 0, 0, 0, 1]
    this.vp = P
    this.view = ident()
    gl.uniformMatrix4fv(this.uVP, false, toGL(P))
    gl.uniformMatrix4fv(this.uV, false, toGL(ident()))
    gl.disable(gl.DEPTH_TEST)
    this.applyFog(false)
  }

  setFog(on: boolean, col: RGB, start: number, end: number) {
    this.flush()
    this.fogOn = on
    this.fogCol = [col[0], col[1], col[2]]
    this.fogStart = start
    this.fogEnd = end
    this.applyFog(on)
  }

  private applyFog(on: boolean) {
    const gl = this.gl
    gl.uniform1i(this.uFog, on ? 1 : 0)
    gl.uniform3f(this.uFogCol, this.fogCol[0] / 255, this.fogCol[1] / 255, this.fogCol[2] / 255)
    gl.uniform2f(this.uFogRange, this.fogStart, this.fogEnd)
  }

  setBlendAdd(on: boolean) {
    this.flush()
    this.additive = on
    const gl = this.gl
    if (on) gl.blendFunc(gl.SRC_ALPHA, gl.ONE)
    else gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  }

  // ---------------------------------------------------------------- transformaciones
  transformIdentity() {
    this.world = ident()
  }
  /** d3d_transform_add_rotation_z: angulo antihorario visto con y hacia abajo (convencion 2D de GM). */
  transformAddRotationZ(deg: number) {
    const a = (deg * Math.PI) / 180
    const c = Math.cos(a), s = Math.sin(a)
    const R: Mat = [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
    this.world = mul(R, this.world)
  }
  transformAddScaling(sx: number, sy: number, sz: number) {
    const S: Mat = [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, 0, 0, 0, 1]
    this.world = mul(S, this.world)
  }
  transformAddTranslation(x: number, y: number, z: number) {
    const T: Mat = [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1]
    this.world = mul(T, this.world)
  }

  // ---------------------------------------------------------------- primitivas
  private bindTex(t: WebGLTexture | null) {
    const tex = t || this.white
    if (tex !== this.curTex) {
      this.flush()
      this.curTex = tex
      this.gl.bindTexture(this.gl.TEXTURE_2D, tex)
    }
  }

  flush() {
    if (this.nq === 0) return
    const gl = this.gl
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, this.nq * 4 * FLOATS))
    gl.drawElements(gl.TRIANGLES, this.nq * 6, gl.UNSIGNED_SHORT, 0)
    this.nq = 0
  }

  /** Quad con 4 vertices [x,y,z,u,v] y colores por vertice (RGB 0..255) y alpha. */
  quad(tex: WebGLTexture | null, v: number[][], cols?: RGB[], alpha = this.alpha) {
    this.bindTex(tex)
    if (this.nq >= MAXQ) this.flush()
    const w = this.world
    let o = this.nq * 4 * FLOATS
    for (let i = 0; i < 4; i++) {
      const [x, y, z, u, vv] = v[i]
      const c = cols ? cols[i] : this.color
      const d = this.data
      d[o++] = w[0] * x + w[1] * y + w[2] * z + w[3]
      d[o++] = w[4] * x + w[5] * y + w[6] * z + w[7]
      d[o++] = w[8] * x + w[9] * y + w[10] * z + w[11]
      d[o++] = u
      d[o++] = vv
      d[o++] = c[0] / 255
      d[o++] = c[1] / 255
      d[o++] = c[2] / 255
      d[o++] = alpha
    }
    this.nq++
  }

  /** d3d_draw_floor */
  drawFloor(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, tex: WebGLTexture | null, hr: number, vr: number) {
    this.quad(tex, [
      [x1, y1, z1, 0, 0],
      [x2, y1, z1, hr, 0],
      [x2, y2, z2, hr, vr],
      [x1, y2, z2, 0, vr],
    ])
  }

  /** d3d_draw_wall */
  drawWall(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, tex: WebGLTexture | null, hr: number, vr: number) {
    this.quad(tex, [
      [x1, y1, z2, 0, 0],
      [x2, y2, z2, hr, 0],
      [x2, y2, z1, hr, vr],
      [x1, y1, z1, 0, vr],
    ])
  }

  /** d3d_draw_block */
  drawBlock(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, tex: WebGLTexture | null, hr: number, vr: number) {
    this.drawFloor(x1, y1, z2, x2, y2, z2, tex, hr, vr)
    this.drawFloor(x1, y2, z1, x2, y1, z1, tex, hr, vr)
    this.drawWall(x1, y1, z1, x2, y1, z2, tex, hr, vr)
    this.drawWall(x2, y1, z1, x2, y2, z2, tex, hr, vr)
    this.drawWall(x2, y2, z1, x1, y2, z2, tex, hr, vr)
    this.drawWall(x1, y2, z1, x1, y1, z2, tex, hr, vr)
  }

  /** d3d_primitive pr_linestrip con el color actual */
  lineStrip(pts: [number, number, number][]) {
    if (pts.length < 2) return
    this.flush()
    const gl = this.gl
    this.bindTex(null)
    const arr = new Float32Array(pts.length * FLOATS)
    const c = this.color
    pts.forEach(([x, y, z], i) => {
      arr.set([x, y, z, 0, 0, c[0] / 255, c[1] / 255, c[2] / 255, this.alpha], i * FLOATS)
    })
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, arr)
    gl.drawArrays(gl.LINE_STRIP, 0, pts.length)
  }

  // ---------------------------------------------------------------- 2D
  drawBackground(name: string, x: number, y: number) {
    const b = backgrounds[name]
    this.quad(b.texture, [
      [x, y, 0, 0, 0],
      [x + b.w, y, 0, 1, 0],
      [x + b.w, y + b.h, 0, 1, 1],
      [x, y + b.h, 0, 0, 1],
    ], [[255, 255, 255], [255, 255, 255], [255, 255, 255], [255, 255, 255]], 1)
  }

  /** draw_rectangle_color(x1,y1,x2,y2,c1,c2,c3,c4,outline=false) */
  drawRectangleColor(x1: number, y1: number, x2: number, y2: number, c1: RGB, c2: RGB, c3: RGB, c4: RGB) {
    this.quad(null, [
      [x1, y1, 0, 0, 0],
      [x2 + 1, y1, 0, 0, 0],
      [x2 + 1, y2 + 1, 0, 0, 0],
      [x1, y2 + 1, 0, 0, 0],
    ], [c1, c2, c3, c4])
  }

  setFont(name: string) {
    this.font = fonts[name]
  }

  /** draw_text / draw_text_color: '#' es salto de linea. Gradiente vertical por glifo (c1..c4 = TL,TR,BR,BL). */
  drawText(x: number, y: number, str: string, c1?: RGB, c2?: RGB, c3?: RGB, c4?: RGB, alpha = this.alpha, scale = 1) {
    const f = this.font || fonts['font0']
    const lines = str.split('#')
    const lh = f.lineH * scale
    lines.forEach((line, li) => {
      let w = 0
      for (const ch of line) {
        const g = f.glyphs.get(ch.charCodeAt(0))
        if (g) w += g[4] * scale
      }
      let cx = x
      if (this.halign === 1) cx = x - Math.floor(w / 2)
      else if (this.halign === 2) cx = x - w
      const cy = y + li * lh
      for (const ch of line) {
        const g = f.glyphs.get(ch.charCodeAt(0))
        if (!g) continue
        const [gx, gy, gw, gh, shift, off] = g
        const u0 = gx / f.texW, v0 = gy / f.texH, u1 = (gx + gw) / f.texW, v1 = (gy + gh) / f.texH
        const X = cx + off * scale
        const top = c1 ?? this.color
        const topR = c2 ?? this.color
        const botR = c3 ?? this.color
        const bot = c4 ?? this.color
        this.quad(f.texture, [
          [X, cy, 0, u0, v0],
          [X + gw * scale, cy, 0, u1, v0],
          [X + gw * scale, cy + gh * scale, 0, u1, v1],
          [X, cy + gh * scale, 0, u0, v1],
        ], [top, topR, botR, bot], alpha)
        cx += shift * scale
      }
    })
  }
}

/** Proyecta un punto del mundo a coordenadas de pantalla 640x480 con la proyeccion actual. */
export function projectToScreen(r: Renderer, x: number, y: number, z: number): [number, number, boolean] {
  const m = r.vp
  const cx = m[0] * x + m[1] * y + m[2] * z + m[3]
  const cy = m[4] * x + m[5] * y + m[6] * z + m[7]
  const cw = m[12] * x + m[13] * y + m[14] * z + m[15]
  if (cw <= 0) return [0, 0, false]
  return [(cx / cw + 1) * 320, (1 - cy / cw) * 240, true]
}

export function spriteTex(spr: SpriteDef, frame: number): WebGLTexture {
  const n = spr.n
  let f = Math.floor(frame) % n
  if (f < 0) f += n
  return spr.textures[f]
}
