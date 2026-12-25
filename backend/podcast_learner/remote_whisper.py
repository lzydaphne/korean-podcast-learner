"""Speech-to-text on the GPU of another computer, over SSH.

Usage: python -m podcast_learner.remote_whisper HOST

This prepares the host (Linux with an NVIDIA GPU) and tries it once.
"""

import base64
import io
import json
import pathlib
import shlex
import shutil
import subprocess
import sys
import tempfile
import wave

MODEL = "large-v3-turbo"
TIMEOUT = 3600
# Everything on the host is in ~/.podcast-learner.
PYTHON = "~/.podcast-learner/venv/bin/python"
SETUP = b"""
set -e
umask 077
mkdir -p "$HOME/.podcast-learner"
cd "$HOME/.podcast-learner"
[ -x venv/bin/pip ] || python3 -m venv --clear venv
venv/bin/python -m pip install --upgrade pip
venv/bin/python -m pip install --upgrade 'faster-whisper>=1.1' 'av<19' \\
    nvidia-cublas-cu12 'nvidia-cudnn-cu12>=9,<10'
"""


class RemoteError(Exception):
    """The host could not be reached or did not transcribe the audio."""


def ssh_command(host, remote_command):
    ssh = shutil.which("ssh")
    if ssh is None:
        raise RemoteError("ssh is not installed")
    # The backend has no terminal, so a password prompt would hang it.
    return [
        ssh, "-T", "-o", "BatchMode=yes", "-o", "ConnectTimeout=10",
        "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=4",
        "--", host, remote_command]


def worker_command(model, *flags):
    """Return the shell command that runs ``whisper_worker`` on the host.

    The source travels in the command. The host then never runs an old
    version, and standard input is free for the audio.
    """
    source = pathlib.Path(__file__).with_name("whisper_worker.py")
    encoded = base64.b64encode(source.read_bytes()).decode("ascii")
    code = f"import base64; exec(base64.b64decode('{encoded}'))"
    return " ".join(
        [PYTHON, "-c", f'"{code}"', *map(shlex.quote, (model, *flags))])


def _run_worker(host, audio, model, *flags):
    command = ssh_command(host, worker_command(model, *flags))
    try:
        completed = subprocess.run(
            command, stdin=audio, capture_output=True, encoding="utf-8",
            errors="replace", timeout=TIMEOUT)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise RemoteError(str(exc)[-300:]) from exc
    if completed.returncode != 0:
        detail = completed.stderr.strip()[-300:]
        raise RemoteError(detail or f"ssh exited {completed.returncode}")
    try:
        return json.loads(completed.stdout.splitlines()[-1])
    except (IndexError, ValueError) as exc:
        raise RemoteError("the host returned no transcript") from exc


def transcribe(host, audio_path, model):
    """Return the transcript segments of an audio or video file.

    :param host: A host name or an alias of ``~/.ssh/config`` that takes a
        key without asking for anything.
    :param model: A faster-whisper model name or repository.
    :raises RemoteError: when the host did not do the work.
    """
    audio_path = pathlib.Path(audio_path)
    ffmpeg = shutil.which("ffmpeg")
    with tempfile.TemporaryFile() as sound:
        if audio_path.suffix == ".mp4" and ffmpeg:
            # A downloaded video is many times the size of its sound.
            extracted = subprocess.run(
                [ffmpeg, "-v", "error", "-i", str(audio_path), "-vn",
                 "-c:a", "copy", "-f", "matroska", "-"],
                stdin=subprocess.DEVNULL, stdout=sound,
                stderr=subprocess.DEVNULL)
            if extracted.returncode == 0:
                sound.seek(0)
                return _run_worker(host, sound, model)
        with open(audio_path, "rb") as audio:
            return _run_worker(host, audio, model)


def _silence():
    data = io.BytesIO()
    with wave.open(data, "wb") as sound:
        sound.setnchannels(1)
        sound.setsampwidth(2)
        sound.setframerate(16000)
        sound.writeframes(bytes(2 * 16000))
    return data.getvalue()


def main(argv):
    if len(argv) != 1 or not argv[0]:
        sys.exit("用法：make whisper-remote WHISPER_SSH=<SSH 主機名稱>")
    host = argv[0]
    try:
        print(f"正在 {host} 安裝語音辨識（約 3 GB，第一次要幾分鐘）…",
              flush=True)
        done = subprocess.run(ssh_command(host, "sh -s"), input=SETUP)
        if done.returncode != 0:
            raise RemoteError(f"setup exited {done.returncode}")
        print("正在下載模型並試跑…", flush=True)
        with tempfile.TemporaryFile() as audio:
            audio.write(_silence())
            audio.seek(0)
            _run_worker(host, audio, MODEL, "check")
    except RemoteError as exc:
        sys.exit(f"{host} 還不能用：{exc}")
    print(f"{host} 的 GPU 可以用了。請設定環境變數 "
          f"PODCAST_LEARNER_WHISPER_SSH={host}，再重新啟動 app。")


if __name__ == "__main__":
    # The console of a Chinese Windows may lack a character of an error.
    sys.stdout.reconfigure(errors="replace")
    sys.stderr.reconfigure(errors="replace")
    main(sys.argv[1:])

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
