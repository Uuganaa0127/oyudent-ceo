"""Best-effort, offline text extraction from an already validated bank slip."""
from pathlib import Path
import os
import subprocess
import sys
import tempfile
import threading
import time

_ROOT = Path(__file__).resolve().parent
_FORMATS = {"image/png": (".png", b"\x89PNG\r\n\x1a\n"),
            "image/jpeg": (".jpg", b"\xff\xd8\xff"),
            "application/pdf": (".pdf", b"%PDF-")}
_MAX_BYTES = 3 * 1024 * 1024
_MAX_TEXT = 48000
_TIMEOUT = 18
_lock = threading.Lock()
_mac_cache = None


def _mac_reader(deadline):
    """Compile the bundled source once per session, outside shared executable paths."""
    global _mac_cache
    reader = _ROOT / "OyudentSlipReader"
    if reader.is_file():
        return reader
    if _mac_cache:
        return Path(_mac_cache.name) / "reader"
    if not (Path("/Library/Developer/CommandLineTools").is_dir() or
            Path("/Applications/Xcode.app").is_dir()):
        return None  # Avoid triggering a developer tools installer.
    folder = tempfile.TemporaryDirectory(prefix="oyudent-reader-")
    binary = Path(folder.name) / "reader"
    try:
        subprocess.run(["/usr/bin/swiftc", "-module-cache-path", folder.name,
                        str(_ROOT / "SlipRead.swift"), "-o", str(binary)],
                       stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                       check=True, timeout=deadline - time.monotonic())
    except (OSError, subprocess.SubprocessError):
        folder.cleanup()
        return None
    _mac_cache = folder
    return binary


def _commands(path, deadline):
    if sys.platform == "darwin":
        reader = _mac_reader(deadline)
        if reader:
            yield [str(reader), str(path)]
    elif sys.platform == "win32":
        windows = Path(os.environ.get("SystemRoot", r"C:\Windows"))
        shell = windows / "System32/WindowsPowerShell/v1.0/powershell.exe"
        if windows.is_absolute() and shell.is_file():
            yield [str(shell), "-NoLogo", "-NoProfile", "-NonInteractive", "-File",
                   str(_ROOT / "SlipRead.ps1"), str(path)]
    if sys.platform in ("darwin", "linux"):
        # Fixed install locations only. Never search the upload or working directory.
        pdf = path.suffix == ".pdf"
        for directory in ("/usr/bin", "/opt/homebrew/bin", "/usr/local/bin"):
            tool = Path(directory) / ("pdftotext" if pdf else "tesseract")
            if tool.is_file():
                if pdf:
                    yield [str(tool), "-f", "1", "-l", "4", "-layout", "-enc", "UTF-8", str(path), "-"]
                else:
                    yield [str(tool), str(path), "stdout"]
                break


def _read(command, deadline):
    # Bound the pipe too, including output from optional third-party tools.
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        return ""
    with subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL, cwd=_ROOT) as proc:
        timer = threading.Timer(remaining, proc.kill)
        timer.start()
        try:
            raw = proc.stdout.read(4 * _MAX_TEXT + 1)
            if len(raw) > 4 * _MAX_TEXT:
                proc.kill()
                return ""
            if proc.wait() != 0:
                return ""
        finally:
            timer.cancel()
    text = raw.decode("utf-8-sig", errors="replace").replace("\x00", "")
    pages = ("\n".join(line.rstrip() for line in page.splitlines()).strip() for page in text.split("\f"))
    return "\f".join(page for page in pages if page)[:_MAX_TEXT]


def extract(data: bytes, mime: str) -> str:
    """Return only editable text. Invalid input, busy or missing readers yield an empty string."""
    if not isinstance(data, bytes) or len(data) > _MAX_BYTES or not isinstance(mime, str):
        return ""
    fmt = _FORMATS.get(mime)
    if not fmt or not data.startswith(fmt[1]) or not _lock.acquire(blocking=False):
        return ""
    deadline = time.monotonic() + _TIMEOUT
    try:
        with tempfile.TemporaryDirectory(prefix="oyudent-slip-") as temp:
            path = Path(temp) / ("input" + fmt[0])
            path.write_bytes(data)
            for command in _commands(path, deadline):
                try:
                    result = _read(command, deadline)
                except (OSError, subprocess.SubprocessError):
                    continue
                if result:
                    return result
    except OSError:
        pass
    finally:
        _lock.release()
    return ""
