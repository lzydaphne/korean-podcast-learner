import json
import logging
import os
import subprocess
import sys
import types

import pytest

from podcast_learner import config
from podcast_learner import pipeline
from podcast_learner import remote_screen
from podcast_learner import screen_worker
from podcast_learner import store

SEGMENTS = [{"start": 0.0, "end": 1.5, "text": "안녕"}]
# It answers like the host, after the greeting of a login script.
HOST = f"""
import json, sys
print("Welcome!")
assert sys.stdin.buffer.read() == b"video"
print(json.dumps({{"progress": 0.5}}), flush=True)
print(json.dumps({{"segments": {SEGMENTS!r}}}))
"""


@pytest.fixture
def host(monkeypatch):
    """Run ``host.program`` in the place of ssh."""
    host = types.SimpleNamespace(program=HOST)
    monkeypatch.setattr(
        remote_screen, "ssh_command",
        lambda name, command: [sys.executable, "-c", host.program])
    return host


@pytest.fixture
def video(tmp_path):
    path = tmp_path / "picture.mp4"
    path.write_bytes(b"video")
    return path


def test_host_gets_the_video_and_returns_segments(host, video):
    fractions = []

    assert remote_screen.read("gpu", video, fractions.append) == SEGMENTS

    assert fractions == [0.5]


def test_cancel_ends_the_work_on_the_host(host, video):
    host.program += "import time; time.sleep(60)"

    def cancel(fraction):
        raise KeyError("cancelled")

    # It would wait for the sleep if the process went on.
    with pytest.raises(KeyError):
        remote_screen.read("gpu", video, cancel)


@pytest.mark.parametrize("program", [
    "import sys; sys.exit('Connection timed out')",
    "print('Welcome!')",
    # It lost the connection after the answer began.
    "print('{\"progress\": 0.5}')",
])
def test_failed_host_falls_back_to_this_computer(
        host, video, program, caplog):
    host.program = program
    read = remote_screen.with_fallback(
        "gpu", lambda path, on_progress: SEGMENTS)

    with caplog.at_level(logging.WARNING):
        assert read(video) == SEGMENTS

    assert "on gpu failed" in caplog.text


def test_failed_host_is_an_error_without_a_reader_here(host, video):
    host.program = "import sys; sys.exit('Connection timed out')"

    with pytest.raises(remote_screen.RemoteError, match="timed out"):
        remote_screen.with_fallback("gpu", None)(video)


def test_host_does_not_need_the_screen_extra_here(
        host, video, tmp_path, monkeypatch):
    monkeypatch.setenv("PODCAST_LEARNER_SCREEN_SSH", "gpu")
    monkeypatch.setattr(pipeline.screen_module, "is_available", lambda: False)

    app = pipeline.Pipeline(store.Store(tmp_path), config.load())

    assert app._screen_reader(video) == SEGMENTS


def test_ssh_never_asks_and_fits_a_windows_command_line(monkeypatch):
    monkeypatch.setattr(remote_screen.shutil, "which", lambda name: name)

    command = remote_screen.ssh_command(
        "gpu", remote_screen.worker_command())

    # The backend has no terminal, so a prompt would hang it.
    assert "BatchMode=yes" in command
    assert len(subprocess.list2cmdline(command)) < 32000


@pytest.mark.skipif(os.name == "nt", reason="the host runs a POSIX shell")
def test_sources_survive_the_shell_of_the_host(tmp_path):
    (tmp_path / "cv2.py").write_text("")
    (tmp_path / "numpy.py").write_text("")
    (tmp_path / "onnxruntime.py").write_text("")
    smi = tmp_path / "nvidia-smi"
    smi.write_text("#!/bin/sh\necho 0, 900\n")
    smi.chmod(0o755)
    command = remote_screen.worker_command("check").replace(
        remote_screen.PYTHON, sys.executable)

    done = subprocess.run(
        ["/bin/sh", "-c", command], capture_output=True, text=True,
        env={"PATH": str(tmp_path), "PYTHONPATH": str(tmp_path)})

    # It got past the imports, up to the GPU that others have filled.
    assert "the best has 900" in done.stderr


@pytest.mark.skipif(os.name == "nt", reason="the host runs a POSIX shell")
@pytest.mark.parametrize("folder", [
    ".podcast-learner", "work/podcast-learner", "my work/podcast-learner"])
def test_folder_on_the_host_may_be_moved(tmp_path, folder):
    python = tmp_path / folder / "venv" / "bin" / "python"
    python.parent.mkdir(parents=True)
    python.write_text('#!/bin/sh\necho "$0"\n')
    python.chmod(0o755)

    done = subprocess.run(
        ["/bin/sh", "-c", remote_screen.PYTHON], capture_output=True,
        text=True, env={"PATH": os.environ["PATH"], "HOME": str(tmp_path)})

    assert done.stdout.strip() == str(python)


def _gpus(monkeypatch, listing):
    monkeypatch.setattr(
        screen_worker.subprocess, "run",
        lambda command, **options: types.SimpleNamespace(stdout=listing))


def test_worker_takes_the_emptiest_gpu(monkeypatch):
    _gpus(monkeypatch, "0, 4000\n1, 24000\n2, 900\n")
    assert screen_worker.pick_gpu() == "1"


def test_worker_leaves_full_gpus_alone(monkeypatch):
    _gpus(monkeypatch, "0, 900\n1, 1200\n")
    with pytest.raises(SystemExit, match="1200"):
        screen_worker.pick_gpu()


def test_worker_message_is_a_line_of_its_own(capsys):
    print("Welcome!", end="")
    screen_worker.send(segments=SEGMENTS)
    assert json.loads(capsys.readouterr().out.splitlines()[-1]) == {
        "segments": SEGMENTS}

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
