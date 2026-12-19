# Das Überleben Dem Großen Sprung — port web

Port a navegador del juego de Game Maker 6 *Das Überleben Dem Großen Sprung* (Teknogames, 2008).
Por ahora está portado el nivel 1 (**Snow**), con el arte, los sonidos y la lógica originales extraídos del `.exe`.

**Jugar:** https://mpalenque.github.io/uberleben-web/

## Controles
- Menú: flechas y Enter.
- En juego: P1 flechas, P2 WASD (configurable en el menú hasta 7 jugadores: IJKL, numpad, mouse, joysticks).
- Enter reinicia el nivel; Esc vuelve al menú.

## Cómo está hecho
- `tools/gm6_extract.py`: descifra el `.exe` de GM6 y extrae sprites, sonidos, fuentes, scripts y objetos.
- `tools/build_web_assets.py`: copia esos assets a `web/public/assets`.
- `web/`: Vite + TypeScript + WebGL2. Mini runtime compatible con GM6 (`engine.ts`), renderer d3d (`gl.ts`) y port 1:1 de los objetos GML (`objects.ts`).

```
cd web
npm install
npm run dev        # http://127.0.0.1:5173/
npm run dev:lan    # accesible desde la red local
```

Plan y bitácora: `PLAN.md`, `PROGRESO.md`.
