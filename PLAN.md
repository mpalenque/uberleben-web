# Plan: portar Uberleben.exe a la web

> Documento vivo. Cada sesión: leer este archivo y [PROGRESO.md](PROGRESO.md), ejecutar la próxima tarea sin marcar `[ ]`, marcarla `[x]` y anotar en PROGRESO.md qué se hizo y qué sigue.

## 0. Qué sabemos del original (verificado 2026-12-19)

| Dato | Valor |
|---|---|
| Archivo | `Uberleben.exe`, 6.542.571 bytes, PE32 i386 GUI |
| Motor | **Game Maker 6.0** (runner Delphi, Direct3D8 / DirectMusic) |
| Datos del juego | Adjuntos al exe en el offset **1.600.000**: magic `1234321`, versión `600` |
| Formato real (resuelto) | `D3DX8.dll` zlib → `READY` → zlib(gamedata) → basura + semilla 17628 → tabla de sustitución → `.gm6` v600 completo. Código de scripts: zlib + sustitución con semilla 12345. Ver docstring de `tools/gm6_extract.py` |
| Contenido | 22 sonidos WAV, 34 sprites, 2 fondos, 2 fuentes (Fixedsys bold), 11 scripts, 19 objetos (~1.300 líneas de GML), 2 rooms (`title` 30 fps, `room0` 640×480 **40 fps**) |
| Nivel 1 | **Snow = `global.area = 0`** (confirmado en `title.gml`). Otros: Tree, Death Star, Molten, Dry Storm, Lush Mine |
| Formato | Bloque de settings comprimido con zlib + recursos cifrados con *swap table* (formato GM6 exe, documentado por la comunidad: LateralGM / gm-decompilers) |
| Herramientas instaladas | Python 3.12, Node 24, npm 11, git, ffmpeg 9 |
| Faltan | fluidsynth (solo si hay música MIDI) |

### Lo que muestra el video de referencia
`referencia/uberleben_gameplay [MIdmz-1JWWA].mp4` — 11:13 min, 1080p 50 fps, YouTube "Das Überleben Dem Großen Sprung (Windows game 2008)", de **Teknogames**. Hoja de contacto: `referencia/frames/contacto_cada20s.jpg` (un cuadro cada 20 s).

- **Género: caída libre en pseudo-3D**, no un plataformas. Hombrecitos pixelados caen por una cueva/túnel. Las paredes se dibujan como capas que se acercan a la cámara, con niebla de color por nivel.
- **Multijugador local:** de 1 a 7 jugadores (P1 blanco, P2 rojo…). Se pelean: "Tap in a direction near an opponent to attack him".
- **Anillos:** "Collect rings to increase speed and punching strength" (anillos amarillos o naranjas en el túnel).
- **HUD:** arriba a la izquierda, tiempo actual y mejor tiempo (`m:ss:cc`). Enter reinicia el nivel ("Press <Enter> to restart the level quickly").
- **Intro:** hombrecito negro saltando sobre fondo blanco, con "Best: 0:0:0 / Press <Enter> to skip".
- **Menú** (título en azul, fuente pixel): Spin, Blood, Replay (On/Off), Players, P1–P7 Controls (Arrow Keys, WASD, IJKL, Joystick 1, Joystick 2, Numpad (5123), Mouse), Fighting, Level, Cave Length Difficulty (Easy…), Master Volume, Fullscreen, Play, Quit. Arriba muestra BEST y LAST.
- **Niveles vistos:** **Snow** (blanco/celeste; es el que se juega primero, de ~0:20 a ~6:20 del video), uno marrón/verde, uno gris industrial, uno rojo, uno amarillo/desierto y **Lush Mine** (gris con verde).
- **Supuesto:** "nivel 1" = **Snow**, el primero que se juega y el que muestra el menú por defecto. Se confirma en la Etapa 1 con el orden real de los niveles.

**Consecuencia clave:** no hace falta "adivinar" el juego mirándolo. Se pueden extraer los sprites, sonidos, fondos, rooms y **el código GML / acciones Drag&Drop originales**, que son la fuente exacta de la física y la mecánica. Jugar el original sirve para validar, no para descubrir.

## Alcance

- **Sí:** todo el arte y sonido tal cual, toda la mecánica y física (caída, control, anillos, velocidad, golpes y peleas, colisión con paredes, spin, blood), intro, menú completo con todas sus opciones, multijugador local hasta 7 jugadores (teclado, numpad, mouse y joysticks con la Gamepad API), replay, HUD con tiempos, mejor tiempo guardado en `localStorage`, y el **nivel Snow** completo.
- **Ahora no:** los demás niveles. En el menú aparecen pero bloqueados; el motor queda listo para agregarlos sin rehacer nada.
- **Stack:** TypeScript + Vite + Canvas 2D + Web Audio. Sin motor de terceros: un mini-runtime que imita las reglas de Game Maker 6 (orden de eventos, variables de movimiento, colisiones), porque eso da la fidelidad 1:1 que un motor genérico (Phaser, etc.) no da.

## Estructura de carpetas objetivo

```
UBERLEBEN/
  Uberleben.exe          original (no tocar)
  PLAN.md / PROGRESO.md
  tools/                 extractor Python
  extracted/             salida cruda del extractor (sprites, sonidos, json, gml)
  docs/                  análisis: inventario, objetos, nivel 1, física
  web/                   proyecto Vite
    public/assets/       assets finales para web
    src/engine/          runtime estilo GM6
    src/game/            objetos y rooms del juego
```

---

## ETAPA 1 — Extracción de datos del .exe  *(1 sesión)*

Objetivo: tener todos los recursos y el código fuente del juego en archivos legibles.

- [x] 1.1 `git init`, `.gitignore` (excluir `extracted/` pesado si conviene), primer commit con el exe y este plan.
- [x] 1.2 Escribir `tools/gm6_extract.py` (Python puro + zlib + Pillow):
  - leer header en 1.600.000 (magic, versión, flag debug)
  - inflar el bloque de settings (tamaño de ventana, fullscreen, colores, cursor, F4/ESC, prioridad, loading bar, etc.)
  - saltear el runner D3D/DLL embebido si existe
  - descifrar el resto con la *swap table* (seeds basura → tabla de 256 bytes → des-sustitución)
  - parsear, en orden: Sounds, Sprites, Backgrounds, Paths, Scripts, Fonts, Time Lines, Objects, Rooms, include files, Game Information, orden de rooms
- [x] 1.3 Exportar:
  - sprites → PNG por subimagen + `sprites.json` (origen x/y, bbox, máscara precisa sí/no, transparencia)
  - fondos → PNG + `backgrounds.json` (tiles: tamaño, offset, separación)
  - sonidos → archivo original (WAV/MID/MP3) + `sounds.json` (tipo, volumen, pan, preload, efectos)
  - scripts → `.gml` uno por archivo
  - objetos → `objects/<nombre>.json` con sprite, solid, visible, depth, persistent, parent, mask y **cada evento con su lista de acciones** (D&D convertido a pseudocódigo legible + bloques GML)
  - rooms → `rooms/<nombre>.json` (tamaño, speed, color, fondos, views, instancias con su creation code, tiles)
  - settings, fonts, paths, timelines → JSON
- [x] 1.4 Verificar: contadores de recursos coherentes, los PNG se ven bien (abrirlos), los sonidos se reproducen.
- [x] ~~**Plan B si el cifrado da problemas:**~~ (no hizo falta) probar decompiladores GM6 existentes de la comunidad para obtener un `.gm6`, y abrirlo con LateralGM (Java) para inspeccionar/exportar. Solo con herramientas descargadas a una carpeta aislada.

**Hecho cuando:** existe `extracted/` completo y `docs/INVENTARIO.md` lista cada recurso con miniatura/nombre.

## ETAPA 2 — Análisis del juego y del nivel 1  *(1 sesión)*

Objetivo: entender exactamente qué hace cada cosa antes de programar.

- [ ] 2.1 `docs/FLUJO.md`: orden de rooms, cómo se llega del arranque al nivel 1, qué room es el "nivel 1", condiciones de victoria/derrota, reinicio, globales (`score`, `lives`, `health`, variables `global.*`).
- [ ] 2.2 `docs/OBJETOS.md`: ficha de cada objeto que aparece en las rooms previas y en el nivel 1 — sprite, padre, eventos, y su lógica traducida a lenguaje claro. Marcar cuáles son necesarios para el nivel 1.
- [ ] 2.3 `docs/FISICA.md`: constantes reales sacadas del código (velocidad de caminar, salto, `gravity`, `friction`, velocidad máxima, cómo resuelve colisiones con sólidos, `room_speed`), controles (teclas exactas).
- [ ] 2.4 `docs/NIVEL1.md`: render del room completo a PNG (fondos + tiles + sprites de instancias) para tener la "foto" de referencia del mapa.
- [ ] 2.5 Lista de funciones GML y acciones D&D usadas en las partes a portar → es la lista exacta de lo que el runtime web tiene que implementar (nada más, nada menos).
- [x] 2.6 Video de referencia descargado (`referencia/`). Falta: anotar en `docs/VIDEO.md` los timestamps de intro, menú, inicio y fin de Snow, golpes, toma de anillos y muertes/reinicios. Sacar cuadros clave a `referencia/frames/`.
- [x] 2.7 **Cómo se dibuja el túnel:** RESUELTO en Etapa 1: son sprites 2D de siluetas (`spr_holes` 40 cuadros para Snow, 320×240 útiles dentro de texturas 512×256) que el objeto `holes` escala y tiñe → **Canvas 2D alcanza**, sin WebGL. Falta documentar la fórmula exacta de escala/color. averiguar en el código si usa funciones `d3d_*` (3D real de GM6) o sprites/fondos 2D escalados por capas. De eso depende la técnica web: WebGL con proyección perspectiva si es 3D real, Canvas 2D si es 2D por capas.
- [~] 2.8 Generación de la cueva: es por código (`room0` solo tiene `camera` y `timer`; `camera` crea todo). Falta documentar el algoritmo. ¿la cueva está armada a mano en rooms, o se genera por código (semilla y largo según "Cave Length Difficulty")? Documentar el algoritmo exacto.

**Hecho cuando:** los 4 docs existen y la lista 2.5 está completa.

> **Estado 2026-12-19:** Etapas 2–4 hechas en forma comprimida: el nivel Snow es jugable en `web/` (ver PROGRESO.md). El túnel resultó ser 3D real (d3d) → WebGL2.

## ETAPA 3 — Runtime web estilo Game Maker 6  *(1–2 sesiones)*

Objetivo: un motor chico en TS que se comporte como GM6 en lo que el juego usa.

- [ ] 3.1 Proyecto Vite + TS en `web/`, script `tools/build_assets.py` que copia/convierte assets de `extracted/` a `web/public/assets/` (atlas de sprites opcional, sonidos a OGG/MP3 + WAV original como fallback).
- [ ] 3.2 Loop con paso fijo a `room_speed` (normalmente 30 fps), independiente de los Hz del monitor, con acumulador de tiempo.
- [ ] 3.3 Instancias: `create/destroy`, `id`, `object_index`, herencia de padres (`event_inherited`), `with`, `instance_number`, `instance_exists`, `instance_nearest`, depth.
- [ ] 3.4 **Orden de eventos de GM6, exacto:** begin step → alarmas → teclado/mouse → step → mover (`x+=hspeed`, `y+=vspeed`, `gravity`, `friction`) → colisiones → end step → draw. Guardar `xprevious/yprevious`.
- [ ] 3.5 Movimiento: `speed/direction` ↔ `hspeed/vspeed`, `gravity`, `gravity_direction`, `friction`, `move_contact_solid`, `move_bounce`, `place_free`, `place_meeting`, `position_meeting`, `collision_*`.
- [ ] 3.6 Colisiones: bbox y máscara precisa (pixel-perfect desde el alfa del sprite), `mask_index`, regla de sólidos de GM6 (al chocar con sólido la instancia vuelve a `xprevious/yprevious` antes del evento de colisión).
- [ ] 3.7 Dibujo: sprites con `image_index/image_speed/image_xscale/yscale/angle/alpha/blend`, fondos (tile h/v, velocidad de scroll), tiles, views que siguen al objeto con bordes, `draw_text` con las fuentes del juego (fuente bitmap generada desde la extraída), `draw_rectangle`, `draw_healthbar`, etc. — solo lo que liste 2.5.
- [ ] 3.8 Input: `keyboard_check/_pressed/_released` con los mismos códigos de tecla (vk_*), mouse si se usa. Comportamiento de F4 (fullscreen) y ESC como en settings.
- [ ] 3.9 Audio: `sound_play/loop/stop/isplaying/volume`, desbloqueo del AudioContext con el primer click/tecla (pantalla "click para empezar" con estética del juego). Si hay MIDI: renderizar a OGG con fluidsynth + soundfont GM (lo más parecido al sintetizador de Windows) o reproducir MIDI en vivo con un sintetizador JS.
- [ ] 3.10 Escalado: canvas al tamaño original de ventana, escalado entero con `image-rendering: pixelated`, letterbox, fullscreen.
- [ ] 3.11 Random con semilla (para poder reproducir), `alarm[0..11]`, `room_goto/next/restart`, `game_restart`, variables globales, `show_message` (modal HTML), highscore si existe.
- [ ] 3.12 Room de prueba con un objeto que rebota, cae con gravedad y choca contra sólidos → comparar números a mano contra el comportamiento GM6 esperado.

**Hecho cuando:** el room de prueba funciona y cada función de la lista 2.5 está implementada o tiene stub justificado.

## ETAPA 4 — Portar el contenido del nivel 1  *(1–2 sesiones)*

Objetivo: traducir cada objeto, línea por línea, del GML/D&D original a TS.

- [ ] 4.1 Cargar rooms y datos del nivel desde los JSON extraídos. No reescribir niveles a mano.
- [ ] 4.2 Túnel de Snow: render de las capas de la cueva, niebla y color, avance de la cámara, partículas de nieve.
- [ ] 4.3 Jugador 1: caída, control en las 4 direcciones, animaciones del sprite, choque con las paredes de la cueva, spin.
- [ ] 4.4 Anillos: aparición, toma, efecto en velocidad y fuerza de golpe, sonido.
- [ ] 4.5 Multijugador: P2–P7 con su esquema de control (WASD, IJKL, Numpad 5123, Mouse, Joystick 1 y 2), colores por jugador, cámara compartida.
- [ ] 4.6 Peleas: golpe al tocar una dirección cerca de un rival, empuje, fuerza según anillos, opciones Fighting y Blood.
- [ ] 4.7 HUD (tiempo actual y mejor), Enter para reiniciar, fin del nivel, guardado del mejor tiempo, Replay.
- [ ] 4.8 Intro (hombrecito saltando, "Press <Enter> to skip") y menú completo con todas sus opciones, incluidos Master Volume y Fullscreen. Niveles que no son Snow: visibles pero bloqueados.

**Hecho cuando:** se puede jugar del arranque al final del nivel 1 en el navegador sin errores de consola.

## ETAPA 5 — Fidelidad: comparar contra el original  *(1 sesión)*

- [ ] 5.1 Lado a lado con el video de 2.6: altura y duración del salto, velocidades, animaciones, tiempos de alarmas, comportamiento de enemigos.
- [ ] 5.2 Modo debug en la web (tecla oculta): muestra fps, x/y/hspeed/vspeed del jugador, bboxes. Comparar valores frame a frame con lo calculado desde el código original.
- [ ] 5.3 Audio: volúmenes, loops, sonidos que se cortan/superponen igual que en GM6.
- [ ] 5.4 Lista de diferencias encontradas → corregir → repetir hasta que no haya diferencias visibles.

## ETAPA 6 — Pulido y publicación  *(½ sesión)*

- [ ] 6.1 Pantalla de carga (imitando la barra de carga de GM6 si el juego la tenía), precarga de todos los assets.
- [ ] 6.2 Pruebas en Chrome, Firefox, Edge; pérdida de foco = pausa como GM6.
- [ ] 6.3 `npm run build` → carpeta estática. Publicar (GitHub Pages / Netlify / artifact de Claude), a elección del usuario.
- [ ] 6.4 README con cómo correrlo y cómo agregar niveles 2+ (cargar room JSON + portar objetos nuevos).

---

## Riesgos y cómo se manejan

| Riesgo | Mitigación |
|---|---|
| El cifrado GM6 no sale a la primera | Formato público; plan B con decompilador existente + LateralGM |
| El juego usa extensiones/DLL externas | Se detecta en Etapa 1 (include files / `external_call`); se reimplementa lo que hagan |
| Música MIDI suena distinta en web | Render con soundfont GM elegido para parecerse al synth de Windows; comparar de oído |
| El túnel usa 3D real de GM6 (`d3d_*`) | Reimplementar en WebGL con la misma proyección y niebla. Se decide en la tarea 2.7 |
| Joysticks de 2008 | Gamepad API del navegador, con el mismo mapeo de ejes y botones |
| Diferencias sutiles de física | El código original es la referencia; modo debug + comparación frame a frame en Etapa 5 |
| La sesión se corta a mitad de etapa | Cada tarea es chica y se marca al terminar; PROGRESO.md dice exactamente dónde retomar |

## Cómo arrancar cada sesión

1. Leer `PLAN.md` y `PROGRESO.md`.
2. Tomar la primera tarea `[ ]`.
3. Al terminar cada tarea: marcarla, commitear, anotar en PROGRESO.md.
