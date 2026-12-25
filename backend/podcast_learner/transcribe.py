"""Korean speech-to-text with Whisper.

A Mac with Apple Silicon runs MLX Whisper. Windows, Linux, and Intel Macs
run faster-whisper, on an NVIDIA GPU when CUDA works and on the CPU
otherwise. With an SSH host, its GPU does the work, and this computer only
when that fails.
"""

import importlib.util
import logging
import os
import pathlib
import platform
import sys

from podcast_learner import errors
from podcast_learner import remote_whisper

_LOG = logging.getLogger(__name__)

MLX_MODEL = "mlx-community/whisper-large-v3-turbo"
FASTER_MODEL = "large-v3-turbo"


def uses_mlx():
    return sys.platform == "darwin" and platform.machine() == "arm64"


def default_model():
    return MLX_MODEL if uses_mlx() else FASTER_MODEL


def transcribe(audio_path, model, ssh_host=""):
    """Return the transcript segments of an audio file.

    :param audio_path: Any file that ffmpeg can decode.
    :param model: An MLX Whisper repository on Apple Silicon, else a
        faster-whisper model name or repository.
    :param ssh_host: The computer whose GPU to use, see ``remote_whisper``.
    """
    if not ssh_host:
        return _transcribe_here(audio_path, model)
    try:
        # The host runs faster-whisper, which cannot load an MLX model.
        return remote_whisper.transcribe(
            ssh_host, audio_path, FASTER_MODEL if uses_mlx() else model)
    except remote_whisper.RemoteError as exc:
        _LOG.warning("Whisper on %s failed, using this computer: %s",
                     ssh_host, exc)
        try:
            return _transcribe_here(audio_path, model)
        except errors.PipelineError as local:
            raise errors.PipelineError(
                f"遠端主機 {ssh_host} 的語音辨識失敗（{exc}），"
                f"改用本機也不行：{local}") from exc


def _transcribe_here(audio_path, model):
    if uses_mlx():
        return _transcribe_mlx(audio_path, model)
    return _transcribe_faster(audio_path, model)


def _missing_runner(exc):
    return errors.PipelineError(
        "這部影片沒有韓文字幕，而且尚未安裝本機語音辨識模型。"
        "請執行 make pyinstall PYEXTRAS=dev,whisper 後再試一次。")


def _transcribe_mlx(audio_path, model):
    try:
        import mlx_whisper
    except ImportError as exc:
        raise _missing_runner(exc) from exc

    result = mlx_whisper.transcribe(
        str(audio_path),
        path_or_hf_repo=model,
        language="ko",
        verbose=None,
        # Feeding earlier output back in can lock Whisper into repeating one
        # line for the rest of a long recording.
        condition_on_previous_text=False,
        # Without them a line after a pause can start ten seconds early.
        word_timestamps=True,
    )
    return [
        {"start": seg["start"], "end": seg["end"], "text": seg["text"]}
        for seg in result["segments"]
    ]


def add_cuda_libraries():
    """Let CTranslate2 find the CUDA DLLs of the nvidia-* pip packages.

    ``make pyinstall PYEXTRAS=dev,whisper,cuda`` installs cuBLAS and cuDNN
    into ``site-packages/nvidia/<name>/bin``. Windows does not look there
    for a DLL that is loaded by name, so the folders go on the DLL search
    path and on PATH before CTranslate2 loads.

    :returns: The folders that were added.
    """
    if sys.platform != "win32":
        return []
    spec = importlib.util.find_spec("nvidia")
    if spec is None or not spec.submodule_search_locations:
        return []
    folders = sorted(
        str(folder)
        for root in spec.submodule_search_locations
        for folder in pathlib.Path(root).glob("*/bin")
        if folder.is_dir())
    for folder in folders:
        os.add_dll_directory(folder)
    path = os.environ.get("PATH", "").split(os.pathsep)
    os.environ["PATH"] = os.pathsep.join(
        [folder for folder in folders if folder not in path] + path)
    return folders


def _transcribe_faster(audio_path, model):
    add_cuda_libraries()
    try:
        import faster_whisper
    except ImportError as exc:
        raise _missing_runner(exc) from exc

    try:
        return _run_faster(faster_whisper, audio_path, model, "auto")
    except (RuntimeError, OSError) as exc:
        # "auto" picks CUDA when a GPU is present, but the CUDA libraries
        # may be missing. That shows only once the model runs.
        _LOG.warning("Whisper on the GPU failed, using the CPU: %s", exc)
        return _run_faster(faster_whisper, audio_path, model, "cpu")


def _run_faster(faster_whisper, audio_path, model, device):
    whisper = faster_whisper.WhisperModel(
        model, device=device,
        compute_type="int8" if device == "cpu" else "default")
    segments, _ = whisper.transcribe(
        str(audio_path), language="ko", vad_filter=True,
        condition_on_previous_text=False, word_timestamps=True)
    return [
        {"start": seg.start, "end": seg.end, "text": seg.text}
        for seg in segments
    ]

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
