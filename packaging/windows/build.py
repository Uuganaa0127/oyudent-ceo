"""Build an x64 Windows desktop installer. Build dependencies only: Python, Clang and LLD."""
from pathlib import Path
import ast
import json
import os
import re
import shutil
import struct
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parent
EXE = ROOT / 'Oyudent-Link-3.0.0-Setup-x64.exe'


def aligned(data):
    return data + bytes(-len(data) % 4)


def resource(kind, ident, data):
    return struct.pack('<IIHHHHIHHII', len(data), 32, 65535, kind, 65535, ident,
                       0, 0x1030 if kind else 0, 0, 0, 0) + aligned(data)


def icon():
    # 32-bit bitmap and a one-bit mask for older shells.
    bg = (41, 25, 14, 255)
    pixels, mask = bytearray(), bytearray()
    for y in reversed(range(32)):
        row = 0
        for x in range(32):
            a, b = max(0, 7-x, x-24), max(0, 7-y, y-24)
            edge = a*a + b*b > 49
            ring = 28 <= (x-15.5)**2 + (y-15.5)**2 <= 96
            color = (192 + y, 238-x, 60, 255) if ring else bg
            pixels.extend(bytes(4) if edge else bytes(color))
            row = row << 1 | edge
        mask.extend(row.to_bytes(4, 'big'))
    bmp = struct.pack('<IiiHHIIIIII', 40, 32, 64, 1, 32, 0, len(pixels), 0, 0, 0, 0) + pixels + mask
    group = struct.pack('<HHHBBBBHHIH', 0, 1, 1, 32, 32, 0, 0, 1, 32, len(bmp), 1)
    return resource(3, 1, bmp) + resource(14, 1, group)


def version():
    def wide(s):
        return (s + '\0').encode('utf-16-le')
    def block(name, value=b'', children=b'', binary=False):
        payload = aligned(struct.pack('<HHH', 0, len(value) if binary else len(value)//2,
                                     int(not binary)) + wide(name)) + aligned(value) + children
        return struct.pack('<H', len(payload)) + payload[2:]
    props = {'ProductName': 'Oyudent Link', 'FileDescription': 'Oyudent Link for Windows',
             'FileVersion': '3.0.0', 'ProductVersion': '3.0.0'}
    strings = b''.join(block(name, wide(s)) for name, s in props.items())
    info = block('StringFileInfo', children=block('040904B0', children=strings))
    lang = block('VarFileInfo', children=block('Translation', struct.pack('<HH', 1033, 1200), binary=True))
    fixed = struct.pack('<13I', 0xfeef04bd, 65536, 0x30000, 0, 0x30000, 0, 63, 0, 0x40004, 1, 0, 0, 0)
    return resource(16, 1, block('VS_VERSION_INFO', fixed, info + lang, binary=True))


def linker():
    if shutil.which('lld-link'):
        return ['lld-link']
    rust = subprocess.check_output(['rustc', '--print', 'sysroot'], text=True).strip()
    return [str(next(Path(rust).glob('lib/rustlib/*/bin/rust-lld'))), '-flavor', 'link']


def imports():
    libs = {}
    for lib, name in re.findall(r'^API\((\w+),[^,]+,(\w+),', (ROOT/'win.h').read_text(), re.M):
        libs.setdefault(lib, []).append(name)
    return libs


def schema(tmp):
    """Use the server's exact public bilingual labels, without importing server code."""
    symbols = {}
    def literal(node):
        if isinstance(node, ast.Name):
            return symbols[node.id]
        if isinstance(node, ast.Tuple):
            result = []
            for item in node.elts:
                if isinstance(item, ast.Starred):
                    result.extend(literal(item.value))
                else:
                    result.append(literal(item))
            return result
        if isinstance(node, ast.Dict):
            return {literal(k): literal(v) for k, v in zip(node.keys, node.values)}
        return ast.literal_eval(node)

    for filename in ('agent_packets.py', 'agents.py'):
        for n in ast.parse((ROOT.parent.parent / filename).read_text(encoding='utf-8')).body:
            if isinstance(n, ast.Assign) and isinstance(n.targets[0], ast.Name):
                name = n.targets[0].id
                if name in ('_COUNTS', '_PROGRESS', '_STEPS', 'TITLES'):
                    symbols[name] = literal(n.value)
    def string(text):
        return json.dumps(text, ensure_ascii=False)
    rows = []
    for key, labels in symbols['_COUNTS'].items():
        for i, lang in enumerate(('en', 'mn')):
            assert 1 <= len(labels) <= 8
            names = ','.join(string(row[i]) for row in labels)
            steps = labels.index(symbols['_STEPS']) if symbols['_STEPS'] in labels else -1
            fields = ','.join(map(string, (key, lang, symbols['TITLES'][key][i])))
            rows.append('{'+fields+',{'+names+'},'+str(steps)+'},')
    (tmp/'schema.inc').write_text('\n'.join(rows), encoding='utf-8')


def build(out=EXE):
    link = linker()
    with tempfile.TemporaryDirectory() as directory:
        tmp = Path(directory)
        def run(*args):
            subprocess.run(args, cwd=tmp, check=True)
        schema(tmp)
        libs = imports()
        for dll, names in libs.items():
            (tmp/(dll+'.def')).write_text('LIBRARY '+dll+'.dll\nEXPORTS\n'+'\n'.join(names)+'\n')
            run(*link, '-lib', '/machine:x64', '/def:'+dll+'.def', '/out:'+dll+'.lib')
        manifest = (ROOT/'app.manifest').read_bytes()
        (tmp/'app.res').write_bytes(resource(0, 0, b'') + icon() + version() + resource(24, 1, manifest))
        run(os.environ.get('CC', 'clang'), '--target=x86_64-pc-windows-msvc', '-std=c11', '-Os',
            '-ffreestanding', '-fno-builtin', '-Wall', '-Wextra', '-Werror', '-I', str(tmp),
            '-c', str(ROOT/'app.c'), '-o', 'app.obj')
        run(*link, '/entry:run', '/nodefaultlib', '/subsystem:windows', '/machine:x64',
            '/dynamicbase', '/nxcompat', '/timestamp:0', '/opt:ref', '/manifest:no', '/out:app.exe',
            'app.obj', 'app.res', *(dll+'.lib' for dll in libs))
        shutil.copyfile(tmp/'app.exe', out)


if __name__ == '__main__':
    build()
    print(EXE)
