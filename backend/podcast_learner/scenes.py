"""Sort the lines of a video by scene, such as ordering food or travel."""

from podcast_learner import chunks as chunks_module

SCENES = [
    "吃飯點餐", "購物", "交通旅行", "居家日常", "學校", "工作", "朋友聚會",
    "感情戀愛", "演藝節目", "運動健康", "節日文化", "學習韓語", "遊戲玩樂",
    "影視音樂", "其他",
]
MAX_CHUNK_SEGMENTS = 300

SYSTEM = f"""\
你會收到一份 JSON，內容是一部韓語影片的中文字幕：title 是影片標題，lines 的
每一筆是一句字幕的編號和譯文。

請依照內容把整份字幕切成連續的段落，並替每一段選一個最貼近的場景，讓學韓語
的人能依照使用情境找句子。場景只能從這些選：{"、".join(SCENES)}。

- 依照對話當下的情境或話題來選，不是依照影片的類型。
- 話題換了才開始新的一段。不要切得太碎，一段通常至少有十句。
- 真的都不符合才用「其他」。

ranges 的每一筆是一段：id 是該段第一句的編號，scene 是場景。第一段從第一句開始，
依編號由小到大排列。
"""

SCHEMA = {
    "type": "object",
    "properties": {
        "ranges": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "integer"},
                    "scene": {"type": "string", "enum": SCENES},
                },
                "required": ["id", "scene"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["ranges"],
    "additionalProperties": False,
}


def classify(title, segments, runner, cache_dir, workers=4):
    """Return where each scene of a video begins.

    :param segments: Translated segments, as in the content document.
    :param cache_dir: Directory for finished answers.
    :return: A list of ``start`` (seconds) and ``scene``, in order. A
        scene lasts until the next one. The first starts at 0.
    """
    chunks = [
        {"title": title, "lines": [
            [segment["id"], segment["zh"]]
            for segment in segments[first:first + MAX_CHUNK_SEGMENTS]]}
        for first in range(0, len(segments), MAX_CHUNK_SEGMENTS)
    ]
    results = chunks_module.run(
        chunks, runner, cache_dir, SYSTEM, SCHEMA, check=_check,
        workers=workers)
    starts = {segment["id"]: segment["start"] for segment in segments}
    scenes = []
    for result in results:
        for item in result["ranges"]:
            if scenes and scenes[-1]["scene"] == item["scene"]:
                continue
            scenes.append({
                "start": starts[item["id"]] if scenes else 0,
                "scene": item["scene"],
            })
    return scenes


def _check(chunk, result):
    ids = [line[0] for line in chunk["lines"]]
    found = [item["id"] for item in result["ranges"]]
    if not found or found[0] != ids[0]:
        raise ValueError("the first line has no scene")
    if found != sorted(set(found)) or not set(found) <= set(ids):
        raise ValueError("the scenes are not in order")

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
