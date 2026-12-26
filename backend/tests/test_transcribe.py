import os
import sys
import types

import pytest

from podcast_learner import errors
from podcast_learner import transcribe


class FakeWhisperModel:
    """faster_whisper.WhisperModel that fails on the devices it is told."""

    failing = ()
    loads = []

    def __init__(self, model, device, compute_type):
        self.device = device
        FakeWhisperModel.loads.append((model, device, compute_type))

    def transcribe(self, audio, **options):
        assert options["language"] == "ko"
        assert options["vad_filter"] is False

        def segments():
            if self.device in self.failing:
                raise RuntimeError("Library cublas64_12.dll is not found")
            yield types.SimpleNamespace(start=0.0, end=1.5, text=" 안녕")

        return segments(), None


@pytest.fixture
def faster(monkeypatch):
    monkeypatch.setattr(transcribe, "uses_mlx", lambda: False)
    module = types.ModuleType("faster_whisper")
    module.WhisperModel = FakeWhisperModel
    monkeypatch.setitem(sys.modules, "faster_whisper", module)
    FakeWhisperModel.loads = []
    FakeWhisperModel.failing = ()
    return FakeWhisperModel


@pytest.mark.parametrize("system, machine, model", [
    ("darwin", "arm64", transcribe.MLX_MODEL),
    ("darwin", "x86_64", transcribe.FASTER_MODEL),
    ("win32", "AMD64", transcribe.FASTER_MODEL),
])
def test_default_model_depends_on_the_computer(
        monkeypatch, system, machine, model):
    monkeypatch.setattr(sys, "platform", system)
    monkeypatch.setattr(transcribe.platform, "machine", lambda: machine)

    assert transcribe.default_model() == model


def test_faster_whisper_transcribes_in_korean(faster):
    segments = transcribe.transcribe("audio.webm", "large-v3-turbo")

    assert segments == [{"start": 0.0, "end": 1.5, "text": " 안녕"}]
    assert faster.loads == [("large-v3-turbo", "auto", "default")]


def test_faster_whisper_falls_back_to_the_cpu(faster):
    faster.failing = ("auto",)

    segments = transcribe.transcribe("audio.webm", "large-v3-turbo")

    assert segments[0]["text"] == " 안녕"
    assert [device for _, device, _ in faster.loads] == ["auto", "cpu"]
    assert faster.loads[-1][2] == "int8"


def test_missing_runner_says_how_to_install_it(monkeypatch):
    monkeypatch.setattr(transcribe, "uses_mlx", lambda: False)
    monkeypatch.setitem(sys.modules, "faster_whisper", None)

    with pytest.raises(errors.PipelineError, match="PYEXTRAS=dev,whisper"):
        transcribe.transcribe("audio.webm", "large-v3-turbo")


@pytest.fixture
def windows(tmp_path, monkeypatch):
    """Pretend to be Windows with the nvidia-* packages installed."""
    site = tmp_path / "site-packages"
    for name in ("cublas", "cudnn"):
        (site / "nvidia" / name / "bin").mkdir(parents=True)
    (site / "nvidia" / "cudnn" / "include").mkdir()
    monkeypatch.syspath_prepend(str(site))
    monkeypatch.delitem(sys.modules, "nvidia", raising=False)
    monkeypatch.setattr(sys, "platform", "win32")
    added = []
    monkeypatch.setattr(os, "add_dll_directory", added.append, raising=False)
    monkeypatch.setenv("PATH", "/system")
    return site, added


def test_cuda_libraries_go_on_the_dll_search_path(windows):
    site, added = windows
    folders = [
        str(site / "nvidia" / "cublas" / "bin"),
        str(site / "nvidia" / "cudnn" / "bin")]

    assert transcribe.add_cuda_libraries() == folders

    assert added == folders
    assert os.environ["PATH"].split(os.pathsep) == [*folders, "/system"]
    # Every transcription calls it; PATH must not grow each time.
    transcribe.add_cuda_libraries()
    assert os.environ["PATH"].split(os.pathsep) == [*folders, "/system"]


def test_cuda_libraries_are_optional(windows, monkeypatch):
    site, added = windows
    monkeypatch.setattr(transcribe.importlib.util, "find_spec",
                        lambda name: None)

    assert transcribe.add_cuda_libraries() == []
    assert added == []


def test_cuda_libraries_are_left_alone_off_windows(monkeypatch):
    monkeypatch.setattr(sys, "platform", "darwin")

    assert transcribe.add_cuda_libraries() == []

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
