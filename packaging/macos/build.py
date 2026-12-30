"""Build the personal Apple Silicon installer with a relocatable CPython 3.12 runtime."""
from pathlib import Path
import os
import plistlib
import shutil
import subprocess
import sys
import struct
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(ROOT))
from versions import VERSION

RUNTIME = Path(os.environ.get("OYUDENT_CPYTHON", Path.home()/".cache/codex-runtimes/codex-primary-runtime/dependencies/python"))
OUT = HERE / "build"
OUT.mkdir(exist_ok=True)
CACHE = OUT / "module-cache"
ARCHIVE = ROOT.parent / f"Oyudent-Link-{VERSION}-Mac-arm64.zip"
APP = "Oyudent Link.app"


def run(*args):
    subprocess.run(list(map(str, args)), check=True)


def sign(path):
    run("/usr/bin/codesign", "--force", "--sign", "-", "--timestamp=none", path)


def compile_swift(src, out, *args):
    run("/usr/bin/swiftc", "-module-cache-path", CACHE, "-target", "arm64-apple-macosx13.0",
        "-O", *args, src, "-o", out)


def runtime(dest):
    lib = RUNTIME / "lib/python3.12"
    assert (lib / "LICENSE.txt").is_file()
    (dest/"bin").mkdir(parents=True)
    python = dest/"bin/python3.12"
    shutil.copyfile(RUNTIME/"bin/python3.12", python)
    python.chmod(0o755)
    sign(python)
    std = dest/"lib/python3.12"
    shutil.copytree(lib, std, copy_function=shutil.copyfile,
        ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "site-packages", "test", "tests",
            "lib2to3", "venv", "ensurepip", "tkinter", "turtledemo", "idlelib", "config-*", "_tkinter.*",
            "_xx*", "xxsubtype.*", "readline.*", "_curses*", "_dbm.*", "curses", "turtle.py", ".DS_Store"))
    for mod in (std/"lib-dynload").glob("*.so"):
        mod.chmod(0o755)
        sign(mod)
    license = next(lib.glob("site-packages/packaging-*.dist-info/licenses/LICENSE.APACHE"))
    shutil.copyfile(license, dest/"Apache-2.0.txt")
    (dest/"NOTICE.txt").write_text("CPython 3.12, Python Software Foundation. See lib/python3.12/LICENSE.txt.\n"
        "Standard library redistributed without optional packages, developer tools, Tk or tests.\n"
        "OpenSSL 3, Copyright The OpenSSL Project Authors, Apache License 2.0. See Apache-2.0.txt.\n"
        "SQLite, public domain. https://sqlite.org/copyright.html\n"
        "zlib, Jean-loup Gailly and Mark Adler. https://zlib.net/zlib_license.html\n")
    return python


def verify(app):
    run("/usr/bin/codesign", "--verify", "--strict", "--deep", app)
    run(app/"Contents/MacOS/OyudentLink", "--verify-bundle")
    res = app/"Contents/Resources"
    python = res/"runtime/bin/python3.12"
    run(python,"-I","-B","-c", """
import sys, pathlib, tempfile, ssl, sqlite3
p = pathlib.Path(sys.argv[1])
sys.path.insert(0, str(p))
import server, link_service, versions, salary_excel, zipfile
with zipfile.ZipFile(salary_excel.TEMPLATE) as xlsx:
    assert xlsx.read('xl/worksheets/sheet1.xml') and xlsx.read('xl/styles.xml')
assert versions.VERSION == sys.argv[2] and server.PUBLIC == p/'public'
assert pathlib.Path(sys.prefix).resolve() == p.parent/'runtime', sys.prefix
with tempfile.TemporaryDirectory() as d:
    path = server.initialize(d, personal=True)
    with server.database(path) as con:
        assert server.is_personal(con)
        assert con.execute('PRAGMA quick_check').fetchone()[0] == 'ok'
print('Embedded runtime, isolated Live workspace and SQLite OK')
""", res/"workspace",VERSION)
    run(python,"-I","-B",res/"workspace/server.py","--help")


def build():
    with tempfile.TemporaryDirectory(dir=OUT) as d:
        tmp = Path(d)
        app = tmp/APP
        contents = app/"Contents"
        bin = contents/"MacOS"
        res = contents/"Resources"
        workspace = res/"workspace"
        bin.mkdir(parents=True)
        workspace.mkdir(parents=True)
        info = dict(CFBundleName="Oyudent Link", CFBundleDisplayName="Oyudent Link",
            CFBundleIdentifier="mn.oyudent.link", CFBundleExecutable="OyudentLink",
            CFBundleShortVersionString=VERSION, CFBundleVersion=VERSION, CFBundlePackageType="APPL",
            CFBundleInfoDictionaryVersion="6.0", LSMinimumSystemVersion="13.0", CFBundleIconFile="Oyudent.icns",
            NSHighResolutionCapable=True, NSPrincipalClass="NSApplication", NSDisableAutomaticTermination=True)
        (contents/"Info.plist").write_bytes(plistlib.dumps(info))
        compile_swift(HERE/"Launcher.swift", bin/"OyudentLink")
        icons = tmp/"Oyudent.iconset"
        icons.mkdir()
        compile_swift(HERE/"Icon.swift", tmp/"icon")
        run(tmp/"icon", icons)
        # The modern ICNS format is a container of length-prefixed PNGs.
        chunks = []
        for tag, size in (("icp4","16x16"), ("ic11","16x16@2x"), ("icp5","32x32"),
                          ("ic12","32x32@2x"), ("ic07","128x128"), ("ic13","128x128@2x"),
                          ("ic08","256x256"), ("ic14","256x256@2x"), ("ic09","512x512"), ("ic10","512x512@2x")):
            image = (icons / ("icon_" + size + ".png")).read_bytes()
            assert image[1:4] == b"PNG"
            chunks.append(struct.pack(">4sI", tag.encode(), len(image) + 8) + image)
        payload = b"".join(chunks)
        (res/"Oyudent.icns").write_bytes(struct.pack(">4sI", b"icns", len(payload) + 8) + payload)
        runtime(res/"runtime")
        for f in ROOT.glob("*.py"):
            if not f.name.startswith("test_") and f.name not in ("qr_test.py","sample_data.py"):
                shutil.copyfile(f, workspace/f.name)
        for name in ("LICENSES.txt", "OYUDENT-LINK.md", "CHANGELOG.md"):
            shutil.copyfile(ROOT/name,workspace/name)
        (workspace/"source").mkdir()
        shutil.copyfile(ROOT/"source/salary-styles.xlsx", workspace/"source/salary-styles.xlsx")
        shutil.copytree(ROOT/"public", workspace/"public", copy_function=shutil.copyfile,
                        ignore=shutil.ignore_patterns(".DS_Store", "*.map", ".*"))
        compile_swift(ROOT/"SlipRead.swift", workspace/"OyudentSlipReader")
        compile_swift(ROOT/"OnDevice.swift", workspace/"OyudentModel", "-parse-as-library")
        sign(workspace/"OyudentSlipReader")
        sign(workspace/"OyudentModel")
        sign(app)
        verify(app)
        archive = tmp/"release.zip"
        run("/usr/bin/ditto", "-c", "-k", "--keepParent", "--norsrc", app, archive)
        run("/usr/bin/ditto", "-x", "-k", archive, tmp/"check")
        verify(tmp/"check"/APP)
        old = ROOT.parent / "Oyudent-Link-2.9.0-Mac-arm64.zip"
        if old.is_file():
            run("/usr/bin/ditto", "-x", "-k", old, tmp/"prior")
            run(app/"Contents/MacOS/OyudentLink", "--verify-bundle", tmp/"prior"/APP)
            print("2.9.0 to 3.0.0 in-place upgrade verified in a temporary Applications folder")
        if (OUT/APP).exists():
            if (OUT/APP).is_symlink(): raise ValueError("Unexpected output path")
            shutil.rmtree(OUT/APP)
        app.rename(OUT/APP)
        archive.replace(ARCHIVE)
        print(ARCHIVE, ARCHIVE.stat().st_size)


if __name__ == "__main__":
    build()
