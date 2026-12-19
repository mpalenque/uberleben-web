"""Genera docs/INVENTARIO.md a partir de extracted/. Uso: python tools/make_inventory.py"""
import json
import os

E = 'extracted'
L = []
w = L.append
st = json.load(open(f'{E}/settings.json', encoding='utf-8'))
misc = json.load(open(f'{E}/misc.json', encoding='utf-8'))
w('# Inventario de Uberleben.exe\n')
w('Generado por `tools/make_inventory.py` desde `extracted/` (que se regenera con '
  '`python tools/gm6_extract.py Uberleben.exe extracted`).\n')
w('## Configuración del juego\n')
s = st['settings']
for k in ('start_fullscreen', 'interpolate', 'display_cursor', 'scaling', 'color_outside_room',
          'f4_fullscreen', 'esc_ends_game', 'freeze_on_lose_focus', 'loadbar_mode',
          'show_custom_load_image', 'uninitialized_as_0', 'constants'):
    w(f'- `{k}`: {s[k]}')
w(f"- Orden de rooms: {misc['trailer']['room_order_names']}")
w('- Niveles (`global.area`): 0 Snow, 1 Tree, 2 Death Star, 3 Molten, 4 Dry Storm, 5 Lush Mine\n')

w('## Sonidos\n')
w('| # | nombre | archivo original | volumen | exportado |')
w('|---|---|---|---|---|')
for x in json.load(open(f'{E}/sounds.json', encoding='utf-8')):
    w(f"| {x['index']} | {x['name']} | {x['file_name']} | {x['volume']} | {x['exported'] or '(vacío)'} |")

w('\n## Sprites\n')
w('| # | nombre | tamaño | cuadros | origen | bbox (l,t,r,b) | preciso |')
w('|---|---|---|---|---|---|---|')
for x in json.load(open(f'{E}/sprites.json', encoding='utf-8')):
    w(f"| {x['index']} | {x['name']} | {x['width']}×{x['height']} | {x['n_frames']} | "
      f"{x['origin_x']},{x['origin_y']} | {x['bbox_left']},{x['bbox_top']},{x['bbox_right']},"
      f"{x['bbox_bottom']} | {x['precise']} |")

w('\n## Fondos\n')
for x in json.load(open(f'{E}/backgrounds.json', encoding='utf-8')):
    w(f"- {x['index']} `{x['name']}` {x['width']}×{x['height']}")

w('\n## Fuentes\n')
for x in json.load(open(f'{E}/fonts.json', encoding='utf-8')):
    w(f"- `{x['name']}`: {x['font_name']} {x['size']} bold={x['bold']} "
      f"chars {x['range_min']}–{x['range_max']}, textura {x['tex_w']}×{x['tex_h']}")

w('\n## Scripts\n')
for f in sorted(os.listdir(f'{E}/scripts')):
    n = len(open(f'{E}/scripts/{f}', encoding='utf-8').read().splitlines())
    w(f'- `{f}` ({n} líneas)')

w('\n## Objetos\n')
w('| # | nombre | sprite | depth | padre | eventos | líneas |')
w('|---|---|---|---|---|---|---|')
objs = []
for f in os.listdir(f'{E}/objects'):
    if f.endswith('.json'):
        objs.append(json.load(open(f'{E}/objects/{f}', encoding='utf-8')))
for x in sorted(objs, key=lambda o: o['index']):
    n = len(open(f"{E}/objects/{x['name']}.gml", encoding='utf-8').read().splitlines())
    ev = ', '.join(e['event'] for e in x['events'])
    w(f"| {x['index']} | {x['name']} | {x['sprite_name']} | {x['depth']} | {x['parent_name']} | {ev} | {n} |")

w('\n## Rooms\n')
for f in sorted(os.listdir(f'{E}/rooms')):
    r = json.load(open(f'{E}/rooms/{f}', encoding='utf-8'))
    inst = ', '.join(f"{i['object_name']}@{i['x']},{i['y']}" for i in r['instances'])
    w(f"- `{r['name']}` {r['width']}×{r['height']}, speed {r['speed']}, color {r['bg_color']}, "
      f"instancias: {inst}")

os.makedirs('docs', exist_ok=True)
open('docs/INVENTARIO.md', 'w', encoding='utf-8').write('\n'.join(L) + '\n')
print('docs/INVENTARIO.md', len(L), 'líneas')
