"""Local owner controls for a private, foreground Oyudent Link session."""
import json
import math
import os
from pathlib import Path
import re
import signal
import subprocess
import tempfile
import threading
import time

import link_host
import server as srv

MAC_CLI = ("/Applications/Tailscale.app/Contents/MacOS/Tailscale",
           "/opt/homebrew/bin/tailscale", "/usr/local/bin/tailscale")
TARGET = "http://127.0.0.1:8766"
APPROVAL = re.compile(r"https://login\.tailscale\.com/admin/[a-zA-Z0-9_/?&=.%:-]+")
RETRY_DELAYS = (5, 10, 20, 40, 60, 120, 180)
HEALTH_INTERVAL = 60


def cli_path():
    return next((p for p in MAC_CLI if Path(p).is_file() and os.access(p, os.X_OK)), None)


def read_cli(cli, *args):
    proc = subprocess.run([cli, *args, "--json"], timeout=5, check=True, capture_output=True,
                          stdin=subprocess.DEVNULL, env=dict(os.environ, TAILSCALE_BE_CLI="1"))
    data = json.loads(proc.stdout)
    if data is None and args == ("serve", "status"):
        return {}
    if type(data) is not dict:
        raise ValueError("Unexpected Tailscale response")
    return data


def identity(data):
    if data.get("BackendState") != "Running":
        raise ValueError("Connect to the private network first.")
    device = data["Self"]
    user = data["User"][str(device["UserID"])]
    if device.get("Tags") or device.get("Online") is False:
        raise ValueError("Connect as the owner.")
    return link_host.settings("https://" + device["DNSName"].lower().rstrip("."), user["LoginName"])


def route(config, host):
    """Accept only an exact private HTTPS mapping. Include foreground Serve sessions."""
    target = host + ":443"
    found = False
    stack = [config]
    while stack:
        item = stack.pop()
        if not isinstance(item, dict):
            return "busy"
        if (item.get("AllowFunnel") or {}).get(target):
            return "busy"
        tcp = item.get("TCP") or {}
        web = item.get("Web") or {}
        if "443" in tcp or any(key.endswith(":443") for key in web):
            handlers = web.get(target, {}).get("Handlers") or {}
            if (found or tcp.get("443", {}).get("HTTPS") is not True
                    or set(handlers) != {"/"} or handlers["/"].get("Proxy") != TARGET
                    or any(k != target and k.endswith(":443") for k in web)):
                return "busy"
            found = True
        stack.extend((item.get("Foreground") or {}).values())
    return "active" if found else "free"


_ERRORS = (subprocess.SubprocessError, OSError, ValueError, KeyError, AttributeError, TypeError)


class LinkService:
    def __init__(self, computers):
        self.computers = computers
        self.lock = threading.RLock()
        self.gateway = self.process = None
        self.approval = ""
        self.closed = False
        self.auto_file = self.computers.db_file.parent / "link-resume"
        self.recent = {}
        self.started = 0
        # Only the foreground Mac process which the owner opted in to can
        # reconnect. A stale callback cannot re-arm a stopped session.
        self._target = ""
        self._timer = None
        self._generation = 0
        self._due = 0
        self._attempt = 0
        self._starts = []
        self._verified = False
        self._pause = ""

    @staticmethod
    def _account(host, login):
        return srv.digest(host + "\n" + login).hex()

    def _remember(self, account):
        if account:
            tmp = tempfile.NamedTemporaryFile(dir=self.auto_file.parent, mode="w", delete=False)
            try:
                with tmp:
                    tmp.write(account)
                os.replace(tmp.name, self.auto_file)
            finally:
                Path(tmp.name).unlink(missing_ok=True)
        else:
            self.auto_file.unlink(missing_ok=True)

    def _saved(self):
        try:
            if self.auto_file.is_symlink() or not self.auto_file.is_file() or self.auto_file.stat().st_size != 64:
                return ""
            saved = self.auto_file.read_text(encoding="ascii")
            return saved if re.fullmatch(r"[0-9a-f]{64}", saved) else ""
        except (OSError, UnicodeError):
            return ""

    def _cancel_timer(self):
        self._generation += 1
        self._due = 0
        if self._timer is not None:
            self._timer.cancel()
            self._timer = None

    def _arm(self, account="", reason=""):
        self._cancel_timer()
        self._target = account
        self._attempt = 0
        self._starts = []
        self._pause = reason

    def _schedule(self, seconds):
        if self.closed or not self._target or self._timer is not None:
            return
        self._generation += 1
        self._due = time.monotonic() + seconds
        self._timer = threading.Timer(seconds, self._check, args=(self._generation,))
        self._timer.daemon = True
        self._timer.start()

    def _retry(self):
        if not self._target or self._timer is not None:
            return
        if self._attempt >= len(RETRY_DELAYS):
            self._arm(reason="exhausted")
            return
        self._schedule(RETRY_DELAYS[self._attempt])
        self._attempt += 1

    def _check(self, generation):
        with self.lock:
            if self.closed or generation != self._generation or not self._target:
                return
            self._cancel_timer()
            if self._saved() != self._target:
                self._arm()
                return
            try:
                # Read-only probes until the same owner, hostname and an
                # unoccupied private HTTPS route are all verified again.
                action = "link.status" if self.gateway else "link.start"
                self.manage({"action": action}, expected=self._target)
            except (srv.Problem, OSError):
                self._arm(reason="launch")

    def resume(self):
        """Schedule only bounded retries for the verified Mac selected by the owner."""
        with self.lock:
            if self.closed or self._timer is not None:
                return
            account = self._saved()
            if account:
                self._arm(account)
                self._check(self._generation)

    def _code(self, access, peer=None):
        now = time.monotonic()
        self.recent = {key: expires for key, expires in self.recent.items() if expires > now}
        srv.check(len(self.recent) < 100, "Wait for previous codes to expire.", 429)
        for _ in range(10):
            if peer:
                value = self.computers.invite(peer)
            else:
                codes = access.issue(limit=1)
                srv.check(codes, "Both browser slots are in use. Disconnect a browser first.", 409)
                value = codes[0]
            key = srv.digest(value)
            if key not in self.recent:
                self.recent[key] = now + 300
                return value
        raise srv.Problem("Please request another code.", 409)

    def _watch(self, process):
        try:
            for line in process.stdout:
                match = APPROVAL.search(line)
                if match:
                    with self.lock:
                        if self.process is process:
                            self.approval = match[0]
        finally:
            process.stdout.close()
            process.wait()
            with self.lock:
                if self.process is process:
                    retry = self._verified and not self.approval
                    self._stop()
                    if retry:
                        self._retry()
                    else:
                        self._arm(reason="launch")

    def _start(self, cli, host, login):
        try:
            gateway = link_host.make_server(self.computers.db_file, host, login)
        except (OSError, ValueError) as exc:
            raise srv.Problem("Link could not start. Close any other Link gateway on this Mac and retry.", 409) from exc
        gateway.computers = self.computers
        self.gateway = gateway
        self.started = time.monotonic()
        threading.Thread(target=gateway.serve_forever, kwargs={"poll_interval": 0.1}, daemon=True).start()
        try:
            self.process = subprocess.Popen([cli, "serve", "--https=443", TARGET],
                env=dict(os.environ, TAILSCALE_BE_CLI="1"), stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace")
            threading.Thread(target=self._watch, args=(self.process,), daemon=True).start()
        except OSError as exc:
            self._stop()
            raise srv.Problem("Tailscale Serve could not start. Reconnect Tailscale and retry.", 409) from exc

    def _stop(self):
        # If HTTPS approval was interrupted, wait for an explicit owner retry.
        if self.approval and not self._verified and self._target:
            self._arm(reason="approval")
        self._cancel_timer()
        self._verified = False
        gateway, process = self.gateway, self.process
        self.gateway = self.process = None
        self.approval = ""
        self.computers.cancel_invite()
        if gateway:
            gateway.access.suspend()
            gateway.shutdown()
            gateway.server_close()
        if process and process.poll() is None:
            try:
                process.send_signal(signal.SIGINT)
                process.wait(timeout=2)
            except subprocess.TimeoutExpired:
                process.terminate()
            except ProcessLookupError:
                pass

    def stop(self):
        with self.lock:
            self.closed = True
            self._arm()
            self._stop()

    def manage(self, body, expected=None):
        with self.lock:
            state = self._command(body, expected)
            phase = state["phase"]
            if self._target and self._saved() != self._target:
                self._arm()
            if self._target:
                if phase == "active":
                    self._attempt = 0
                    self._schedule(HEALTH_INTERVAL)
                elif phase == "starting":
                    self._schedule(10)
                elif phase in ("ready", "retry", "signin", "unavailable"):
                    self._retry()
                else:
                    self._arm(reason=phase)
            if not self.gateway and self._timer is not None:
                state["reconnectIn"] = max(1, math.ceil(self._due - time.monotonic()))
            if self._pause and phase in ("signin", "ready", "retry"):
                state["paused"] = self._pause
            return state

    def _command(self, body, expected):
        action = body.get("action")
        srv.check(not self.closed, "Link is closing.", 409)
        srv.check(action in ("link.status", "link.start", "link.stop", "link.issue", "link.revoke", "link.agent",
                             "link.disconnect", "link.auto"),
                  "Unknown Link action.")
        fields = {"action"} | {"link.agent": {"peer"}, "link.disconnect": {"id"},
                               "link.auto": {"enabled"}}.get(action, set())
        srv.check(set(body) == fields, "Unexpected Link option.")
        if action == "link.stop":
            self._arm()
            self._stop()
            self._remember("")
            return dict(ok=True, phase="ready")
        if action == "link.disconnect":
            srv.check(self.gateway and self.gateway.access.disconnect(srv.field(body, "id")),
                      "Refresh to see the current computers.", 409)
        if action == "link.auto":
            srv.check(type(body["enabled"]) is bool, "Choose whether to resume sharing.")
            if not body["enabled"]:
                self._arm()
                self._remember("")
        if action == "link.revoke":
            if self.gateway:
                self.gateway.access.revoke()
            else:
                link_host.forget_browsers(self.computers.db_file)
            self.computers.cancel_invite()
        cli = cli_path()
        if not cli:
            if self.gateway:
                self._stop()
            return dict(ok=True, phase="install")
        try:
            status = read_cli(cli, "status")
        except _ERRORS:
            if self.gateway:
                self._stop()
            return dict(ok=True, phase="signin", reason="offline")
        try:
            host, login = identity(status)
        except _ERRORS:
            if self.gateway:
                self._stop()
            backend = status.get("BackendState")
            if backend in ("Starting", "NoState", "Stopped") or (
                    backend == "Running" and isinstance(status.get("Self"), dict)
                    and status["Self"].get("Online") is False):
                reason = "offline"
            else:
                reason = "login" if backend in ("NeedsLogin", "NeedsMachineAuth") else "identity"
                self._arm(reason=reason if self._target else "")
            return dict(ok=True, phase="signin", reason=reason)
        account = self._account(host, login)
        saved = self._saved()
        if self._pause == "login" or (self._pause == "identity" and saved == account):
            self._pause = ""
        info = dict(ok=True, url="https://" + host + "/", login=login, auto=saved == account)
        if ((expected and expected != account) or (self._target and self._target != account)
                or (self.gateway and (self.gateway.link_host != host or self.gateway.link_login != login))):
            if self.gateway:
                self._stop()
            self._arm(reason="identity")
            return dict(info, phase="retry")
        try:
            mapping = route(read_cli(cli, "serve", "status"), host)
        except _ERRORS:
            if self.gateway:
                self._stop()
            return dict(ok=True, phase="unavailable")
        if self.gateway and self.process.poll() is not None:
            if not self._verified or self.approval:
                self._arm(reason="launch")
            self._stop()
            return dict(info, phase="retry")
        if mapping == "busy" or (not self.gateway and mapping != "free"):
            if self.gateway:
                self._stop()
            return dict(info, phase="busy")
        if not self.gateway and action == "link.start":
            if expected:
                if self._saved() != expected:
                    self._arm()
                    return dict(info, phase="ready", auto=False)
                now = time.monotonic()
                self._starts = [stamp for stamp in self._starts if now - stamp < 600]
                if len(self._starts) >= 3:
                    self._arm(reason="exhausted")
                    return dict(info, phase="retry")
                self._starts.append(now)
            else:
                self._arm(account if saved == account else "")
            try:
                self._start(cli, host, login)
            except srv.Problem:
                self._arm(reason="launch")
                raise
        if not self.gateway:
            return dict(info, phase="ready")
        if mapping != "active":
            if self._verified:
                self._stop()
                return dict(info, phase="retry")
            if time.monotonic() - self.started >= 180:
                self._arm(reason="approval")
                self._stop()
                return dict(info, phase="retry")
            return dict(info, phase="starting", approval=self.approval)
        self._verified = True
        self.approval = ""
        access = self.gateway.access
        if action == "link.issue":
            info["code"] = self._code(access)
        if action == "link.agent":
            info["code"] = self._code(access, srv.field(body, "peer"))
        if action == "link.auto":
            if body["enabled"]:
                self._remember(account)
                self._arm(account)
            info["auto"] = body["enabled"]
        return dict(info, phase="active", **access.summary())
