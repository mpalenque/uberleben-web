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
