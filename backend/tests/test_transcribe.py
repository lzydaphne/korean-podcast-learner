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

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
