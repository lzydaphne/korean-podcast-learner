"""Open the app with one click: update, install, start, open the browser.

``start.bat`` (Windows) and ``start.command`` (macOS) run this with any
Python 3.12 or later. Every step that has nothing to do is skipped, so a
second start is quick.
"""

import hashlib
import os
import pathlib
import platform
import re
import shutil
import subprocess
import sys
import time
import urllib.request
import webbrowser

import run

ROOT = pathlib.Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"
VENV = ROOT / ".venv"
WINDOWS = os.name == "nt"

HOST = "0.0.0.0"
BACKEND_PORT = 8000
FRONTEND_PORT = 5173
APP_URL = f"http://localhost:{FRONTEND_PORT}/"
HEALTH_URL = f"http://127.0.0.1:{BACKEND_PORT}/api/health"
READY_TIMEOUT = 120
# Local speech-to-text is part of the install, so a video without
# subtitles works without another step.
PYEXTRAS = os.environ.get("PYEXTRAS", "dev,whisper")


def say(message):
    print(f"▶ {message}", flush=True)


def fail(message):
    print(f"✖ {message}", flush=True)
    sys.exit(1)


def venv_python():
    if WINDOWS:
        return VENV / "Scripts" / "python.exe"
    return VENV / "bin" / "python"


def stamp(*parts):
    """Return a fingerprint of the files and settings an install used."""
    digest = hashlib.sha256()
    for part in parts:
        if isinstance(part, pathlib.Path):
            digest.update(part.read_bytes() if part.is_file() else b"")
        else:
            digest.update(part.encode("utf-8"))
    return digest.hexdigest()


def needs_install(stamp_path, fingerprint):
    try:
        return stamp_path.read_text(encoding="utf-8") != fingerprint
    except OSError:
        return True


def update_code():
    """Pull the branch. A failure is reported and the app starts anyway."""
    if shutil.which("git") is None:
        say("找不到 git，略過更新。")
        return
    say("從 GitHub 拉下最新版…")
    pull = subprocess.run(
        ["git", "pull", "--rebase", "--autostash", "--quiet"], cwd=ROOT,
        capture_output=True, encoding="utf-8", errors="replace",
        check=False)
    if pull.returncode != 0:
        subprocess.run(["git", "rebase", "--abort"], cwd=ROOT,
                       capture_output=True, check=False)
        detail = (pull.stderr or pull.stdout).strip().splitlines()
        say("更新失敗，先用目前的版本開啟。"
            + (f"（{detail[-1]}）" if detail else ""))


def install_backend():
    python = venv_python()
    if not python.is_file():
        say("第一次執行：建立 Python 虛擬環境 .venv…")
        subprocess.run([sys.executable, "-m", "venv", str(VENV)], check=True)
    fingerprint = stamp(BACKEND / "pyproject.toml", PYEXTRAS, sys.version)
    stamp_path = VENV / ".start-stamp"
    if not needs_install(stamp_path, fingerprint):
        return python
    say("安裝後端套件（第一次會比較久）…")
    subprocess.run(
        [str(python), "-m", "pip", "install", "--quiet", "--upgrade", "pip"],
        check=True)
    subprocess.run(
        [str(python), "-m", "pip", "install", "--quiet", "-e",
         f"{BACKEND}[{PYEXTRAS}]"], check=True)
    stamp_path.write_text(fingerprint, encoding="utf-8")
    return python


def install_frontend(npm):
    fingerprint = stamp(FRONTEND / "package-lock.json")
    stamp_path = FRONTEND / "node_modules" / ".start-stamp"
    if not needs_install(stamp_path, fingerprint):
        return
    say("安裝前端套件…")
    subprocess.run([npm, "ci", "--no-audit", "--no-fund"], cwd=FRONTEND,
                   check=True)
    stamp_path.write_text(fingerprint, encoding="utf-8")


def responds(url):
    try:
        with urllib.request.urlopen(url, timeout=2) as response:
            return response.status == 200
    except OSError:
        return False


def listening_pids(port):
    """Return the ids of the processes that listen on a local port."""
    if WINDOWS:
        output = subprocess.run(
            ["netstat", "-ano", "-p", "TCP"], capture_output=True,
            encoding="utf-8", errors="replace", check=False).stdout
        return parse_netstat(output, port)
    if shutil.which("lsof") is None:
        return set()
    output = subprocess.run(
        ["lsof", "-ti", f"tcp:{port}", "-sTCP:LISTEN"], capture_output=True,
        encoding="utf-8", check=False).stdout
    return {int(pid) for pid in output.split()}


def parse_netstat(output, port):
    """Read the listening processes of a port from ``netstat -ano``."""
    pids = set()
    for line in output.splitlines():
        fields = line.split()
        if (len(fields) == 5 and fields[3] == "LISTENING"
                and re.search(rf":{port}$", fields[1])):
            pids.add(int(fields[4]))
    return pids


def free_ports():
    """Stop what a previous start left behind on the ports of the app."""
    for port in (BACKEND_PORT, FRONTEND_PORT):
        for pid in listening_pids(port):
            say(f"關閉上次留下、占用 {port} 埠的程式（PID {pid}）…")
            if WINDOWS:
                subprocess.run(["taskkill", "/T", "/F", "/PID", str(pid)],
                               capture_output=True, check=False)
            else:
                subprocess.run(["kill", str(pid)], check=False)
    time.sleep(1)


def wait_until_ready(servers):
    deadline = time.monotonic() + READY_TIMEOUT
    while time.monotonic() < deadline:
        if any(server.poll() is not None for server in servers):
            return False
        if responds(HEALTH_URL) and responds(APP_URL):
            return True
        time.sleep(1)
    return False


def check_tools():
    if sys.version_info < (3, 12):
        fail(f"需要 Python 3.12 以上，目前是 {platform.python_version()}。")
    npm = shutil.which("npm")
    if npm is None:
        fail("找不到 npm，請先安裝 Node.js。")
    if shutil.which("claude") is None:
        say("警告：找不到 claude 指令，分析影片會失敗。請先安裝並登入 "
            "Claude Code。")
    return npm


def main():
    os.chdir(ROOT)
    npm = check_tools()
    update_code()
    python = install_backend()
    install_frontend(npm)

    if responds(HEALTH_URL) and responds(APP_URL):
        say("App 已經在執行，直接打開瀏覽器。")
        webbrowser.open(APP_URL)
        return
    free_ports()

    say("啟動中…")
    servers = run.start_servers(
        str(python), "podcast_learner.app:app", HOST, str(BACKEND_PORT),
        HOST, npm)
    try:
        if wait_until_ready(servers):
            say(f"完成！已打開 {APP_URL}")
            say("要關閉 App 時，按 Ctrl-C 或直接關掉這個視窗。")
            webbrowser.open(APP_URL)
        else:
            say("啟動失敗，請看上面的錯誤訊息。")
            return
        run.wait(servers)
    except KeyboardInterrupt:
        pass
    finally:
        for server in servers:
            run.stop(server)


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as exc:
        fail(f"執行失敗：{' '.join(map(str, exc.cmd))}")

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
