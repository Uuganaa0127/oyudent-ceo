"""Optional, on-demand bridge to the Mac's on-device language model. No installer or network."""
import json
from pathlib import Path
import platform
import subprocess
import sys
import tempfile
import threading

NAME = "Apple Intelligence · English"
_source = Path(__file__).resolve().parent / "OnDevice.swift"
_packaged = _source.with_name("OyudentModel")
_lock = threading.Lock()
_cache = None


def supported():
    return (sys.platform == "darwin" and platform.machine() == "arm64"
            and int(platform.mac_ver()[0].split(".")[0] or 0) >= 26
            and (_packaged.is_file() or (_source.is_file() and Path("/usr/bin/xcrun").is_file()
            and (Path("/Applications/Xcode.app").is_dir()
                 or Path("/Library/Developer/CommandLineTools").is_dir()))))


def _bridge():
    # Never run binaries from a predictable shared temp path. Rebuild after a server restart.
    global _cache
    if _packaged.is_file() and supported():
        return _packaged
    if _cache:
        return Path(_cache.name) / "ondevice"
    if not supported():
        raise ValueError("The Mac model needs macOS 26, Apple silicon and Swift tools.")
    folder = tempfile.TemporaryDirectory(prefix="oyudent-model-")
    out = Path(folder.name) / "ondevice"
    try:
        subprocess.run(["/usr/bin/xcrun", "swiftc", "-parse-as-library", str(_source), "-o", str(out)],
                       check=True, capture_output=True, timeout=80, stdin=subprocess.DEVNULL)
    except (OSError, subprocess.SubprocessError):
        folder.cleanup()
        raise ValueError("The Mac model helper could not start. Check the installed macOS SDK.") from None
    _cache = folder
    return out


def ask(instruction, prompt):
    # Serialize requests to avoid overloading the on-device model.
    if not _lock.acquire(timeout=2):
        raise ValueError("Another local request is still running. Try again shortly.")
    try:
        payload = json.dumps({"system":instruction, "prompt":prompt, "language":"en"},ensure_ascii=False)
        result = subprocess.run([str(_bridge())],input=payload,capture_output=True,timeout=90,encoding="utf-8")
        if result.returncode == 2:
            raise ValueError("Apple Intelligence is unavailable. Use the built-in checks or a local Ollama model.")
        if result.returncode or not result.stdout.strip():
            raise ValueError("The Mac model could not answer. Try a shorter English prompt or use the built-in checks.")
        return result.stdout.strip()
    except (OSError, subprocess.SubprocessError):
        raise ValueError("The Mac model did not respond. Built-in checks are available.") from None
    finally:
        _lock.release()
