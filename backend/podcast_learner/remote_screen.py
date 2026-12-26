"""Read the subtitles in the picture on the GPU of another computer.

Usage: python -m podcast_learner.remote_screen HOST

This prepares the host (Linux with an NVIDIA GPU) and tries it once.
"""

import base64
import json
import logging
import pathlib
import shutil
import subprocess
import sys
import tempfile
import threading
import zlib

_LOG = logging.getLogger(__name__)

TIMEOUT = 2 * 3600
# Everything on the host is in ~/.podcast-learner. The user may move that
# folder to ~/<any folder>/podcast-learner.
_FOLDER = (
    "$(sh -c 'for d in ~/.podcast-learner ~/*/podcast-learner; do "
    'if [ -x "$d/venv/bin/python" ]; then echo "$d"; exit; fi; done; '
    "echo ~/.podcast-learner')")
PYTHON = f'"{_FOLDER}/venv/bin/python"'
# In the order in which they import each other.
MODULES = ("errors", "screen")
# ONNX Runtime 1.27 moved to CUDA 13, which needs a driver of 2025.
SETUP = f"""
set -e
umask 077
export PIP_NO_CACHE_DIR=1
folder="{_FOLDER}"
mkdir -p "$folder"
cd "$folder"
[ -x venv/bin/pip ] || python3 -m venv --clear venv
venv/bin/python -m pip install --upgrade pip
venv/bin/python -m pip install --upgrade 'rapidocr>=3.10' \\
    'opencv-python-headless>=4.10' 'onnxruntime-gpu[cuda,cudnn]>=1.20,<1.27'
""".encode("ascii")
_BOOTSTRAP = """
import sys, types
package = sys.modules["podcast_learner"] = types.ModuleType("podcast_learner")
for name, source in modules:
    module = types.ModuleType("podcast_learner." + name)
    sys.modules[module.__name__] = module
    setattr(package, name, module)
    exec(compile(source, name + ".py", "exec"), module.__dict__)
exec(compile(worker, "screen_worker.py", "exec"))
"""


class RemoteError(Exception):
    """The host could not be reached or did not read the picture."""


def with_fallback(host, reader):
    """Return a screen reader that uses the host, and else ``reader``.

    :param reader: The reader of this computer, or None without one.
    """
    def read_picture(video_path, on_progress=None):
        try:
            return read(host, video_path, on_progress)
        except RemoteError as exc:
            if reader is None:
                raise
            _LOG.warning("reading the picture on %s failed, using this "
                         "computer: %s", host, exc)
            return reader(video_path, on_progress)

    return read_picture


def ssh_command(host, remote_command):
    ssh = shutil.which("ssh")
    if ssh is None:
        raise RemoteError("ssh is not installed")
    # The backend has no terminal, so a password prompt would hang it.
    return [
        ssh, "-T", "-o", "BatchMode=yes", "-o", "ConnectTimeout=10",
        "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=4",
        "--", host, remote_command]


def worker_command(*flags):
    """Return the shell command that runs ``screen_worker`` on the host.

    The sources travel in the command. The host then never runs an old
    version, and standard input is free for the video.
    """
    folder = pathlib.Path(__file__).parent
    modules = [(name, (folder / f"{name}.py").read_text(encoding="utf-8"))
               for name in MODULES]
    worker = (folder / "screen_worker.py").read_text(encoding="utf-8")
    program = f"modules = {modules!r}\nworker = {worker!r}\n{_BOOTSTRAP}"
    packed = base64.b64encode(zlib.compress(program.encode("utf-8"), 9))
    code = ("import base64, zlib; exec(zlib.decompress(base64.b64decode("
            f"'{packed.decode('ascii')}')))")
    return " ".join([PYTHON, "-c", f'"{code}"', *flags])


def read(host, video_path, on_progress=None):
    """Return the subtitles in the picture as segments.

    :param host: A host name or an alias of ``~/.ssh/config`` that takes a
        key without asking for anything.
    :param on_progress: Called with a fraction between 0 and 1. The work on
        the host ends when it raises.
    :raises RemoteError: when the host did not do the work.
    """
    with open(video_path, "rb") as video:
        return _run_worker(host, video, on_progress)


def _run_worker(host, video, on_progress=None, *flags):
    command = ssh_command(host, worker_command(*flags))
    segments = None
    with tempfile.TemporaryFile() as log:
        try:
            process = subprocess.Popen(
                command, stdin=video, stdout=subprocess.PIPE, stderr=log,
                encoding="utf-8", errors="replace")
        except OSError as exc:
            raise RemoteError(str(exc)) from exc
        timer = threading.Timer(TIMEOUT, process.kill)
        timer.start()
        try:
            for line in process.stdout:
                message = _parse(line)
                if on_progress is not None and "progress" in message:
                    on_progress(message["progress"])
                segments = message.get("segments", segments)
            process.wait()
        finally:
            timer.cancel()
            process.kill()
            process.stdout.close()
            process.wait()
        log.seek(0)
        detail = log.read().decode("utf-8", "replace").strip()[-300:]
    if process.returncode != 0 or segments is None:
        raise RemoteError(detail or f"ssh exited {process.returncode}")
    return segments


def _parse(line):
    """Return the message in a line, empty for the greeting of a login."""
    try:
        message = json.loads(line)
    except ValueError:
        return {}
    return message if isinstance(message, dict) else {}


def main(argv):
    if len(argv) != 1 or not argv[0]:
        sys.exit("用法：make screen-remote SCREEN_SSH=<SSH 主機名稱>")
    host = argv[0]
    try:
        print(f"正在 {host} 安裝字幕辨識（約 3 GB，第一次要幾分鐘）…",
              flush=True)
        done = subprocess.run(ssh_command(host, "sh -s"), input=SETUP)
        if done.returncode != 0:
            raise RemoteError(f"setup exited {done.returncode}")
        print("正在試跑 GPU…", flush=True)
        _run_worker(host, subprocess.DEVNULL, None, "check")
    except RemoteError as exc:
        sys.exit(f"{host} 還不能用：{exc}")
    print(f"{host} 的 GPU 可以用了。請設定環境變數 "
          f"PODCAST_LEARNER_SCREEN_SSH={host}，再重新啟動 app。")


if __name__ == "__main__":
    # The console of a Chinese Windows may lack a character of an error.
    sys.stdout.reconfigure(errors="replace")
    sys.stderr.reconfigure(errors="replace")
    main(sys.argv[1:])

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
