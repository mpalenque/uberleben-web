# Das Überleben Dem Großen Sprung — port web

Port a navegador del juego de Game Maker 6 *Das Überleben Dem Großen Sprung* (Teknogames, 2008).
Por ahora está portado el nivel 1 (**Snow**), con el arte, los sonidos y la lógica originales extraídos del `.exe`.

**Jugar:** https://mpalenque.github.io/uberleben-web/

## Versión ONLINE (cada uno desde su PC, hasta 100 por sala)
**Crear sala:** https://mpalenque.github.io/uberleben-web/online.html

1. Entrá, poné tu nombre y tocá **CREAR SALA**. Arriba aparece el link de la sala (`online.html?r=CODIGO`) con el botón **Copiar link**.
2. Pasale el link a quien quieras: entra, pone su nombre y juega en su propia pantalla. Se puede sumar en cualquier momento (aparece con 2 s de invulnerabilidad).
3. Flechas o WASD (o joystick). Si te chocás mirás a los demás hasta la próxima ronda; las rondas se reinician solas.
4. El que crea la sala elige Nivel (LOCURA / Snow original), Peleas, Sangre, Largo de cueva y Giro (se aplican en la ronda siguiente) y puede forzar **Nueva ronda**.

5. **Chat de los que perdieron:** cuando te chocás (o mientras esperás la ronda) aparece el chat abajo a la izquierda: Enter o T para escribir. Los que siguen vivos no lo ven mientras juegan.
6. **Música:** el que crea la sala toca **Cargar MIDIs…** y elige uno o varios `.mid` de su PC (quedan guardados en su navegador para la próxima vez). En cada ronda suena uno distinto al azar en todas las PCs de la sala; **Otro tema** cambia ya, **Quitar MIDIs** vuelve al tema chiptune original ("Caída Libre"). Cada uno la apaga con **Música: ON/OFF** o la tecla M (se recuerda).
7. **Puntaje:** 10 puntos por segundo vivo, 50 por anillo, 150 por anillo de hueco, 25 por golpe, 1000 por aterrizar y +500 al ganador de la ronda. El ranking de la sala está abajo a la derecha y al final de cada ronda; el creador puede **Reiniciar puntos**.

El que crea la sala tiene que dejar la pestaña abierta: su navegador es el "servidor" (WebRTC con PeerJS, sin servidor propio). Cada PC simula su propio jugador con la física original y recibe el mundo (huecos, anillos, velocidad, giro, eventos) del creador 40 veces por segundo.
Prueba de carga: `online.html?bots=97`.

## Versión LOCURA (hasta 100 jugadores con el celular)
**Pantalla grande:** https://mpalenque.github.io/uberleben-web/locura.html

1. Abrí `locura.html` en la compu conectada a la tele o proyector. Muestra un QR y un código de 4 letras.
2. Cada jugador escanea el QR (o entra a `control.html` y escribe el código) y usa el celular como joystick.
3. En la pantalla grande: flechas y Enter → **JUGAR**. Enter reinicia y Esc vuelve a la sala.

Nivel **LOCURA**: mezcla las cuevas de los 6 niveles, los huecos giran, laten o se deslizan, la niebla es arcoíris y hay eventos sorpresa (CÁMARA LENTA, GIRO LOCO, ESPEJO, LLUVIA DE ANILLOS, APAGÓN, GIGANTES, ENANOS, CUEVA VIVA, FIESTA). También se puede jugar el nivel Snow original con 100 jugadores.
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
