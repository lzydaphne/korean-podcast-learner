"""Read the Korean subtitles that are drawn into the picture of a video.

Many Korean channels have no subtitle track but show every line on the
screen. People typed those lines, so they are often better than speech
recognition. The picture also holds effect captions, chat, and signs.
"""

import collections
import difflib
import importlib.util
import re

from podcast_learner import errors

SAMPLES_PER_SECOND = 2
# Subtitles are centered in the lower part of the picture. A chat or a logo
# is at the side.
_TOP = 0.6
_SIDE = 0.12
_OFF_CENTER = 0.05
_MIN_SCORE = 0.6
_SAME_CUE = 0.65
# Four videos that show every line scored at least 0.8 both ways, and a
# variety show full of effect captions about 0.5.
_MIN_DIALOGUE = 0.7
_MARGIN = 2
_NOT_LETTER_RE = re.compile(r"[\W_]+")
_HANGUL_RE = re.compile(r"[가-힣]")


def is_available():
    """Tell whether the ``screen`` extra is installed."""
    return all(importlib.util.find_spec(name) for name in ("cv2", "rapidocr"))


def read(video_path, on_progress=None, engine=None):
    """Return the subtitles in the picture as segments.

    :param on_progress: Called with a fraction between 0 and 1.
    :param engine: From ``create_engine``. The default uses the CPU.
    """
    import cv2

    capture = cv2.VideoCapture(str(video_path))
    try:
        rate = capture.get(cv2.CAP_PROP_FPS)
        total = capture.get(cv2.CAP_PROP_FRAME_COUNT)
        if not capture.isOpened() or not rate:
            raise errors.PipelineError("無法讀取影片畫面。")
        engine = engine or create_engine()
        samples = []
        index = 0
        while capture.grab():
            if index >= len(samples) * rate / SAMPLES_PER_SECOND:
                _, frame = capture.retrieve()
                samples.append((index / rate, _read_frame(engine, frame)))
                if on_progress is not None and total:
                    on_progress(min(index / total, 1))
            index += 1
    finally:
        capture.release()
    return merge_samples(samples)


def create_engine(params=None):
    """Return the text reader.

    :param params: More RapidOCR parameters.
    """
    import rapidocr

    return rapidocr.RapidOCR(params={
        "Global.log_level": "error",
        "Global.use_cls": False,
        # The default enlarges the strip, which takes ten times as long.
        "Det.limit_type": "max",
        "Det.limit_side_len": 960,
        "Rec.lang_type": rapidocr.LangRec.KOREAN,
        "Rec.ocr_version": rapidocr.OCRVersion.PPOCRV5,
        "Rec.model_type": rapidocr.ModelType.MOBILE,
        **(params or {}),
    })


def _read_frame(engine, frame):
    height, width = frame.shape[:2]
    left = int(width * _SIDE)
    strip = frame[int(height * _TOP):, left:width - left]
    result = engine(strip)
    if result.boxes is None:
        return ""
    boxes = [
        (box[:, 0].min(), box[:, 0].max(), box[:, 1].min(), box[:, 1].max(),
         text)
        for box, text, score in zip(result.boxes, result.txts, result.scores)
        if score >= _MIN_SCORE]
    return subtitle_text(boxes, strip.shape[1])


def subtitle_text(boxes, width):
    """Return the centered Korean lines among the text of one picture.

    :param boxes: ``(left, right, top, bottom, text)`` of every text.
    :param width: Width of the picture.
    """
    rows = []
    for box in sorted(boxes, key=lambda item: item[2] + item[3]):
        row = next((row for row in rows if _same_row(row, box)), None)
        if row is None:
            rows.append([box])
        else:
            row.append(box)

    lines = []
    for row in rows:
        center = (min(b[0] for b in row) + max(b[1] for b in row)) / 2
        text = " ".join(b[4] for b in sorted(row))
        if (_HANGUL_RE.search(text)
                and abs(center / width - 0.5) < _OFF_CENTER):
            lines.append(text)
    return " ".join(lines)


def _same_row(row, box):
    """Tell whether a box continues a row, in the same letter size."""
    left, right, top, bottom, _ = box
    height = bottom - top
    for other in row:
        other_height = other[3] - other[2]
        taller = max(height, other_height)
        if (min(height, other_height) > 0.7 * taller
                and abs((top + bottom) - (other[2] + other[3])) < taller
                and max(left - other[1], other[0] - right) < 1.5 * taller):
            return True
    return False


def merge_samples(samples):
    """Join the pictures that show the same subtitle into segments.

    :param samples: ``(seconds, text)`` of every picture, in order.
    """
    gap = 1 / SAMPLES_PER_SECOND
    runs = []
    for time, text in samples:
        if not text:
            continue
        run = runs[-1] if runs else None
        if (run is not None and time - run["end"] < 1.5 * gap
                and _similar(run["texts"][-1], text)):
            run["end"] = time
            run["texts"].append(text)
        else:
            runs.append({"start": time, "end": time, "texts": [text]})
    # A subtitle appears between two samples, half a gap early on average.
    return [
        {"start": max(run["start"] - gap / 2, 0.0),
         "end": run["end"] + gap / 2,
         "text": collections.Counter(run["texts"]).most_common(1)[0][0]}
        for run in runs]


def _similar(one, other):
    return difflib.SequenceMatcher(
        None, one, other, autojunk=False).ratio() >= _SAME_CUE


def is_dialogue(screen, heard):
    """Tell whether the picture shows what people say, line for line.

    :param screen: Segments read from the picture.
    :param heard: Segments of the speech recognition.
    """
    return min(agreement(screen, heard)) >= _MIN_DIALOGUE


def agreement(screen, heard):
    """Return the share of the speech that is on the screen, and the
    share of the text on the screen that is spoken."""
    return _share(heard, screen), _share(screen, heard)


def _share(segments, others):
    total = matched = 0
    for segment in segments:
        text = _letters(segment["text"])
        near = _letters("".join(_near(segment, others)))
        total += len(text)
        matched += _matched(text, near)
    return matched / total if total else 0


def fill_gaps(screen, heard):
    """Return the subtitles with the speech that they leave out."""
    missing = []
    for segment in heard:
        text = _letters(segment["text"])
        shown = _letters("".join(_near(segment, screen)))
        covered = any(
            other["start"] < segment["end"] and segment["start"] < other["end"]
            for other in screen)
        if text and not covered and _matched(text, shown) < len(text) / 2:
            missing.append(segment)
    return sorted([*screen, *missing], key=lambda item: item["start"])


def _near(segment, others):
    return [other["text"] for other in others
            if other["start"] < segment["end"] + _MARGIN
            and segment["start"] - _MARGIN < other["end"]]


def _letters(text):
    return _NOT_LETTER_RE.sub("", text)


def _matched(text, other):
    """Count the letters of ``text`` that ``other`` has in order."""
    matcher = difflib.SequenceMatcher(None, text, other, autojunk=False)
    # A lone syllable matches almost anywhere.
    return sum(block.size for block in matcher.get_matching_blocks()
               if block.size > 1)

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
