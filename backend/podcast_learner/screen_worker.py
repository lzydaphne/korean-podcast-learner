"""Read the subtitles in a picture on the GPU of this computer.

``remote_screen`` sends this file over SSH, together with the modules that
it imports. The other computer needs only the virtual environment that
``make screen-remote`` creates there. The video comes on standard input.
Standard output gets one JSON object per line: ``progress`` any number of
times, then ``segments``.
"""

import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile

from podcast_learner import screen

MIN_FREE_MIB = 3000
_CUDA = "EngineConfig.onnxruntime.cuda_ep_cfg."
GPU_PARAMS = {
    "EngineConfig.onnxruntime.use_cuda": True,
    # The default tries every algorithm again for each new width of a line.
    _CUDA + "cudnn_conv_algo_search": "HEURISTIC",
    # The default doubles its memory, which others may need.
    _CUDA + "arena_extend_strategy": "kSameAsRequested",
}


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


def gpu_engine():
    """Return a text reader that is known to run on the GPU.

    ONNX Runtime falls back to the CPU without an error. That would be no
    faster than the user's own computer and would load a shared one.
    """
    import cv2
    import numpy
    import onnxruntime

    os.environ["CUDA_DEVICE_ORDER"] = "PCI_BUS_ID"
    os.environ["CUDA_VISIBLE_DEVICES"] = pick_gpu()
    # All that stays on the host is in the folder of the environment.
    os.environ["CUDA_CACHE_PATH"] = str(
        pathlib.Path(sys.prefix).parent / "cuda-cache")
    onnxruntime.preload_dlls()
    engine = screen.create_engine(GPU_PARAMS)

    # The models load with the first text.
    picture = numpy.zeros((288, 960, 3), numpy.uint8)
    cv2.putText(picture, "HELLO", (300, 160), cv2.FONT_HERSHEY_SIMPLEX, 2,
                (255, 255, 255), 4)
    engine(picture)
    for part in (engine.text_det, engine.text_rec):
        used = part.session.session.get_providers() if part else ["nothing"]
        if used[0] != "CUDAExecutionProvider":
            sys.exit(f"The GPU does not work, only {used[0]}.")
    return engine


def send(**message):
    # The leading line end closes what a login script may have printed.
    print("\n" + json.dumps(message), flush=True)


def main(argv):
    engine = gpu_engine()
    if "check" in argv:
        send(segments=[])
        return
    # An unnamed file, so nothing stays behind even if this gets killed.
    with tempfile.TemporaryFile() as video:
        shutil.copyfileobj(sys.stdin.buffer, video)
        video.flush()
        segments = screen.read(
            f"/proc/self/fd/{video.fileno()}",
            lambda fraction: send(progress=fraction), engine=engine)
    send(segments=segments)


if __name__ == "__main__":
    main(sys.argv[1:])

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
