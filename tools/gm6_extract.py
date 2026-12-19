"""Extractor de Uberleben.exe (Game Maker 6.0).

Formato verificado a mano sobre este exe:
  exe @1600000: int 1234321, int 600, ...  'D3DX8.dll' (zlib)  'READY' int len + zlib(gamedata)
  gamedata: int 1230600, int g1, int g2, g1 ints basura, int seed, int ?, g2 ints basura, datos cifrados
  cifrado: tabla de sustitucion GM (a = 6 + seed % 250, b = seed // 250, 10000 swaps)
  plano: 3 ints (?) + archivo .gm6 version 600 completo

Uso: python -I tools/gm6_extract.py Uberleben.exe extracted
"""
import json
import os
import struct
import sys
import zlib


# ---------------------------------------------------------------- descifrado
def swap_table(seed):
    a = 6 + seed % 250
    b = seed // 250
    t = list(range(256))
    for i in range(1, 10001):
        j = ((i * a + b) % 254) + 1
        t[j], t[j + 1] = t[j + 1], t[j]
    inv = [0] * 256
    for i, v in enumerate(t):
        inv[v] = i
    return bytes(inv)


def unpack_exe(exe):
    o = 1600000
    magic, ver = struct.unpack_from('<ii', exe, o)
    assert magic == 1234321 and ver == 600, (magic, ver)
    p = o + 20
    n = struct.unpack_from('<i', exe, p)[0]
    assert exe[p + 4:p + 4 + n] == b'D3DX8.dll'
    p += 4 + n
    n = struct.unpack_from('<i', exe, p)[0]
    p += 4 + n  # dll (zlib), no se usa
    n = struct.unpack_from('<i', exe, p)[0]
    assert exe[p + 4:p + 4 + n] == b'READY'
    p += 4 + n
    n = struct.unpack_from('<i', exe, p)[0]
    data = zlib.decompress(exe[p + 4:p + 4 + n])
    magic2, g1, g2 = struct.unpack_from('<iii', data, 0)
    assert magic2 == 1230600, magic2
    q = 12 + g1 * 4
    seed = struct.unpack_from('<i', data, q)[0]
    q += 8 + g2 * 4
    plain = data[q:].translate(swap_table(seed))
    return plain


CODE_TABLE = None


def decode_code(raw):
    """Codigo GML en el exe: int basura + texto sustituido con la tabla de semilla 12345."""
    global CODE_TABLE
    if CODE_TABLE is None:
        CODE_TABLE = swap_table(12345)
    return raw[4:].translate(CODE_TABLE).decode('cp1252')


# ---------------------------------------------------------------- lector
class R:
    def __init__(self, b, p=0):
        self.b, self.p = b, p

    def i(self):
        v = struct.unpack_from('<i', self.b, self.p)[0]
        self.p += 4
        return v

    def bo(self):
        return self.i() != 0

    def d(self):
        v = struct.unpack_from('<d', self.b, self.p)[0]
        self.p += 8
        return v

    def s(self):
        n = self.i()
        assert 0 <= n < 5_000_000, ('string len', n, self.p)
        v = self.b[self.p:self.p + n].decode('cp1252')
        self.p += n
        return v

    def raw(self, n):
        v = self.b[self.p:self.p + n]
        self.p += n
        return v

    def z(self):
        n = self.i()
        assert 0 <= n < 50_000_000, ('zlib len', n, self.p)
        return zlib.decompress(self.raw(n))

    def ver(self, *ok):
        v = self.i()
        assert v in ok, ('version', v, 'esperaba', ok, 'en', self.p - 4)
        return v


def color(c):
    return '#%02x%02x%02x' % (c & 255, (c >> 8) & 255, (c >> 16) & 255)


# ---------------------------------------------------------------- secciones
def read_settings(r):
    s = {}
    s['version'] = r.ver(600)
    for k in ('start_fullscreen', 'interpolate', 'dont_draw_border', 'display_cursor'):
        s[k] = r.bo()
    s['scaling'] = r.i()
    for k in ('allow_window_resize', 'always_on_top'):
        s[k] = r.bo()
    s['color_outside_room'] = color(r.i())
    s['set_resolution'] = r.bo()
    s['color_depth'] = r.i()
    s['resolution'] = r.i()
    s['frequency'] = r.i()
    for k in ('dont_show_buttons', 'use_vsync', 'f4_fullscreen', 'f1_gameinfo',
              'esc_ends_game', 'f5_save_f6_load'):
        s[k] = r.bo()
    s['priority'] = r.i()
    s['freeze_on_lose_focus'] = r.bo()
    s['loadbar_mode'] = r.i()
    # en el exe no hay bool 'existe' antes de cada imagen (a diferencia del .gm6)
    if s['loadbar_mode'] == 2:
        s['loadbar_back'] = r.z()
        s['loadbar_front'] = r.z()
    s['show_custom_load_image'] = r.bo()
    if s['show_custom_load_image']:
        s['load_image'] = r.z()
    s['load_image_transparent'] = r.bo()
    s['load_image_alpha'] = r.i()
    s['scale_progress_bar'] = r.bo()
    # en el exe no hay icono, autor, version, fecha ni informacion
    for k in ('display_errors', 'write_to_log', 'abort_on_error', 'uninitialized_as_0'):
        s[k] = r.bo()
    n = r.i()
    s['constants'] = {r.s(): r.s() for _ in range(n)}
    return s


def resource_list(r, ver_ok, reader):
    r.ver(*ver_ok)
    out = []
    for idx in range(r.i()):
        if not r.bo():
            out.append(None)
            continue
        name = r.s()
        res = reader(r)
        res['index'] = idx
        res['name'] = name
        out.append(res)
    return out


def read_sound(r):
    x = {'version': r.ver(600)}
    x['kind'] = r.i()  # 0 normal, 1 musica de fondo, 2 3d, 3 multimedia
    x['file_type'] = r.s()
    x['file_name'] = r.s()
    x['data'] = r.z() if r.bo() else None
    x['effects'] = r.i()
    x['volume'] = r.d()
    x['pan'] = r.d()
    x['preload'] = r.bo()
    return x


def read_image(r):
    """Imagen en el exe: int 540, int 1, w, h, zlib(BGRA w*h*4)."""
    r.ver(540)
    flag = r.i()
    if flag == 0:
        return None
    w, h = r.i(), r.i()
    data = r.z()
    assert len(data) == w * h * 4, (w, h, len(data))
    return {'w': w, 'h': h, 'bgra': data}


def read_sprite(r):
    x = {'version': r.ver(542)}
    x['width'], x['height'] = r.i(), r.i()
    x['bbox_left'], x['bbox_right'], x['bbox_bottom'], x['bbox_top'] = r.i(), r.i(), r.i(), r.i()
    x['transparent'] = r.bo()
    x['smooth_edges'] = r.bo()
    x['preload'] = r.bo()
    x['bbox_mode'] = r.i()
    x['precise'] = r.bo()
    x['origin_x'], x['origin_y'] = r.i(), r.i()
    x['frames'] = [read_image(r) for _ in range(r.i())]
    return x


def read_background(r):
    # en el exe: w, h, 4 ints (transparent, smooth, preload, ?) y la imagen; sin datos de tileset
    x = {'version': r.ver(543)}
    x['width'], x['height'] = r.i(), r.i()
    x['transparent'] = r.bo()
    x['smooth_edges'] = r.bo()
    x['preload'] = r.bo()
    x['unknown'] = r.i()
    x['image'] = read_image(r)
    return x


def read_path(r):
    x = {'version': r.ver(530)}
    x['smooth'] = r.bo()
    x['closed'] = r.bo()
    x['precision'] = r.i()
    x['points'] = [{'x': r.d(), 'y': r.d(), 'speed': r.d()} for _ in range(r.i())]
    return x


def read_script(r):
    # en el exe el codigo va comprimido con zlib: int len + zlib(int len + texto)
    v = r.ver(400)
    raw = r.z()
    return {'version': v, 'code': decode_code(raw)}


def read_font(r):
    x = {'version': r.ver(540)}
    x['font_name'] = r.s()
    x['size'] = r.i()
    x['bold'] = r.bo()
    x['italic'] = r.bo()
    x['range_min'], x['range_max'] = r.i(), r.i()
    x['glyphs'] = [[r.i() for _ in range(6)] for _ in range(256)]  # x, y, w, h, shift, offset
    tw, th = r.i(), r.i()
    x['tex_w'], x['tex_h'] = tw, th
    x['tex_alpha'] = r.raw(r.i())
    return x


def read_action(r):
    a = {}
    r.ver(440)
    a['lib_id'] = r.i()
    a['action_id'] = r.i()
    a['kind'] = r.i()
    a['may_be_relative'] = r.bo()
    a['question'] = r.bo()
    a['applies_to_something'] = r.bo()
    a['exec_type'] = r.i()
    a['function'] = r.s()
    a['code'] = r.s()
    a['arg_count'] = r.i()
    nk = r.i()
    a['arg_kinds'] = [r.i() for _ in range(nk)]
    a['applies_to'] = r.i()
    a['relative'] = r.bo()
    na = r.i()
    a['args'] = [r.s() for _ in range(na)]
    a['not'] = r.bo()
    a['arg_kinds'] = a['arg_kinds'][:a['arg_count']]
    a['args'] = a['args'][:a['arg_count']]
    return a


def read_actions(r):
    r.ver(400)
    return [read_action(r) for _ in range(r.i())]


def read_timeline(r):
    x = {'version': r.ver(500)}
    x['moments'] = [{'step': r.i(), 'actions': read_actions(r)} for _ in range(r.i())]
    return x


EVENT_TYPES = ['create', 'destroy', 'alarm', 'step', 'collision', 'keyboard', 'mouse',
               'other', 'draw', 'keypress', 'keyrelease']


def read_object(r):
    x = {'version': r.ver(430)}
    x['sprite'] = r.i()
    x['solid'] = r.bo()
    x['visible'] = r.bo()
    x['depth'] = r.i()
    x['persistent'] = r.bo()
    x['parent'] = r.i()
    x['mask'] = r.i()
    n = r.i()
    ev = []
    for t in range(n + 1):
        while True:
            num = r.i()
            if num == -1:
                break
            ev.append({'type': EVENT_TYPES[t] if t < len(EVENT_TYPES) else t, 'type_id': t,
                       'number': num, 'actions': read_actions(r)})
    x['events'] = ev
    return x


def read_room(r):
    x = {'version': r.ver(541)}
    x['caption'] = r.s()
    x['width'], x['height'] = r.i(), r.i()
    x['speed'] = r.i()
    x['persistent'] = r.bo()
    x['bg_color'] = color(r.i())
    x['draw_bg_color'] = r.bo()
    x['creation_code'] = r.s()
    bgs = []
    for _ in range(r.i()):
        bgs.append({'visible': r.bo(), 'foreground': r.bo(), 'background': r.i(),
                    'x': r.i(), 'y': r.i(), 'tile_h': r.bo(), 'tile_v': r.bo(),
                    'hspeed': r.i(), 'vspeed': r.i(), 'stretch': r.bo()})
    x['backgrounds'] = bgs
    x['enable_views'] = r.bo()
    views = []
    for _ in range(r.i()):
        views.append({'visible': r.bo(), 'view_x': r.i(), 'view_y': r.i(), 'view_w': r.i(),
                      'view_h': r.i(), 'port_x': r.i(), 'port_y': r.i(), 'port_w': r.i(),
                      'port_h': r.i(), 'hborder': r.i(), 'vborder': r.i(), 'hspeed': r.i(),
                      'vspeed': r.i(), 'follow': r.i()})
    x['views'] = views
    x['instances'] = [{'x': r.i(), 'y': r.i(), 'object': r.i(), 'id': r.i(),
                       'creation_code': r.s()} for _ in range(r.i())]
    x['tiles'] = [{'x': r.i(), 'y': r.i(), 'background': r.i(), 'tile_x': r.i(),
                   'tile_y': r.i(), 'w': r.i(), 'h': r.i(), 'depth': r.i(), 'id': r.i()}
                  for _ in range(r.i())]
    return x


def read_trailer(r):
    t = {'last_instance_id': r.i(), 'last_tile_id': r.i()}
    gi = {'version': r.ver(600), 'bg_color': r.i(), 'mimic_game_window': r.bo(),
          'caption': r.s(), 'left': r.i(), 'top': r.i(), 'width': r.i(), 'height': r.i(),
          'show_border': r.bo(), 'allow_resize': r.bo(), 'stay_on_top': r.bo(),
          'pause_game': r.bo()}
    gi['rtf'] = r.z().decode('cp1252')
    t['game_info'] = gi
    r.ver(500)
    t['library_init_code'] = [r.s() for _ in range(r.i())]
    r.ver(540)
    t['room_order'] = [r.i() for _ in range(r.i())]
    return t


def parse(plain):
    r = R(plain, 12)
    hdr = {'magic': r.ver(1234321), 'version': r.ver(600), 'debug': r.i(), 'game_id': r.i(),
           'guid': r.raw(16).hex()}
    g = {'header': hdr}
    g['settings'] = read_settings(r)
    g['sounds'] = resource_list(r, (400,), read_sound)
    g['sprites'] = resource_list(r, (400,), read_sprite)
    g['backgrounds'] = resource_list(r, (400,), read_background)
    g['paths'] = resource_list(r, (420,), read_path)
    g['scripts'] = resource_list(r, (400,), read_script)
    g['fonts'] = resource_list(r, (540,), read_font)
    g['timelines'] = resource_list(r, (500,), read_timeline)
    g['objects'] = resource_list(r, (400,), read_object)
    g['rooms'] = resource_list(r, (420,), read_room)
    g['trailer'] = read_trailer(r)
    g['_end'] = r.p
    return g


# ---------------------------------------------------------------- export
def to_png(img, path):
    from PIL import Image
    im = Image.frombytes('RGBA', (img['w'], img['h']), img['bgra'], 'raw', 'BGRA')
    im.save(path)
    return im


def wjson(path, obj):
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(obj, f, indent=1, ensure_ascii=False)


KEYS = {8: 'backspace', 9: 'tab', 13: 'enter', 16: 'shift', 17: 'control', 18: 'alt',
        27: 'escape', 32: 'space', 33: 'pageup', 34: 'pagedown', 35: 'end', 36: 'home',
        37: 'left', 38: 'up', 39: 'right', 40: 'down', 45: 'insert', 46: 'delete'}
OTHER = {0: 'outside_room', 1: 'intersect_boundary', 2: 'game_start', 3: 'game_end',
         4: 'room_start', 5: 'room_end', 6: 'no_more_lives', 7: 'animation_end',
         8: 'end_of_path', 9: 'no_more_health'}
STEP = {0: 'step', 1: 'begin_step', 2: 'end_step'}


def event_name(e, objects):
    t, n = e['type'], e['number']
    if t == 'alarm':
        return f'alarm[{n}]'
    if t == 'step':
        return STEP.get(n, f'step_{n}')
    if t == 'collision':
        o = objects[n]['name'] if 0 <= n < len(objects) and objects[n] else n
        return f'collision<{o}>'
    if t in ('keyboard', 'keypress', 'keyrelease'):
        k = KEYS.get(n, chr(n) if 48 <= n <= 90 else f'vk{n}')
        return f'{t}<{k}>'
    if t == 'other':
        return OTHER.get(n, f'user{n - 10}' if n >= 10 else f'other{n}')
    if t == 'draw':
        return 'draw'
    return t if n == 0 else f'{t}_{n}'


def action_text(a):
    if a['lib_id'] == 1 and a['action_id'] == 603:
        return a['args'][0]
    who = {-1: 'self', -2: 'other'}.get(a['applies_to'], f'obj{a["applies_to"]}')
    return (f'// ACCION D&D lib={a["lib_id"]} id={a["action_id"]} fn={a["function"]!r} '
            f'applies_to={who} relative={a["relative"]} not={a["not"]} args={a["args"]}\n'
            + (a['code'] or ''))


def export(g, out):
    for d in ('sounds', 'sprites', 'backgrounds', 'fonts', 'scripts', 'objects', 'rooms'):
        os.makedirs(os.path.join(out, d), exist_ok=True)
    names = {k: [x['name'] if x else None for x in g[k]] for k in
             ('sounds', 'sprites', 'backgrounds', 'scripts', 'fonts', 'objects', 'rooms')}
    s = dict(g['settings'])
    if 'load_image' in s:
        open(os.path.join(out, 'load_image.bmp'), 'wb').write(s.pop('load_image'))
    s = {k: v for k, v in s.items() if not isinstance(v, bytes)}
    wjson(os.path.join(out, 'settings.json'), {'header': g['header'], 'settings': s})

    meta = []
    for x in g['sounds']:
        if not x:
            continue
        fn = None
        if x['data']:
            fn = f"{x['name']}{x['file_type'].lower()}"
            open(os.path.join(out, 'sounds', fn), 'wb').write(x['data'])
        meta.append({k: v for k, v in x.items() if k != 'data'} | {'exported': fn})
    wjson(os.path.join(out, 'sounds.json'), meta)

    meta = []
    for x in g['sprites']:
        if not x:
            continue
        d = os.path.join(out, 'sprites', x['name'])
        os.makedirs(d, exist_ok=True)
        for i, f in enumerate(x['frames']):
            if f:
                to_png(f, os.path.join(d, f'{i:02d}.png'))
        meta.append({k: v for k, v in x.items() if k != 'frames'} | {'n_frames': len(x['frames'])})
    wjson(os.path.join(out, 'sprites.json'), meta)

    meta = []
    for x in g['backgrounds']:
        if not x:
            continue
        if x['image']:
            to_png(x['image'], os.path.join(out, 'backgrounds', x['name'] + '.png'))
        meta.append({k: v for k, v in x.items() if k != 'image'})
    wjson(os.path.join(out, 'backgrounds.json'), meta)

    from PIL import Image
    meta = []
    for x in g['fonts']:
        if not x:
            continue
        a = x['tex_alpha']
        if a[:1] == b'x':
            a = zlib.decompress(a)
        if len(a) == x['tex_w'] * x['tex_h']:
            im = Image.new('RGBA', (x['tex_w'], x['tex_h']), (255, 255, 255, 0))
            im.putalpha(Image.frombytes('L', (x['tex_w'], x['tex_h']), a))
            im.save(os.path.join(out, 'fonts', x['name'] + '.png'))
        m = {k: v for k, v in x.items() if k not in ('tex_alpha', 'glyphs')}
        m['glyphs'] = {chr(c): dict(zip(('x', 'y', 'w', 'h', 'shift', 'offset'), x['glyphs'][c]))
                       for c in range(x['range_min'], x['range_max'] + 1)}
        meta.append(m)
    wjson(os.path.join(out, 'fonts.json'), meta)

    for x in g['scripts']:
        if x:
            open(os.path.join(out, 'scripts', x['name'] + '.gml'), 'w', encoding='utf-8',
                 newline='\n').write(x['code'].replace('\r\n', '\n'))

    objs = g['objects']
    for x in objs:
        if not x:
            continue
        j = {k: v for k, v in x.items() if k != 'events'}
        j['sprite_name'] = names['sprites'][x['sprite']] if x['sprite'] >= 0 else None
        j['parent_name'] = names['objects'][x['parent']] if x['parent'] >= 0 else None
        j['events'] = [{'event': event_name(e, objs), **e} for e in x['events']]
        wjson(os.path.join(out, 'objects', x['name'] + '.json'), j)
        lines = [f"// objeto {x['name']}  sprite={j['sprite_name']} depth={x['depth']} "
                 f"solid={x['solid']} visible={x['visible']} persistent={x['persistent']} "
                 f"parent={j['parent_name']} mask={x['mask']}"]
        for e in j['events']:
            lines.append(f"\n// ================= EVENTO {e['event']} =================")
            for a in e['actions']:
                lines.append(action_text(a).replace('\r\n', '\n'))
        open(os.path.join(out, 'objects', x['name'] + '.gml'), 'w', encoding='utf-8',
             newline='\n').write('\n'.join(lines) + '\n')

    for x in g['rooms']:
        if not x:
            continue
        j = dict(x)
        j['instances'] = [dict(i, object_name=names['objects'][i['object']]) for i in x['instances']]
        wjson(os.path.join(out, 'rooms', x['name'] + '.json'), j)

    t = g['trailer']
    open(os.path.join(out, 'game_info.rtf'), 'w', encoding='cp1252').write(t['game_info'].pop('rtf'))
    t['room_order_names'] = [names['rooms'][i] for i in t['room_order']]
    wjson(os.path.join(out, 'misc.json'), {'trailer': t, 'names': names, 'parsed_until': g['_end']})


def main():
    exe, out = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    plain = unpack_exe(open(exe, 'rb').read())
    g = parse(plain)
    export(g, out)
    print('ok:', {k: sum(1 for x in g[k] if x) for k in
                  ('sounds', 'sprites', 'backgrounds', 'paths', 'scripts', 'fonts',
                   'timelines', 'objects', 'rooms')},
          'leido', g['_end'], 'de', len(plain))


if __name__ == '__main__':
    main()
