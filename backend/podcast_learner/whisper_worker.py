"""Transcribe the audio on standard input with faster-whisper on a GPU.

``remote_whisper`` sends the source of this file over SSH, so it must not
import the rest of the package. The other computer needs only the virtual
environment that ``make whisper-remote`` creates there.

Usage: python whisper_worker.py MODEL [check]
"""

import ctypes
import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile

# large-v3-turbo with word timestamps stays below this.
MIN_FREE_MIB = 3000
# In the order of their dependencies.
CUDA_LIBRARIES = (
    "cublas/lib/libcublasLt.so.12",
    "cublas/lib/libcublas.so.12",
    "cudnn/lib/libcudnn.so.9",
)


def pick_gpu():
    """Return the index of the GPU with the most free memory.

    The computer may be shared, so a GPU that others have filled is left
    alone.
    """
    listing = subprocess.run(
        ["nvidia-smi", "--query-gpu=index,memory.free",
         "--format=csv,noheader,nounits"],
        capture_output=True, text=True, check=True).stdout
    gpus = [line.split(",") for line in listing.splitlines() if line.strip()]
    free, index = max((int(free), index.strip()) for index, free in gpus)
    if free < MIN_FREE_MIB:
        sys.exit(f"No GPU has {MIN_FREE_MIB} MiB free (the best has {free}).")
    return index


def load_cuda_libraries():
    """Load the pip-installed CUDA libraries, which are on no search path."""
    import nvidia

    for root in nvidia.__path__:
        for name in CUDA_LIBRARIES:
            path = pathlib.Path(root) / name
            if path.is_file():
                ctypes.CDLL(str(path), mode=ctypes.RTLD_GLOBAL)


def main(argv):
    # Before the import, which reads it. One folder is easy to remove again.
    os.environ["HF_HOME"] = str(
        pathlib.Path.home() / ".podcast-learner" / "models")
    os.environ["CUDA_DEVICE_ORDER"] = "PCI_BUS_ID"
    os.environ["CUDA_VISIBLE_DEVICES"] = pick_gpu()
    load_cuda_libraries()
    import faster_whisper

    # An unnamed file, so nothing stays behind even if this gets killed.
    with tempfile.TemporaryFile() as audio:
        shutil.copyfileobj(sys.stdin.buffer, audio)
        audio.seek(0)
        whisper = faster_whisper.WhisperModel(argv[0], device="cuda")
        segments, _ = whisper.transcribe(
            audio, language="ko",
            # The check has no speech, and would never reach the GPU.
            vad_filter="check" not in argv[1:],
            condition_on_previous_text=False, word_timestamps=True)
        result = [
            {"start": seg.start, "end": seg.end, "text": seg.text}
            for seg in segments
        ]
    # A login script may have printed something without a line end.
    print("\n" + json.dumps(result))


if __name__ == "__main__":
    main(sys.argv[1:])

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
