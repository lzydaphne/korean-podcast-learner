"""Start the backend and the frontend together.

``make run`` uses this on Windows, where make runs recipes with cmd.exe and
the shell version of the target does not work. Ctrl-C stops both servers,
and so does either one exiting. New code restarts the backend. The reloader
of uvicorn is not used for that: on Windows it sends a Ctrl-C, which reaches
this script and the frontend too.

Usage: run.py PYTHON APP BACKEND_HOST BACKEND_PORT HOST
"""

import os
import pathlib
import shutil
import signal
import subprocess
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parents[1]
WINDOWS = os.name == "nt"


def start(command, cwd, env=None):
    options = {}
    if not WINDOWS:
        # A group of its own, so that the reloader's child stops too.
        options["start_new_session"] = True
    return subprocess.Popen(command, cwd=cwd, env=env, **options)


def stop(process):
    """Stop a server with the processes that it started."""
    if process.poll() is not None:
        return
    if WINDOWS:
        subprocess.run(
            ["taskkill", "/T", "/F", "/PID", str(process.pid)],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            check=False)
    else:
        try:
            os.killpg(process.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
    try:
        process.wait(timeout=10)
    except subprocess.TimeoutExpired:
        process.kill()


def code_state():
    """Return a value that changes with the code of the backend."""
    return {path: path.stat().st_mtime_ns
            for path in (ROOT / "backend" / "podcast_learner").glob("*.py")}


class Watcher:
    """Tell when the code has changed and git is done with it."""

    def __init__(self, state=code_state):
        self._state = state
        self._running = self._last = state()

    def changed(self):
        try:
            state = self._state()
        except FileNotFoundError:
            # git replaces a file by removing it first.
            return False
        settled = state == self._last
        self._last = state
        if (not settled or state == self._running
                or (ROOT / ".git" / "index.lock").exists()):
            return False
        self._running = state
        return True


def main(argv):
    python, app, backend_host, backend_port, host = argv
    # npm is npm.cmd on Windows, which only a full path starts.
    npm = shutil.which("npm")
    if npm is None:
        sys.exit("Error: npm not found. Install Node.js first.")
    backend = ROOT / "backend"
    env = {**os.environ, "PYTHONPATH": str(backend)}

    def start_backend():
        return start([python, "-m", "uvicorn", app,
                      "--host", backend_host, "--port", backend_port],
                     cwd=backend, env=env)

    watcher = Watcher()
    servers = [
        start_backend(),
        start([npm, "run", "dev", "--", "--host", host],
              cwd=ROOT / "frontend"),
    ]
    # Without this, a SIGTERM from launchd would leave the servers running.
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    try:
        while all(server.poll() is None for server in servers):
            time.sleep(1)
            if watcher.changed():
                stop(servers[0])
                servers[0] = start_backend()
    except KeyboardInterrupt:
        pass
    finally:
        for server in servers:
            stop(server)


if __name__ == "__main__":
    main(sys.argv[1:])

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
