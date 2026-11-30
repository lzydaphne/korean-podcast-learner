"""Start the backend and the frontend together.

``make run`` uses this on Windows, where make runs recipes with cmd.exe and
the shell version of the target does not work. Ctrl-C stops both servers,
and so does either one exiting.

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


def start_servers(python, app, backend_host, backend_port, host, npm):
    """Start the backend and the frontend dev servers."""
    backend = ROOT / "backend"
    env = {**os.environ, "PYTHONPATH": str(backend)}
    return [
        start([python, "-m", "uvicorn", app, "--reload",
               "--host", backend_host, "--port", backend_port],
              cwd=backend, env=env),
        start([npm, "run", "dev", "--", "--host", host,
               "--strictPort"],
              cwd=ROOT / "frontend"),
    ]


def wait(servers):
    """Return when one of the servers exits."""
    while all(server.poll() is None for server in servers):
        time.sleep(1)


def main(argv):
    python, app, backend_host, backend_port, host = argv
    # npm is npm.cmd on Windows, which only a full path starts.
    npm = shutil.which("npm")
    if npm is None:
        sys.exit("Error: npm not found. Install Node.js first.")
    servers = start_servers(
        python, app, backend_host, backend_port, host, npm)
    try:
        wait(servers)
    except KeyboardInterrupt:
        pass
    finally:
        for server in servers:
            stop(server)


if __name__ == "__main__":
    main(sys.argv[1:])

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
