# Progreso

## 2026-12-19 — Sesión 1 (planificación)
- Identificado el motor: Game Maker 6.0; datos del juego en el offset 1.600.000 del exe (magic 1234321, versión 600).
- Escrito PLAN.md con 6 etapas.
- Descargado el video de referencia a `referencia/` con yt-dlp actualizado (2026.12.12) y `--js-runtimes node`; sin eso, YouTube devuelve 403.
- El video muestra que el juego es **"Das Überleben Dem Großen Sprung"** (Teknogames, 2008): caída libre en pseudo-3D por una cueva, multijugador local de 1 a 7 jugadores, anillos y peleas. "Nivel 1" = **Snow** (supuesto). PLAN.md actualizado con todo esto.
- **Próximo paso:** Etapa 1, tarea 1.1 (git init) y 1.2 (extractor Python).

## 2026-12-19 — Sesión 1 (cont.): ETAPA 1 COMPLETA
- `tools/gm6_extract.py` extrae TODO del exe en ~10 s: `python tools/gm6_extract.py Uberleben.exe extracted`
  - Formato: tras `D3DX8.dll` y `READY` hay un zlib; adentro basura + semilla 17628 + tabla de sustitución GM; descifrado = un `.gm6` v600 entero. Scripts: zlib + sustitución con semilla 12345. Código de acciones: texto plano.
  - Diferencias exe vs .gm6: sin bool "exists" en imágenes de carga, sin ícono/autor/info en settings, fondos sin datos de tileset, imágenes = BGRA crudo zlib (int 540, int 1, w, h).
- `extracted/` (ignorado en git, regenerable): sonidos WAV, sprites PNG por cuadro, fondos, fuentes, scripts .gml, objetos .json + .gml legible, rooms .json, game_info.rtf.
- `docs/INVENTARIO.md` generado con `python tools/make_inventory.py`.
- Verificado: sprites se ven bien (hoja de contacto), WAV válidos (44.1 kHz PCM).
- Hallazgos: el túnel es 2D por capas (Canvas 2D alcanza); nivel 1 = Snow = `global.area=0`; `room0` corre a 40 fps; todo se genera desde `camera`.
- Nota técnica: correr los scripts con `python` (sin `-I`), porque Pillow está en el site-packages del usuario.
- **Próximo paso:** Etapa 2 — leer `extracted/objects/camera.gml`, `holes.gml`, `player.gml`, `title.gml`, `timer.gml` y escribir docs/FLUJO.md, OBJETOS.md, FISICA.md.

## 2026-12-19 — Sesión 1 (cont.): JUEGO JUGABLE (Etapas 2–4 comprimidas)
- **Corrección importante:** el túnel NO es 2D por capas. Es 3D real con `d3d_*` de GM6: un bloque 320×240×3100 (`d3d_draw_block`), huecos como pisos texturizados (`d3d_draw_floor`) que avanzan en z a `global.speeds`, niebla lineal 0..3000 con el color de fondo, y cámara `d3d_set_projection` desde z=0 mirando a z=-3000. Se usa **WebGL2**, no Canvas 2D.
- Cámara: lookAt mano izquierda (Direct3D), fov 45°, 4/3, near 1, far 32000. La escala del personaje coincide con la del video (~38 px a 640×480).
- `web/` (Vite + TypeScript): `npm install` y luego `npm run dev` → http://127.0.0.1:5173/
  - `src/engine.ts`: mini runtime GM6 (alarmas → teclas → step → movimiento/animación → colisiones precisas por píxel → draw → cambio de room), globals con 0 por defecto.
  - `src/gl.ts`: d3d_draw_floor/wall/block, niebla por píxel, alpha test, nearest, texto con las fuentes bitmap originales y gradiente de `draw_text_color`.
  - `src/objects.ts`: port 1:1 de camera, holes, tinyhole, coin, air, ring, blood, fadein, player, timer y title, con sus quirks (precedencia de `or`/`and` en golpes y bordes, el timer que suma dos veces por frame, `gv` que vuelve a 0 → "Master Volume: -100").
  - `src/audio.ts`: WAV originales con Web Audio (volumen GM→dB aproximado). `src/input.ts`: teclado, numpad, mouse (pointer lock) y joysticks (Gamepad API).
  - `loc.dat` → localStorage (`uberleben.loc.dat`).
- Assets web: `python tools/build_web_assets.py` (copia de extracted/ → web/public/assets + manifest.json).
- Probado en Chrome headless: menú, juego, golpes, muerte y reinicio, paracaídas y aterrizaje, Esc al menú, récord guardado, Spin (personajes derechos), sangre y replay. Sin errores de consola.
- Solo Snow: la opción Level del menú queda fija en Snow.
- **Pendiente (Etapa 5–6):** comparar cuadro a cuadro con el video, verificar el volumen relativo de los sonidos, joysticks reales, documentar en docs/ (FLUJO/FISICA), build estático y deploy.

## 2026-12-19 — Publicado
- Repo: https://github.com/mpalenque/uberleben-web (público). Jugar: https://mpalenque.github.io/uberleben-web/
- Deploy automático con GitHub Actions (`.github/workflows/pages.yml`) en cada push a `master`: `npm ci && npm run build` en `web/` → Pages.
- Red local: `npm run dev:lan` dentro de `web/`.

## 2026-12-19 — Versión LOCURA (hasta 100 jugadores)
- Páginas nuevas (la original `index.html` no cambia de comportamiento):
  - `web/locura.html` → pantalla grande / host. `src/locura/lobjects.ts` (sala, LCamera, LHoles, LPlayer, HUD, eventos), `net.ts` (PeerJS), `colors.ts` (100 colores: 7 originales + ángulo dorado).
  - `web/control.html` → control del celular (joystick táctil de 8 direcciones, flechas en PC, vibración, wake lock, reconexión con token).
- Nivel LOCURA: cuevas de los 6 niveles mezcladas, huecos con giro, latido o deslizamiento (colisión precisa con transformación inversa), niebla arcoíris, confeti, 10 eventos al azar cada 7–12 s, cartel de ganador por ronda y zoom automático de la cámara (45–62°) para que entren todos.
- Colisiones por "cruce de plano" (no por `z == -240`) para que TURBO/CÁMARA LENTA no salteen huecos.
- Refactor mínimo y neutro del original: `Player.inputDir()`, `isA` con `instanceof`, `pointHit` en colisiones, escala de texto, `R.fov`.
- Probado: host + 3 celulares headless conectados por PeerJS, joystick moviendo al jugador, evento GIGANTES, 100 bots a 40 pasos/s sin caídas.

## 2026-12-19 — Versión ONLINE (cada uno desde su PC)
- `web/online.html` + `src/online/` (`onet.ts` red PeerJS host/cliente, `world.ts` director y vista, `online-main.ts` UI y bucles).
- El creador de la sala corre el `Director` (alarmas del original: huecos, marcos, anillos, aterrizaje; giro; eventos LOCURA; rondas y resultados) y manda un tick JSON por paso (40/s) + estado binario de jugadores (Int16, cada 2 o 4 ticks).
- Cada PC (incluido el creador) aplica los mismos ticks y simula su propio jugador con `LPlayer` (choques precisos locales, anillos, paracaídas); los demás se dibujan interpolados (110 ms). Golpes entre PCs y anillos tomados se arbitran por el creador.
- Entrar tarde: el creador manda el estado completo (huecos con z/giro/escala, anillos, ronda); invulnerable 80 pasos.
- Probado headless: host + 2 clientes + uno que entra a mitad de ronda; golpe entre PCs; 99 jugadores (97 bots) con host y cliente a 40 ticks/s.

## 2026-12-19 — Chat, música y LOCURA sin TURBO
- Chat de los que perdieron en `online.html` (solo escriben/ven los que están afuera de la ronda; el host valida y limita 1 mensaje cada 0,6 s).
- `src/online/music.ts`: lector de MIDI (formato 0/1, mapa de tempo) + sintetizador chiptune (pulso, triángulo, ruido para batería) y un tema original. El host puede cargar un `.mid` que se manda por la sala.
- Se sacó el evento TURBO (subía la velocidad a 30) en LOCURA (`locura.html` y online); el cliente online se pone al día de a 1 paso cada 100 ms para que no se sienta acelerado.
- `input.ts` ignora teclas cuando se escribe en un campo de texto.

## 2026-12-19 — Temas al azar por ronda y puntaje
- Lista de MIDIs del creador de la sala (guardada en localStorage, se manda a cada jugador que entra); `RoundP.mu` dice qué tema suena en cada ronda (al azar, sin repetir el anterior). Botón/tecla M para apagar la música (se recuerda).
- Puntaje: el jugador suma en su PC (vivo, anillos, golpes, aterrizaje) y lo manda en el reporte; el creador suma los totales de la sala al terminar cada ronda (+500 al ganador) y manda el ranking cada 0,5 s.
- Los `.mid` de la raíz del proyecto están en `.gitignore`: no se publican en el sitio.

## 2026-12-19 — manuel.mid por defecto y fiesta del paracaídas
- `web/public/music/manuel.mid` es el tema por defecto del online (cada PC lo baja del sitio; si falla, suena el tema original). Este sí se publica, a propósito.
- `src/fx.ts` (`Party` + `celebrate()`): al abrir el paracaídas, fuegos artificiales (cohetes desde el fondo del pozo; peonía, crisantemo, anillo, sauce dorado, crossette, corazón, carita feliz, estrobo, palmera), cañón y lluvia de confeti, brillitos alrededor del que se salvó, onda expansiva, flash, temblor de cámara (`R.shake`) y sonidos sintetizados (silbido, explosión, chasquidos, fanfarria). Se engancha en `Player`, `LPlayer` (LOCURA y online) y `RemotePlayer` (cuando otro abre el paracaídas en la sala).
- Probado headless (Chrome + puppeteer-core en scratchpad): sin errores, ~3500 chispas + 800 papelitos.

## 2026-12-19 — Versión local x50 (`cincuenta.html`)
- `src/cincuenta/cincuenta-main.ts`: juego original (Snow) sin red, una sola room. `Camera50` crea 50 jugadores en formación 10x5 (colores de `playerColor`), todos con las flechas; `Timer50` muestra "Vivos: N/50" y guarda el récord aparte (`uberleben.50.best`). B = sangre on/off, Enter/Esc reinician.
- `Camera.spawnPlayers()` separado de `roomStart()` para poder reemplazarlo. `audio.ts`: como mucho 4 copias del mismo sonido a la vez.
- Probado headless: 50 jugadores se mueven juntos, 50 paracaídas + fiesta, sin errores.
