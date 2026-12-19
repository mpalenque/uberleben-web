# Das Überleben Dem Großen Sprung — port web

Port a navegador del juego de Game Maker 6 *Das Überleben Dem Großen Sprung* (Teknogames, 2008).
Por ahora está portado el nivel 1 (**Snow**), con el arte, los sonidos y la lógica originales extraídos del `.exe`.

**Jugar:** https://mpalenque.github.io/uberleben-web/

## Versión LOCURA (hasta 100 jugadores con el celular)
**Pantalla grande:** https://mpalenque.github.io/uberleben-web/locura.html

1. Abrí `locura.html` en la compu conectada a la tele o proyector. Muestra un QR y un código de 4 letras.
2. Cada jugador escanea el QR (o entra a `control.html` y escribe el código) y usa el celular como joystick.
3. En la pantalla grande: flechas y Enter → **JUGAR**. Enter reinicia y Esc vuelve a la sala.

Nivel **LOCURA**: mezcla las cuevas de los 6 niveles, los huecos giran, laten o se deslizan, la niebla es arcoíris y hay eventos sorpresa (TURBO, CÁMARA LENTA, GIRO LOCO, ESPEJO, LLUVIA DE ANILLOS, APAGÓN, GIGANTES, ENANOS, CUEVA VIVA, FIESTA). También se puede jugar el nivel Snow original con 100 jugadores.
La conexión usa WebRTC con el servidor público gratuito de PeerJS para emparejar celulares y pantalla.
Para probar sin celulares: `locura.html?bots=20`.

## Controles (versión original)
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
