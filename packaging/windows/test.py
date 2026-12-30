"""Rebuild the PE, inspect its ABI, then test packet handling and mocked WinHTTP."""
from pathlib import Path
import hashlib
import json
import struct
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True
import build


def inspect(image):
    u16 = lambda p: struct.unpack_from('<H', image, p)[0]
    u32 = lambda p: struct.unpack_from('<I', image, p)[0]
    name = lambda p: image[p:image.index(b'\0', p)].decode('ascii')
    pe = u32(60)
    assert image[:2] == b'MZ' and image[pe:pe+4] == b'PE\0\0'
    assert u16(pe+4) == 0x8664
    opt = pe + 24
    assert u16(opt) == 523 and u16(opt+68) == 2
    assert u16(opt+70) & 0x140 == 0x140  # ASLR and NX
    table = opt + u16(pe+20)
    sections = [table + 40*i for i in range(u16(pe+6))]

    def physical(rva):
        for p in sections:
            offset = rva - u32(p+12)
            if 0 <= offset < u32(p+16):
                return u32(p+20) + offset
        raise AssertionError(f'Unmapped RVA {rva:x}')

    assert physical(u32(opt+16))
    imports = {}
    desc = physical(u32(opt+120))
    while u32(desc):
        dll = name(physical(u32(desc+12))).lower()
        thunk = physical(u32(desc))
        names = set()
        while u32(thunk):
            names.add(name(physical(u32(thunk))+2))
            thunk += 8
        imports[dll] = names
        desc += 20
    assert set(imports) == {lib+'.dll' for lib in build.imports()}
    for dll, names in imports.items():
        assert names <= set(build.imports()[dll[:-4]])
    assert 'CopyFileW' in imports['kernel32.dll'] and 'ShellExecuteW' in imports['shell32.dll']
    assert 'WinHttpOpenRequest' in imports['winhttp.dll']
    assert imports['advapi32.dll'] == {'CredReadW', 'CredWriteW', 'CredDeleteW', 'CredFree'}
    res = physical(u32(opt+128))
    ids = {u32(res+16+8*i) for i in range(u16(res+14))}
    assert ids == {3, 14, 16, 24}
    assert (build.ROOT/'app.manifest').read_bytes() in image
    assert '3.0.0'.encode('utf-16-le') in image
    assert 'Find Mac'.encode('utf-16-le') in image
    assert struct.pack('<IIII',0x30000,0,0x30000,0) in image
    print('x64 Windows GUI, ASLR, NX, per-user manifest, icons, version and imports OK')


def main():
    with tempfile.TemporaryDirectory() as temp:
        tmp = Path(temp)
        rebuilt = tmp/'rebuilt.exe'
        build.build(rebuilt)
        image = rebuilt.read_bytes()
        assert build.EXE.read_bytes() == image, 'Run python3 build.py to refresh the installer.'
        inspect(image)
        print(hashlib.sha256(image).hexdigest(), build.EXE.name)
        build.schema(tmp)
        program = tmp/'native-test'
        subprocess.run(['clang', '-std=c11', '-Werror', '-Wall', '-Wextra', '-I', str(tmp),
                        str(build.ROOT/'test_receiver.c'), '-o', str(program)], check=True)
        lines = subprocess.check_output([str(program)], text=True).splitlines()
        assert len(lines) == 4
        sys.path.insert(0, str(build.ROOT.parent.parent))
        import agent_packets
        for i, line in enumerate(lines):
            reply = json.loads(line)
            packet = reply['packet']
            agent_packets.validate_response(packet, 'home', 'mac', 1800000000)
            assert packet['ok'] == (i < 2)
            if i == 0:
                assert 'Steps complete · 4 / 6' in packet['text']
            if i == 1:
                assert packet['text'] == 'Review\nОк 👩'
        print('Host validation, discovery, JSON, mock pairing, polling, retry, redirect rejection, '
              'local-only Ollama, saved reconnect, forget, fallback and Mac packet compatibility OK')


if __name__ == '__main__':
    main()
