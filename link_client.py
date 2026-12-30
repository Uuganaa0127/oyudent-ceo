"""Foreground Windows companion. A model may return text, never computer actions."""
import getpass
import http.client
import json
from pathlib import Path
import re
import ssl
import sys
import time
import webbrowser

if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))

import agent_packets
import local_ollama


def hostname(address):
    # Require the Mac's private Serve hostname, not an IP, credentials, path, or arbitrary relay.
    label = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
    match = re.fullmatch(rf"(?:https://)?({label}\.{label}\.ts\.net)/?", address.lower().strip())
    if not match:
        raise ValueError("Enter your Mac's HTTPS address ending in .ts.net, without a path or port.")
    return match[1]


def send(host, data):
    connection = http.client.HTTPSConnection(hostname(host), 443, timeout=20, context=ssl.create_default_context())
    try:
        connection.request("POST", "/link-agent", json.dumps(data).encode(), {"Content-Type": "application/json"})
        response = connection.getresponse()
        if response.status in (401, 403):
            raise ValueError("Check your Tailscale account, Mac address and private PC pairing code.")
        if response.status == 409:
            raise ValueError("This task is no longer pending. Check its result on the Mac.")
        if response.status != 200:
            raise OSError("Link returned an error.")
        raw = response.read(100001)
        if len(raw) > 100000:
            raise ValueError("Unexpected reply from the Mac.")
        reply = json.loads(raw)
        if type(reply) is not dict or reply.get("ok") is not True:
            raise ValueError("Unexpected reply from the Mac.")
        return reply
    finally:
        connection.close()


def receiver(host, code, model, post=send):
    if re.fullmatch(r"[0-9]{6}", code):
        code = post(host, dict(action="pair", code=code)).get("code", "")
    token = re.fullmatch(r"OYU1\.(home|work)\.[A-Za-z0-9_-]{43}", code)
    if not token:
        raise ValueError("Use the AI pairing code from Computers on your Mac.")
    peer = token[1]
    print(f"AI receiver on {peer.title()} PC. Waiting for tasks. Press Ctrl+C to stop.")
    outgoing = None
    connected = False
    while True:
        try:
            if outgoing is not None:
                post(host, dict(action="reply", code=code, packet=outgoing))
                outgoing = None
                print("Result returned to Oyudent Link.")
            reply = post(host, dict(action="poll", code=code, model=model))
            if not connected:
                print("Connected to the Mac.")
                connected = True
            task = reply.get("task")
            if task is None:
                time.sleep(8)
                continue
            now = int(time.time())
            agent_packets.validate_request(task, "mac", peer, now)
            print("Reviewing", task["agent"], "on this PC.")
            outgoing = agent_packets.make_response(task, model, now)
        except ssl.SSLCertVerificationError as exc:
            raise ValueError("The Mac's HTTPS certificate could not be verified. Check its address.") from exc
        except (OSError, http.client.HTTPException):
            print("Mac temporarily unavailable. Retrying in 15 seconds.")
            connected = False
            time.sleep(15)


def main():
    print("Oyudent Link | Windows")
    host = hostname(input("Private HTTPS address shown on your Mac: "))
    print(f"Opening https://{host}/. Use a browser sign-in code from the Mac.")
    webbrowser.open(f"https://{host}/")
    if input("Also receive AI tasks on this PC for this session? [y/N] ").strip().lower() != "y":
        return
    print("Check the Mac address above before entering a private AI code.")
    code = getpass.getpass("PC pairing code (hidden): ").strip()
    try:
        models = [name for name in local_ollama.models() if name.isprintable() and 0 < len(name) <= 180]
    except ValueError:
        models = []
    print("0. Built-in summaries only")
    for i, name in enumerate(models, 1):
        print(f"{i}. {name}")
    choice = input("Choose a local model number, or press Enter for 0: ").strip() or "0"
    if not choice.isdecimal() or int(choice) > len(models):
        raise ValueError("Select a listed model number.")
    receiver(host, code, ([""] + models)[int(choice)])


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nReceiver stopped.")
    except (ValueError, EOFError, OSError) as exc:
        sys.exit(str(exc))
