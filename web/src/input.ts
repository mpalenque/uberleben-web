// Teclado, mouse (con pointer lock para imitar window_mouse_set) y joysticks (Gamepad API).

const down = new Set<string>()
const pressed = new Set<string>()
const released = new Set<string>()
// eventos llegados entre steps
const qPressed = new Set<string>()
const qReleased = new Set<string>()

const BLOCK = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter', 'NumpadEnter',
  'Numpad1', 'Numpad2', 'Numpad3', 'Numpad5', 'Tab',
])

function norm(code: string): string {
  return code === 'NumpadEnter' ? 'Enter' : code
}

export function initInput(canvas: HTMLCanvasElement) {
  window.addEventListener('keydown', (e) => {
    const tag = (e.target as HTMLElement | null)?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return // escribiendo (chat, nombre)
    if (BLOCK.has(e.code)) e.preventDefault()
    const c = norm(e.code)
    if (e.repeat) return
    if (!down.has(c)) qPressed.add(c)
    down.add(c)
  })
  window.addEventListener('keyup', (e) => {
    const c = norm(e.code)
    down.delete(c)
    qReleased.add(c)
  })
  window.addEventListener('blur', () => {
    for (const c of down) qReleased.add(c)
    down.clear()
  })

  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect()
    const sx = 640 / r.width
    const sy = 480 / r.height
    if (document.pointerLockElement === canvas) {
      mouse.x += e.movementX * sx
      mouse.y += e.movementY * sy
      mouse.x = Math.max(0, Math.min(639, mouse.x))
      mouse.y = Math.max(0, Math.min(479, mouse.y))
    } else {
      mouse.x = (e.clientX - r.left) * sx
      mouse.y = (e.clientY - r.top) * sy
    }
  })
  canvas.addEventListener('click', () => {
    if (mouse.wantLock && document.pointerLockElement !== canvas) canvas.requestPointerLock?.()
  })
}

export const mouse = { x: 320, y: 240, wantLock: false }

/** Se llama al inicio de cada step: consolida las teclas presionadas/soltadas desde el step anterior. */
export function beginStep() {
  pressed.clear()
  released.clear()
  for (const c of qPressed) pressed.add(c)
  for (const c of qReleased) released.add(c)
  qPressed.clear()
  qReleased.clear()
}

export function keyboard_check(code: string): boolean {
  return !!code && down.has(code)
}
export function keyboard_check_pressed(code: string): boolean {
  return pressed.has(code)
}

/** window_mouse_set(320,240): con pointer lock movemos el cursor virtual al centro. */
export function window_mouse_set(x: number, y: number) {
  if (document.pointerLockElement) {
    mouse.x = x
    mouse.y = y
  }
}

/** joystick_xpos/ypos(id) con id 1 o 2 -> gamepads[0] / gamepads[1] */
function pad(id: number): Gamepad | null {
  const pads = navigator.getGamepads ? navigator.getGamepads() : []
  let k = 0
  for (const p of pads) {
    if (!p) continue
    k++
    if (k === id) return p
  }
  return null
}
export function joystick_xpos(id: number): number {
  const p = pad(id)
  if (!p) return 0
  let x = p.axes[0] ?? 0
  // cruceta como respaldo
  if (p.buttons[15]?.pressed) x = 1
  if (p.buttons[14]?.pressed) x = -1
  return x
}
export function joystick_ypos(id: number): number {
  const p = pad(id)
  if (!p) return 0
  let y = p.axes[1] ?? 0
  if (p.buttons[13]?.pressed) y = 1
  if (p.buttons[12]?.pressed) y = -1
  return y
}

// Codigos de tecla equivalentes a las vk_* / ord() de GM
export const vk = {
  right: 'ArrowRight', left: 'ArrowLeft', up: 'ArrowUp', down: 'ArrowDown',
  enter: 'Enter', escape: 'Escape',
  numpad1: 'Numpad1', numpad2: 'Numpad2', numpad3: 'Numpad3', numpad5: 'Numpad5',
}
export function ord(ch: string): string {
  return 'Key' + ch.toUpperCase()
}
