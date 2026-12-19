# Inventario de Uberleben.exe

Generado por `tools/make_inventory.py` desde `extracted/` (que se regenera con `python tools/gm6_extract.py Uberleben.exe extracted`).

## Configuración del juego

- `start_fullscreen`: False
- `interpolate`: False
- `display_cursor`: False
- `scaling`: 100
- `color_outside_room`: #000000
- `f4_fullscreen`: False
- `esc_ends_game`: False
- `freeze_on_lose_focus`: False
- `loadbar_mode`: 0
- `show_custom_load_image`: True
- `uninitialized_as_0`: True
- `constants`: {}
- Orden de rooms: ['title', 'room0']
- Niveles (`global.area`): 0 Snow, 1 Tree, 2 Death Star, 3 Molten, 4 Dry Storm, 5 Lush Mine

## Sonidos

| # | nombre | archivo original | volumen | exportado |
|---|---|---|---|---|
| 0 | s_hit | crash.WAV | 0.82 | s_hit.wav |
| 1 | s_pass | pass.wav | 1.0 | s_pass.wav |
| 2 | s_pass2 | pass2.wav | 1.0 | s_pass2.wav |
| 3 | s_pass3 | pass3.wav | 1.0 | s_pass3.wav |
| 5 | s_fall | fall.wav | 0.8 | s_fall.wav |
| 6 | s_coin | jetpack1.WAV | 1.0 | s_coin.wav |
| 7 | s_punch | punch1.wav | 1.0 | s_punch.wav |
| 8 | s_punch2 | punch2.wav | 1.0 | s_punch2.wav |
| 9 | s_punch3 | punch4.wav | 1.0 | s_punch3.wav |
| 10 | sound10 |  | 1.0 | (vacío) |
| 11 | s_got | get.WAV | 0.78 | s_got.wav |
| 12 | s_beep | beep.WAV | 1.0 | s_beep.wav |
| 13 | s_beep2 | beep2.WAV | 1.0 | s_beep2.wav |
| 14 | s_explosion | explode3.wav | 1.0 | s_explosion.wav |
| 15 | s_lava | lava4.wav | 1.0 | s_lava.wav |
| 16 | s_mon | mon.wav | 1.0 | s_mon.wav |
| 17 | s_mon2 | mon2.wav | 1.0 | s_mon2.wav |
| 18 | s_mon3 | mon3.wav | 1.0 | s_mon3.wav |
| 20 | s_rain | rain1.wav | 0.89 | s_rain.wav |
| 21 | s_dust | alienwind1.wav | 0.91 | s_dust.wav |
| 22 | s_thunder | Jungle_rolling thunder.wav | 1.0 | s_thunder.wav |
| 23 | s_thunder2 | thunder3.wav | 1.0 | s_thunder2.wav |

## Sprites

| # | nombre | tamaño | cuadros | origen | bbox (l,t,r,b) | preciso |
|---|---|---|---|---|---|---|
| 0 | spr_holes | 512×256 | 40 | 0,0 | 0,0,319,240 | True |
| 2 | spr_block | 16×16 | 6 | 160,120 | 0,0,15,15 | True |
| 3 | coin | 16×16 | 1 | 0,0 | -2,-2,17,17 | False |
| 4 | spr_guy | 16×16 | 10 | 8,8 | 0,0,15,15 | False |
| 5 | spr_air | 16×16 | 1 | 0,0 | 5,5,10,10 | True |
| 6 | spr_hurt | 16×16 | 1 | 8,8 | 0,1,15,15 | True |
| 7 | playermask | 16×16 | 1 | 8,8 | 6,6,8,9 | True |
| 8 | spr_punch | 16×16 | 6 | 8,8 | 0,0,15,15 | False |
| 9 | spr_hit | 16×16 | 3 | 8,8 | 2,1,14,15 | False |
| 10 | spr_jhole | 512×256 | 26 | 0,0 | 0,0,319,239 | True |
| 11 | spr_jframe | 512×256 | 4 | 0,0 | 0,0,319,239 | True |
| 12 | spr_rain | 16×16 | 1 | 0,0 | 5,5,10,10 | True |
| 14 | spr_get | 32×32 | 1 | 16,16 | 0,0,31,31 | True |
| 15 | ring | 32×32 | 2 | 16,16 | 0,0,31,30 | True |
| 16 | spr_sframe | 512×256 | 4 | 0,0 | 0,0,319,239 | True |
| 17 | blood | 6×6 | 14 | 3,3 | 1,1,4,4 | True |
| 18 | spr_parachute | 32×32 | 60 | 16,16 | 0,0,31,31 | False |
| 19 | spr_landing | 512×256 | 1 | 0,0 | 0,0,322,240 | True |
| 20 | spr_door | 128×32 | 1 | 0,0 | 0,0,127,31 | True |
| 21 | spr_land | 32×32 | 1 | 16,16 | 4,13,26,31 | False |
| 22 | spr_dframe | 512×256 | 4 | 0,0 | 0,0,319,239 | True |
| 23 | spr_dhole | 512×256 | 33 | 0,0 | 0,0,338,255 | True |
| 24 | spr_explosion | 16×16 | 9 | 0,0 | 0,0,15,15 | True |
| 25 | spr_lframe | 512×256 | 11 | 0,0 | 0,0,319,240 | True |
| 26 | spr_lhole | 512×256 | 32 | 0,0 | 0,0,319,239 | True |
| 27 | spr_black | 16×16 | 1 | 160,120 | 0,0,15,15 | True |
| 28 | spr_monster | 32×32 | 3 | 16,16 | 0,0,31,31 | True |
| 29 | spr_sandhole | 512×256 | 41 | 0,0 | 0,0,360,255 | True |
| 30 | spr_sandyframe | 512×256 | 5 | 0,0 | 0,0,319,239 | True |
| 31 | spr_dust | 32×32 | 4 | 16,16 | 0,0,31,31 | True |
| 32 | spr_hurtnoblood | 16×16 | 1 | 8,8 | 0,1,15,15 | True |
| 33 | spr_chole | 512×256 | 47 | 0,0 | 0,0,319,239 | True |
| 34 | spr_cframe | 512×256 | 4 | 0,0 | 0,0,319,239 | True |
| 35 | lighting | 16×16 | 7 | 8,8 | 2,1,14,14 | True |

## Fondos

- 0 `background0` 320×240
- 1 `background1` 640×480

## Fuentes

- `font0`: Fixedsys 12 bold=True chars 32–127, textura 256×80
- `font1`: Fixedsys 17 bold=True chars 32–127, textura 256×248

## Scripts

- `angle_between.gml` (8 líneas)
- `controlset.gml` (42 líneas)
- `dice.gml` (1 líneas)
- `frac2.gml` (5 líneas)
- `getcol.gml` (4 líneas)
- `mid_angle.gml` (1 líneas)
- `mid_value.gml` (4 líneas)
- `press.gml` (4 líneas)
- `release.gml` (4 líneas)
- `script0.gml` (0 líneas)
- `start.gml` (20 líneas)

## Objetos

| # | nombre | sprite | depth | padre | eventos | líneas |
|---|---|---|---|---|---|---|
| 0 | holes | spr_holes | 0 | None | create, alarm[0], step, draw | 68 |
| 1 | camera | None | 0 | None | alarm[3], alarm[2], alarm[1], alarm[0], step, room_end, room_start, draw, keypress<escape>, keypress<enter> | 448 |
| 3 | coin | ring | 0 | None | create, step, draw | 17 |
| 4 | player | spr_guy | -1 | None | create, step, collision<tinyhole>, collision<holes>, animation_end, draw | 233 |
| 5 | air | spr_air | 0 | None | create, step, draw | 19 |
| 6 | hit | spr_hurt | -1 | None | create, animation_end, draw | 27 |
| 9 | rain | spr_rain | 0 | None | create, step, draw | 20 |
| 10 | tinyhole | spr_get | 0 | None | create, step | 11 |
| 11 | ring | ring | 0 | None | create, step, draw | 16 |
| 12 | blood | blood | 0 | None | create, step, animation_end, draw | 22 |
| 13 | title | None | 0 | None | step, room_end, room_start, game_start, draw, keypress<escape> | 291 |
| 14 | timer | None | -3000 | None | room_end, draw | 117 |
| 15 | sut | spr_air | 0 | None | create, step, draw | 19 |
| 16 | monster | spr_monster | 0 | holes | create, step, draw | 77 |
| 17 | body | spr_monster | 0 | holes | create, step, draw | 31 |
| 19 | dust | spr_dust | 0 | None | create, step, draw | 21 |
| 20 | lighting | lighting | 0 | None | create, step, draw | 25 |
| 21 | lightingtrail | lighting | 0 | None | create, step, animation_end, draw | 25 |
| 22 | fadein | spr_black | 0 | None | create, step, draw | 16 |

## Rooms

- `room0` 640×480, speed 40, color #0080c0, instancias: camera@0,0, timer@0,32
- `title` 640×480, speed 30, color #ffffff, instancias: title@0,0
