"""Stand-ins for YouTube, Whisper, and Claude."""

import json

from podcast_learner import errors
from podcast_learner import youtube

VIDEO_ID = "abcdefghijk"
VIDEO_BYTES = bytes(range(100))


class FakeSource:
    """A ``youtube`` module replacement that never touches the network."""

    parse_video_id = staticmethod(youtube.parse_video_id)
    watch_url = staticmethod(youtube.watch_url)
    parse_playlist_id = staticmethod(youtube.parse_playlist_id)

    def __init__(self, subtitle_lang="ko", fail=False, embeddable=True,
                 captions=None):
        self.subtitle_lang = subtitle_lang
        self.fail = fail
        self.embeddable = embeddable
        # Caption text by track name: "ko-orig" and "en".
        self.captions = captions or {}
        self.info_fetches = 0
        self.video_downloads = 0
        self.video_fails = False
        self.audio_downloads = 0
        self.picture_downloads = 0
        self.playlist = []
        self.playlist_fails = False

    def fetch_playlist(self, playlist_id):
        if self.playlist_fails:
            raise errors.PipelineError("讀不到這個播放清單：測試")
        return {"title": "韓文", "videos": [
            {"id": video_id, "title": f"影片 {video_id}"}
            for video_id in self.playlist]}

    def fetch_info(self, video_id):
        self.info_fetches += 1
        if self.fail:
            raise errors.PipelineError("無法取得影片資訊：測試")
        return {
            "title": "테스트",
            "channel": "채널",
            "duration": 10,
            "thumbnail": "",
            "subtitle_lang": self.subtitle_lang,
            "auto_lang": "ko-orig" if "ko-orig" in self.captions else None,
            "reference_lang": "en" if "en" in self.captions else None,
            "embeddable": self.embeddable,
        }

    def download_subtitles(self, video_id, lang, dest_dir, automatic=False):
        if lang in self.captions:
            text = self.captions[lang]
            if text is None:
                raise errors.PipelineError("無法下載字幕：測試")
            return {"events": [
                {"tStartMs": 0, "dDurationMs": 2000,
                 "segs": [{"utf8": text}]}]}
        return {"events": [
            {"tStartMs": 0, "dDurationMs": 2000,
             "segs": [{"utf8": "고양이를 봐 버렸어요."}]},
            {"tStartMs": 2000, "dDurationMs": 2000,
             "segs": [{"utf8": "[음악]"}]},
        ]}

    def download_audio(self, video_id, dest_dir):
        self.audio_downloads += 1
        path = dest_dir / "audio.webm"
        path.write_bytes(b"")
        return path

    def download_picture(self, video_id, dest_dir):
        self.picture_downloads += 1
        path = dest_dir / "video.picture.mp4"
        path.write_bytes(VIDEO_BYTES)
        return path

    def download_video(self, video_id, dest_dir, on_progress=None):
        self.video_downloads += 1
        if self.video_fails:
            raise errors.PipelineError("無法下載影片：測試")
        if on_progress is not None:
            on_progress(1)
        path = dest_dir / "video.mp4"
        path.write_bytes(VIDEO_BYTES)
        return path


def fake_transcriber(audio_path, model):
    return [{"start": 0.0, "end": 2.0, "text": " 개를 좋아해요."}]


def no_screen_text(video_path, on_progress):
    return []


class FakeRunner:
    """Answer every chunk the way Claude would, and count the calls.

    :param corrections: Proofread answer, as ``{segment id: text}``.
    """

    def __init__(self, corrections=None, scenes_fail=False):
        self.scenes_fail = scenes_fail
        self.calls = 0
        self.corrections = corrections or {}

    def __call__(self, prompt, system, schema):
        self.calls += 1
        chunk = json.loads(prompt)
        if "corrections" in schema["properties"]:
            return {"corrections": [
                {"id": index, "ko": text}
                for index, text in self.corrections.items()]}
        if "ranges" in schema["properties"]:
            if self.scenes_fail:
                raise RuntimeError("no scenes")
            return {"ranges": [
                {"id": chunk["lines"][0][0], "scene": "居家日常"}]}
        return {
            "translations": [
                {"id": segment["id"], "zh": f"譯文{segment['id']}"}
                for segment in chunk["segments"]],
            "vocabulary": [vocab_entry(word) for word in chunk["words"]],
            "grammar": [],
        }


def vocab_entry(word):
    return {
        "word": word, "reading": "[읽기]", "hanja": "", "pos": "名詞",
        "level": "1級",
        "meaning": f"{word}的意思", "usage": "用法",
        "example_ko": "예문.", "example_zh": "例句。",
    }


def grammar_entry(pattern, occurrences):
    return {
        "pattern": pattern, "level": "2級", "meaning": "意思",
        "explanation": "說明", "usage": "接續",
        "examples": [{"ko": "예문.", "zh": "例句。"}],
        "occurrences": [
            {"id": index, "text": text} for index, text in occurrences],
    }

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
