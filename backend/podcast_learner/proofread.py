"""Correct the recognition errors of a speech-to-text transcript.

Whisper writes what it hears, so it picks the wrong homophone or misspells
a name, and it can invent a line where nobody speaks. Claude reads the lines
in context, next to the captions that YouTube has, and fixes only what is
clearly wrong. The timing of a line never changes.

When the picture shows every line, the transcript is read from there
(``screen.py``) and what Whisper heard is the text to compare with.
"""

import difflib
import re

from podcast_learner import analysis
from podcast_learner import chunks as chunks_module
from podcast_learner import errors

SHORT_LINE = 8
MIN_SIMILARITY = 0.5
MIN_SUPPORT = 0.7
# Captions this many seconds around the lines go with them.
CAPTION_MARGIN = 3
_NOT_LETTER_RE = re.compile(r"[\W_]+")

SYSTEM = """\
你是韓語逐字稿的校對者。你會收到一份 JSON，內容是語音辨識（Whisper）產生的
韓語 Podcast 逐字稿片段：
- title：節目標題。
- context：這個片段之前的幾句話，只供理解上下文，不要修改。
- segments：要校對的字幕，每筆有 id、開始秒數 t 和韓文 ko。
- auto：YouTube 對同一段聲音自動辨識的韓文（可能沒有）。它是另一次獨立的
  辨識，也會有錯，斷句的位置和 segments 不同，請用秒數對照。
- reference：人工製作的其他語言字幕（可能沒有）。它的意思可靠，但可能意譯、
  省略，或夾雜畫面上的文字和說明。
- screen：從影片畫面讀出的韓文（可能沒有）。大多是製作人員打的台詞字幕，用字
  通常比 auto 可靠。但它也包含效果字、旁白、說明和招牌，那些不是台詞；讀取時
  也可能漏字、漏空格或認錯字，台詞有時會精簡。

請找出明顯的辨識錯誤並修正，例如：
- 同音或近音的錯字（收尾音（받침）寫錯、助詞聽錯、平音／激音／緊音聽錯、
  連音造成的拼寫錯誤）。
- 依上下文或標題可以確定的人名、節目名、專有名詞的錯誤寫法。
- 不成詞、語意不通，但依上下文可以確定原本說了什麼的片段。
- 意思和 reference 不合，而讀音相近的另一個說法就符合的片段。
- auto 和 segments 不同時，選讀音合理、語意通順又符合 reference 的那一個。
- screen 有讀音相近的台詞時，照 screen 的用字修正。

規則：
- 只改有把握的錯誤。不確定原本說了什麼就保持原樣。
- 這是口語逐字稿。口語、方言、省略、重複、語助詞、不完整的句子都不是
  錯誤，不要潤飾、改寫、補字或刪字，也不要把口語改成書面語。
- reference 只用來判斷意思。不要把它翻譯成韓文來取代聽到的內容，也不要加入
  只出現在 reference 的內容。screen 裡沒有人說出口的文字也不要加入。
- 語音辨識在音樂或沒人說話的地方會憑空產生句子（例如「시청해주셔서
  감사합니다」）。auto 和 reference 在那個時間都沒有對應的內容，而且句子和
  前後文無關時，ko 回傳空字串來刪除。短的感嘆詞和應答不要刪。
- 不要合併、拆開或搬動字幕。每一筆的內容仍然對應原本那一段聲音。
- 不要只為了統一寫法而改（例如分寫（띄어쓰기）、標點符號、數字和韓文的
  互換）。

corrections 只列出需要修改的字幕：id 是字幕的 id，ko 是修正後的整句韓文，
空字串代表刪除。
沒有錯誤就回傳空陣列。
"""

SCREEN_SYSTEM = """\
你是韓語字幕的校對者。你會收到一份 JSON，內容是從影片畫面讀出來的韓語台詞字幕
片段：
- title：節目標題。
- context：這個片段之前的幾句話，只供理解上下文，不要修改。
- segments：要校對的字幕，每筆有 id、開始秒數 t 和韓文 ko。大多是從畫面讀出的
  （OCR），畫面沒有字幕的地方則是語音辨識的結果。
- whisper：對同一段聲音的語音辨識。它會聽錯，但能看出哪些話真的有人說。
- auto：YouTube 自動辨識的韓文（可能沒有），也會有錯。
- reference：人工製作的其他語言字幕（可能沒有）。它的意思可靠，但可能意譯。

畫面上的字幕是製作人員打的，用字比語音辨識可靠。請只修正這些問題：
- 讀取造成的錯誤：認錯的字母、缺少或多出的符號、混進來的亂碼。
- 缺少的空格（띄어쓰기），例如「아나진짜이제살 것 같다」。
- 不是台詞的內容：效果字、旁白、說明、招牌、商標、聊天室文字。whisper 和 auto 在
  那個時間都沒有對應的內容時，ko 回傳空字串來刪除。同一筆裡混有台詞和這類文字
  時，只留下台詞。
- 語音辨識來的字幕裡，依上下文可以確定的錯字。

規則：
- 字幕讀得通時就保持原樣，不要因為 whisper 或 auto 寫法不同而改。
- 這是口語。口語、方言、省略、語助詞、不完整的句子都不是錯誤，不要潤飾或改寫。
- 不要合併、拆開或搬動字幕。

corrections 只列出需要修改的字幕：id 是字幕的 id，ko 是修正後的整句韓文，
空字串代表刪除。
沒有錯誤就回傳空陣列。
"""

SCHEMA = {
    "type": "object",
    "properties": {
        "corrections": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "integer"},
                    "ko": {"type": "string"},
                },
                "required": ["id", "ko"],
            },
        },
    },
    "required": ["corrections"],
}


def proofread(title, segments, runner, cache_dir, captions=None,
              on_progress=None, workers=4, system=SYSTEM):
    """Return the segments with their recognition errors corrected.

    :param segments: Cleaned transcript segments.
    :param runner: ``runner(prompt, system, schema)`` returning a dict
        that matches ``SCHEMA``.
    :param cache_dir: Directory for finished chunk results.
    :param captions: Segments of the other texts of the video: ``auto``
        (Korean speech recognition of YouTube), ``reference`` (subtitles in
        another language), ``screen`` (text in the picture), and
        ``whisper``.
    :param on_progress: Called with ``(done, total)`` after each chunk.
    :param system: ``SCREEN_SYSTEM`` for lines read from the picture.
    """
    payloads = analysis.build_chunks(
        title, segments, [[] for _ in segments])
    for payload in payloads:
        del payload["words"]
        _add_captions(payload, segments, captions or {})
    try:
        results = chunks_module.run(
            payloads, runner, cache_dir, system, SCHEMA,
            check=_check_corrections, on_progress=on_progress, workers=workers)
    except Exception as exc:
        raise errors.PipelineError(f"逐字稿校對失敗：{exc}") from exc

    corrected = [dict(segment) for segment in segments]
    for payload, result in zip(payloads, results):
        ids = {segment["id"] for segment in payload["segments"]}
        for item in result["corrections"]:
            if item["id"] not in ids:
                continue
            text = item["ko"].strip()
            old = segments[item["id"]]
            heard = _heard(payload, old)
            if text:
                accepted = (_is_small_change(old["text"], text)
                            or _covered(text, heard) >= MIN_SUPPORT)
            else:
                # Without captions nothing shows that a line is invented.
                accepted = (_has_recognition(payload)
                            and _covered(old["text"], heard) < MIN_SUPPORT)
            if accepted:
                corrected[item["id"]]["text"] = text
    return [segment for segment in corrected if segment["text"]]


def _add_captions(payload, segments, captions):
    """Add the captions of the time that the lines of a chunk cover."""
    lines = payload["segments"]
    for line in lines:
        line["t"] = segments[line["id"]]["start"]
    start = lines[0]["t"] - CAPTION_MARGIN
    end = segments[lines[-1]["id"]]["end"] + CAPTION_MARGIN
    for name, track in captions.items():
        payload[name] = [
            {"t": cue["start"], "text": cue["text"]} for cue in track
            if cue["end"] > start and cue["start"] < end]


def _has_recognition(payload):
    return bool(payload.get("auto") or payload.get("whisper"))


def _heard(payload, segment):
    """Return the Korean of the other texts around the time of a line."""
    # A cue has no end here, so the one before the line may reach into it.
    start = segment["start"] - 2 * CAPTION_MARGIN
    end = segment["end"] + CAPTION_MARGIN
    return " ".join(
        cue["text"] for name in ("auto", "whisper", "screen")
        for cue in payload.get(name, []) if start <= cue["t"] <= end)


def _covered(text, heard):
    """Return the share of ``text`` that ``heard`` contains, in order."""
    text = _NOT_LETTER_RE.sub("", text)
    heard = _NOT_LETTER_RE.sub("", heard)
    if not text:
        return 0
    matcher = difflib.SequenceMatcher(None, text, heard, autojunk=False)
    # A lone syllable matches almost anywhere.
    matched = sum(block.size for block in matcher.get_matching_blocks()
                  if block.size > 1)
    return matched / len(text)


def _check_corrections(chunk, result):
    for item in result["corrections"]:
        if type(item["id"]) is not int or not isinstance(item["ko"], str):
            raise ValueError("a correction is malformed")


def _is_small_change(old, new):
    """Tell a correction from a rewrite.

    A fixed word leaves the length and most of the characters of a line
    alone. An answer that does not is dropped or invented speech, so it
    is ignored. A short line can be one misheard name, where every
    character changes, so only its length is compared.
    """
    if not new or not len(old) / 2 <= len(new) <= len(old) * 2:
        return False
    if len(old) <= SHORT_LINE:
        return True
    matcher = difflib.SequenceMatcher(None, old, new, autojunk=False)
    return matcher.ratio() >= MIN_SIMILARITY

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
