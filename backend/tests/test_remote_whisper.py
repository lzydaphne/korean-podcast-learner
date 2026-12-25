import json
import logging
import os
import subprocess
import sys
import types

import pytest

from podcast_learner import config
from podcast_learner import errors
from podcast_learner import remote_whisper
from podcast_learner import transcribe
from podcast_learner import whisper_worker

SEGMENTS = [{"start": 0.0, "end": 1.5, "text": " 안녕"}]


@pytest.fixture
def ssh(monkeypatch):
    """Record the ssh call and answer it with ``ssh.reply``."""
    calls = types.SimpleNamespace(
        command=None, sent=None,
        reply=(0, "Welcome!\n" + json.dumps(SEGMENTS) + "\n", ""))

    def run(command, stdin, **options):
        calls.command, calls.sent = command, stdin.read()
        return subprocess.CompletedProcess(command, *calls.reply)

    monkeypatch.setattr(remote_whisper.shutil, "which",
                        lambda name: name if name == "ssh" else None)
    monkeypatch.setattr(remote_whisper.subprocess, "run", run)
    return calls


@pytest.fixture
def audio(tmp_path):
    path = tmp_path / "audio.webm"
    path.write_bytes(b"sound")
    return path


def test_host_gets_the_audio_and_returns_segments(ssh, audio):
    # The greeting of a login script comes before the answer.
    assert transcribe.transcribe(audio, "m", ssh_host="gpu") == SEGMENTS

    assert ssh.sent == b"sound"
    assert ssh.command[-2] == "gpu"
    # A prompt would hang the backend, which has no terminal.
    assert "BatchMode=yes" in ssh.command
    # Windows allows no longer command line.
    assert len(subprocess.list2cmdline(ssh.command)) < 32000


def test_mac_does_not_send_an_mlx_model(ssh, audio, monkeypatch):
    monkeypatch.setattr(transcribe, "uses_mlx", lambda: True)

    transcribe.transcribe(audio, transcribe.MLX_MODEL, ssh_host="gpu")

    assert ssh.command[-1].endswith(f" {transcribe.FASTER_MODEL}")


@pytest.mark.parametrize("reply", [
    (255, "", "Connection timed out"),
    (0, "", ""),
    (0, "Welcome!\n", ""),
])
def test_failed_host_falls_back_to_this_computer(
        ssh, audio, reply, monkeypatch, caplog):
    ssh.reply = reply
    monkeypatch.setattr(
        transcribe, "_transcribe_here", lambda path, model: SEGMENTS)

    with caplog.at_level(logging.WARNING):
        assert transcribe.transcribe(audio, "m", ssh_host="gpu") == SEGMENTS

    assert "gpu failed" in caplog.text


def test_error_names_the_host_when_nothing_works(ssh, audio, monkeypatch):
    ssh.reply = (255, "", "Connection timed out")
    monkeypatch.setattr(transcribe, "uses_mlx", lambda: False)
    monkeypatch.setitem(sys.modules, "faster_whisper", None)

    with pytest.raises(errors.PipelineError, match="gpu.*Connection timed"):
        transcribe.transcribe(audio, "m", ssh_host="gpu")


def test_host_comes_from_the_environment(monkeypatch):
    monkeypatch.setenv("PODCAST_LEARNER_WHISPER_SSH", "gpu")
    assert config.load().whisper_ssh == "gpu"


@pytest.mark.skipif(os.name == "nt", reason="the host runs a POSIX shell")
def test_worker_source_survives_the_shell_of_the_host(tmp_path):
    command = remote_whisper.worker_command("m").replace(
        remote_whisper.PYTHON, sys.executable)

    # With no nvidia-smi on the PATH, it stops at the first real step.
    done = subprocess.run(
        ["/bin/sh", "-c", command], input=b"", capture_output=True,
        env={"PATH": str(tmp_path), "HOME": str(tmp_path)})

    assert b"nvidia-smi" in done.stderr
    assert b"SyntaxError" not in done.stderr


def _gpus(monkeypatch, listing):
    monkeypatch.setattr(
        whisper_worker.subprocess, "run",
        lambda command, **options: types.SimpleNamespace(stdout=listing))


def test_worker_takes_the_emptiest_gpu(monkeypatch):
    _gpus(monkeypatch, "0, 4000\n1, 24000\n2, 900\n")
    assert whisper_worker.pick_gpu() == "1"


def test_worker_leaves_full_gpus_alone(monkeypatch):
    _gpus(monkeypatch, "0, 900\n1, 1200\n")
    with pytest.raises(SystemExit, match="1200"):
        whisper_worker.pick_gpu()

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
