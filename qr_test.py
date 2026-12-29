"""Developer check. Run python3 qr_test.py with Node, librsvg, libcairo and ZBar.

The normal app only needs the browser encoder. The optional developer test renders
the actual generated SVG and scans its pixels with an independent native reader.
No survey server, network connection or user data is used.
"""
import ctypes as c
import ctypes.util
import json
from pathlib import Path
import random
import string
import subprocess

HERE = Path(__file__).resolve().parent
NAMES = ('rsvg-2', 'cairo', 'gobject-2.0', 'zbar')


def bind(lib, name, result, *args):
    fn = getattr(lib, name)
    fn.restype, fn.argtypes = result, args
    return fn


def libraries():
    for name in NAMES:
        filename = ctypes.util.find_library(name)
        if not filename:
            raise SystemExit('Optional QR scanning test requires the shared library ' + name)
        yield c.CDLL(filename)


rsvg, cairo, gobject, zbar = libraries()
p, i, u, size, text = c.c_void_p, c.c_int, c.c_uint, c.c_size_t, c.c_char_p
svg_open = bind(rsvg, 'rsvg_handle_new_from_data', p, text, size, p)
svg_draw = bind(rsvg, 'rsvg_handle_render_cairo', i, p, p)
svg_destroy = bind(gobject, 'g_object_unref', None, p)
canvas = bind(cairo, 'cairo_image_surface_create', p, i, i, i)
canvas_free = bind(cairo, 'cairo_surface_destroy', None, p)
begin = bind(cairo, 'cairo_create', p, p)
end = bind(cairo, 'cairo_destroy', None, p)
flush = bind(cairo, 'cairo_surface_flush', None, p)
pixels = bind(cairo, 'cairo_image_surface_get_data', p, p)
new_image = bind(zbar, 'zbar_image_create', p)
free_image = bind(zbar, 'zbar_image_destroy', None, p)
set_size = bind(zbar, 'zbar_image_set_size', None, p, u, u)
set_format = bind(zbar, 'zbar_image_set_format', None, p, c.c_ulong)
set_data = bind(zbar, 'zbar_image_set_data', None, p, text, c.c_ulong, p)
new_scanner = bind(zbar, 'zbar_image_scanner_create', p)
free_scanner = bind(zbar, 'zbar_image_scanner_destroy', None, p)
configure = bind(zbar, 'zbar_image_scanner_set_config', i, p, i, i, i)
scan = bind(zbar, 'zbar_scan_image', i, p, p)
first = bind(zbar, 'zbar_image_first_symbol', p, p)
read = bind(zbar, 'zbar_symbol_get_data', text, p)


def decode(svg):
    import xml.etree.ElementTree as xml
    root = xml.fromstring(svg)
    assert root.attrib['role'] == 'img' and root.attrib['aria-label']
    side = int(root.attrib['width'])
    handle = svg_open(svg, len(svg), None)
    assert handle
    surface = canvas(0, side, side)
    context = begin(surface)
    try:
        assert svg_draw(handle, context)
        flush(surface)
        # Grayscale image, Cairo ARGB32, little-endian blue byte.
        gray = c.string_at(pixels(surface), 4 * side * side)[::4]
        assert gray[:20 * side] == gray[-20 * side:] == b'\xff' * 20 * side
    finally:
        end(context)
        canvas_free(surface)
        svg_destroy(handle)
    scanner, image = new_scanner(), new_image()
    try:
        # Disable unrelated barcode readers and enable QR (ZBAR_QRCODE = 64).
        configure(scanner, 0, 0, 0)
        configure(scanner, 64, 0, 1)
        set_size(image, side, side)
        set_format(image, int.from_bytes(b'Y800', 'little'))
        set_data(image, gray, len(gray), None)
        assert scan(scanner, image) == 1, 'Could not scan SVG at side ' + str(side)
        return read(first(image)).decode('utf-8')
    finally:
        free_image(image)
        free_scanner(scanner)


def verify():
    source = """global.window={CEO:{}};
global.document={documentElement:{lang:"en"}};
require("./public/qr.js");
const urls=JSON.parse(require("node:fs").readFileSync(0,"utf8"));
process.stdout.write(JSON.stringify(urls.map(window.CEO.qr)));"""
    rand = random.Random(7)
    def token(n):
        return ''.join(rand.choice(string.ascii_letters + string.digits + '-_') for _ in range(n))
    urls = ['http://192.168.1.99:8734/respond.html#' + token(43),
            'https://office.example.test:8734/survey.html#' + token(43),
            'http://127.0.0.1:8733/respond.html#Сургалт',
            'http://localhost/#" onclick="alert(1)"><script>alert(1)</script>']
    for n in (14,26,42,62,84,106,122,152,180,213,251,287,331,362,412):
        urls.extend('http://a/#' + token(n - 10 + x) for x in (-1, 0))
    urls.append('http://a/#' + token(190))
    invalid = ['', 'a'*413, 'б'*206, None]
    data = subprocess.check_output(['node', '-e', source], cwd=HERE,
                                   input=json.dumps(urls + invalid).encode())
    outputs = json.loads(data)
    assert outputs[len(urls):] == [''] * len(invalid)
    for url, svg in zip(urls, outputs):
        assert svg and url not in svg and '<script' not in svg and 'onclick' not in svg
        assert decode(svg.encode()) == url, 'Round trip failed at ' + str(len(url))
    print(f'ZBar decoded {len(urls)} of {len(urls)} rendered SVGs, including 200-byte and 412-byte URLs.')


if __name__ == '__main__':
    verify()
