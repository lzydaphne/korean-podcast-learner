import pytest
import yt_dlp

from podcast_learner import errors
from podcast_learner import youtube


@pytest.mark.parametrize("url", [
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://youtube.com/watch?feature=share&v=dQw4w9WgXcQ&t=42s",
    "https://m.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://youtu.be/dQw4w9WgXcQ?si=abc",
    "https://www.youtube.com/shorts/dQw4w9WgXcQ",
    "https://www.youtube.com/embed/dQw4w9WgXcQ",
    "https://www.youtube.com/live/dQw4w9WgXcQ",
    "youtube.com/watch?v=dQw4w9WgXcQ",
    "  dQw4w9WgXcQ  ",
])
def test_parse_video_id_accepts_the_common_url_forms(url):
    assert youtube.parse_video_id(url) == "dQw4w9WgXcQ"


@pytest.mark.parametrize("url", [
    "",
    "hello",
    "https://example.com/watch?v=dQw4w9WgXcQ",
    "https://www.youtube.com/watch?v=short",
    "https://www.youtube.com/playlist?list=PL123",
    # The id is used as a directory name.
    "https://youtu.be/../../etc",
])
def test_parse_video_id_rejects_everything_else(url):
    assert youtube.parse_video_id(url) is None


@pytest.mark.parametrize("url, expected", [
    ("https://youtube.com/playlist?list=PLabcdefghijkl&si=x",
     "PLabcdefghijkl"),
    ("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabcdefghijkl",
     "PLabcdefghijkl"),
    # Watch later needs a login, and a mix has no fixed content.
    ("https://www.youtube.com/playlist?list=WL", None),
    ("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ",
     None),
    ("https://example.com/playlist?list=PLabcdefghijkl", None),
    ("https://youtu.be/dQw4w9WgXcQ", None),
])
def test_parse_playlist_id_accepts_only_lists_of_a_user(url, expected):
    assert youtube.parse_playlist_id(url) == expected


def test_fetch_playlist_keeps_only_the_videos(monkeypatch):
    entries = [
        {"id": "dQw4w9WgXcQ", "title": "영상"},
        None,
        {"id": "UCnotavideo-but-a-channel", "title": "채널"},
    ]
    monkeypatch.setattr(
        yt_dlp.YoutubeDL, "extract_info",
        lambda self, url, download: {"title": "韓文", "entries": entries})

    assert youtube.fetch_playlist("PLabcdefghijkl") == {
        "title": "韓文",
        "videos": [{"id": "dQw4w9WgXcQ", "title": "영상"}]}


def test_private_playlist_tells_what_to_change(monkeypatch):
    def refuse(self, url, download):
        raise yt_dlp.utils.DownloadError("The playlist does not exist.")

    monkeypatch.setattr(yt_dlp.YoutubeDL, "extract_info", refuse)
    with pytest.raises(errors.PipelineError, match="不公開"):
        youtube.fetch_playlist("PLabcdefghijkl")


@pytest.mark.parametrize("page, status", [
    # The embed page holds the player response as JSON inside a string.
    ('\\"previewPlayabilityStatus\\":{\\"status\\":\\"OK\\",'
     '\\"playableInEmbed\\":true}', "OK"),
    ('\\"previewPlayabilityStatus\\":{\\"status\\":\\"UNPLAYABLE\\",'
     '\\"reason\\":\\"This video is unavailable\\"}', "UNPLAYABLE"),
    ('"previewPlayabilityStatus":{"status":"LOGIN_REQUIRED"}',
     "LOGIN_REQUIRED"),
    ("<html>a page in a format this code does not know</html>", None),
])
def test_parse_embed_status_reads_the_player_answer(page, status):
    assert youtube.parse_embed_status(page) == status


@pytest.mark.parametrize("info, expected", [
    ({"automatic_captions": {"ko": [], "ko-orig": []}}, "ko-orig"),
    ({"automatic_captions": {"ko": []}, "language": "ko"}, "ko"),
    # Machine translated from English speech.
    ({"automatic_captions": {"ko": []}, "language": "en-US"}, None),
    ({}, None),
])
def test_auto_lang_is_never_a_machine_translation(info, expected):
    assert youtube._auto_lang(info) == expected


@pytest.mark.parametrize("languages, expected", [
    (["en-US", "es-419", "id", "ja"], "en-US"),
    (["id", "ja", "ko"], "ja"),
    (["fr", "live_chat"], "fr"),
    (["ko", "live_chat"], None),
])
def test_reference_lang_is_an_uploaded_translation(languages, expected):
    assert youtube._reference_lang(languages) == expected


@pytest.mark.parametrize("download", [
    youtube.download_audio, youtube.download_picture])
@pytest.mark.parametrize("refusals, works", [(2, True), (3, False)])
def test_a_refused_download_is_tried_again(
        monkeypatch, tmp_path, download, refusals, works):
    calls = []

    def extract_info(self, url, download):
        calls.append(url)
        if len(calls) <= refusals:
            raise yt_dlp.utils.DownloadError("HTTP Error 403: Forbidden")
        return {"id": "dQw4w9WgXcQ", "title": "영상", "ext": "webm"}

    monkeypatch.setattr(yt_dlp.YoutubeDL, "extract_info", extract_info)
    monkeypatch.setattr(youtube, "_RETRY_SECONDS", 0)

    if works:
        assert download("dQw4w9WgXcQ", tmp_path).suffix == ".webm"
    else:
        with pytest.raises(errors.PipelineError, match="無法下載"):
            download("dQw4w9WgXcQ", tmp_path)
    assert len(calls) == 3

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
