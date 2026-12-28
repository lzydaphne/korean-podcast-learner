import json
import threading
import time

from fastapi.testclient import TestClient
import pytest

from podcast_learner import app as app_module
from podcast_learner import config
from podcast_learner import errors
from podcast_learner import pipeline as pipeline_module
from podcast_learner import store as store_module

import fakes

URL = f"https://www.youtube.com/watch?v={fakes.VIDEO_ID}"


def make_client(tmp_path, source=None, runner=None, publisher=None,
                puller=None, syncer=None, screen_reader=None):
    pipeline = pipeline_module.Pipeline(
        store_module.Store(tmp_path), config.Settings(data_dir=tmp_path),
        source=source or fakes.FakeSource(),
        transcriber=fakes.fake_transcriber,
        runner=runner or fakes.FakeRunner(), publisher=publisher,
        screen_reader=screen_reader or fakes.no_screen_text,
        puller=puller or (lambda folder: False),
        syncer=syncer or (lambda videos_dir, ready: {
            "pulled": 0, "pushed": 0}))
    return TestClient(app_module.create_app(pipeline))


def wait_until_done(client, video_id=fakes.VIDEO_ID):
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        video = client.get(f"/api/videos/{video_id}").json()
        if video["status"] in ("ready", "failed"):
            return video
        time.sleep(0.02)
    pytest.fail("the video was not processed in time")


def wait_for_download(client, video_id=fakes.VIDEO_ID):
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        video = client.get(f"/api/videos/{video_id}").json()
        if video["video_download"] != "running":
            return video
        time.sleep(0.02)
    pytest.fail("the video was not downloaded in time")


def test_video_with_korean_subtitles_uses_them(tmp_path):
    source = fakes.FakeSource(subtitle_lang="ko")
    client = make_client(tmp_path, source=source)

    response = client.post("/api/videos", json={"url": URL})
    video = wait_until_done(client)

    assert response.status_code == 200
    assert response.json()["id"] == fakes.VIDEO_ID
    assert video["status"] == "ready"
    assert video["transcript_source"] == "youtube"
    assert source.audio_downloads == 0
    # The [음악] cue is not speech, so it is not a subtitle.
    assert [s["ko"] for s in video["segments"]] == ["고양이를 봐 버렸어요."]
    assert video["segments"][0]["zh"] == "譯文0"
    assert video["counts"]["vocabulary"] == len(video["vocabulary"]) > 0


def test_video_without_subtitles_is_transcribed_locally(tmp_path):
    source = fakes.FakeSource(subtitle_lang=None)
    client = make_client(tmp_path, source=source)

    client.post("/api/videos", json={"url": URL})
    video = wait_until_done(client)

    assert video["transcript_source"] == "whisper"
    assert source.audio_downloads == 1
    assert [s["ko"] for s in video["segments"]] == ["개를 좋아해요."]
    assert not (tmp_path / "videos" / fakes.VIDEO_ID / "work"
                / "audio.webm").exists()


def test_whisper_transcript_is_proofread_before_analysis(tmp_path):
    source = fakes.FakeSource(subtitle_lang=None)
    runner = fakes.FakeRunner(corrections={0: "고양이를 좋아해요."})
    client = make_client(tmp_path, source=source, runner=runner)

    client.post("/api/videos", json={"url": URL})
    video = wait_until_done(client)

    assert [s["ko"] for s in video["segments"]] == ["고양이를 좋아해요."]
    # The vocabulary comes from the corrected line, not from what Whisper
    # heard.
    words = [entry["word"] for entry in video["vocabulary"]]
    assert "고양이" in words and "개" not in words


def test_captions_that_cannot_be_fetched_do_not_stop_a_video(tmp_path):
    prompts = []
    answer = fakes.FakeRunner()

    def runner(prompt, system, schema):
        if "corrections" in schema["properties"]:
            prompts.append(json.loads(prompt))
        return answer(prompt, system, schema)

    source = fakes.FakeSource(
        subtitle_lang=None, captions={"ko-orig": None, "en": "I like dogs"})
    client = make_client(tmp_path, source=source, runner=runner)

    client.post("/api/videos", json={"url": URL})
    video = wait_until_done(client)

    assert video["status"] == "ready"
    assert "auto" not in prompts[0]
    assert prompts[0]["reference"] == [{"t": 0.0, "text": "I like dogs"}]


def screen_shows(*texts):
    def read(video_path, on_progress):
        assert video_path.read_bytes() == fakes.VIDEO_BYTES
        on_progress(0.5)
        return [
            {"start": index * 2.0, "end": index * 2.0 + 2, "text": text}
            for index, text in enumerate(texts)]
    return read


def test_subtitles_in_the_picture_replace_the_transcription(tmp_path):
    source = fakes.FakeSource(subtitle_lang=None)
    client = make_client(
        tmp_path, source=source, screen_reader=screen_shows("게를 좋아해요!"))

    client.post("/api/videos", json={"url": URL})
    video = wait_until_done(client)

    assert video["transcript_source"] == "screen"
    assert [s["ko"] for s in video["segments"]] == ["게를 좋아해요!"]
    work = tmp_path / "videos" / fakes.VIDEO_ID / "work"
    assert list(work.glob("video.*")) == []


def test_other_text_in_the_picture_only_helps_to_proofread(tmp_path):
    client = make_client(
        tmp_path, source=fakes.FakeSource(subtitle_lang=None),
        screen_reader=screen_shows("개를 좋아해요.", "드디어 도착한 맛있는 식당"))

    client.post("/api/videos", json={"url": URL})
    video = wait_until_done(client)

    assert video["transcript_source"] == "whisper"
    assert [s["ko"] for s in video["segments"]] == ["개를 좋아해요."]


def test_a_picture_that_cannot_be_read_does_not_stop_a_video(tmp_path):
    def broken(video_path, on_progress):
        raise RuntimeError("boom")

    source = fakes.FakeSource(subtitle_lang=None)
    client = make_client(tmp_path, source=source, screen_reader=broken)

    client.post("/api/videos", json={"url": URL})
    video = wait_until_done(client)

    assert video["status"] == "ready"
    assert video["transcript_source"] == "whisper"
    work = tmp_path / "videos" / fakes.VIDEO_ID / "work"
    assert list(work.glob("video.*")) == []


def test_uploaded_subtitles_are_not_proofread(tmp_path):
    runner = fakes.FakeRunner(corrections={0: "개를 봐 버렸어요."})
    client = make_client(tmp_path, runner=runner)

    client.post("/api/videos", json={"url": URL})
    video = wait_until_done(client)

    assert [s["ko"] for s in video["segments"]] == ["고양이를 봐 버렸어요."]
    # The analysis and the scenes.
    assert runner.calls == 2


def test_video_lists_its_scenes(tmp_path):
    client = make_client(tmp_path)

    client.post("/api/videos", json={"url": URL})
    video = wait_until_done(client)

    scenes = [{"start": 0, "scene": "居家日常"}]
    assert video["scenes"] == scenes
    assert client.get("/api/videos").json()[0]["scenes"] == scenes


def test_video_without_scenes_is_still_ready(tmp_path):
    client = make_client(
        tmp_path, runner=fakes.FakeRunner(scenes_fail=True))

    client.post("/api/videos", json={"url": URL})
    video = wait_until_done(client)

    assert video["status"] == "ready"
    assert video["scenes"] == []


def test_ready_video_is_not_processed_twice(tmp_path):
    runner = fakes.FakeRunner()
    client = make_client(tmp_path, runner=runner)

    client.post("/api/videos", json={"url": URL})
    wait_until_done(client)
    again = client.post("/api/videos", json={"url": URL})

    assert again.json()["status"] == "ready"
    # The analysis and the scenes.
    assert runner.calls == 2


def test_video_that_cannot_be_embedded_is_rejected_at_once(tmp_path):
    source = fakes.FakeSource(embeddable=False)
    runner = fakes.FakeRunner()
    client = make_client(tmp_path, source=source, runner=runner)

    response = client.post("/api/videos", json={"url": URL})

    assert response.status_code == 400
    assert response.json()["code"] == "not_embeddable"
    assert "不允許在 YouTube 以外的網站播放" in response.json()["detail"]
    # Nothing is stored, so the list shows no video that cannot be watched.
    assert client.get("/api/videos").json() == []
    assert runner.calls == 0


def test_video_that_cannot_be_embedded_can_be_downloaded(tmp_path):
    source = fakes.FakeSource(embeddable=False)
    client = make_client(tmp_path, source=source)

    client.post("/api/videos", json={"url": URL, "download": True})
    video = wait_until_done(client)
    served = client.get(f"/api/videos/{fakes.VIDEO_ID}/file")

    assert video["status"] == "ready"
    assert video["local_video"] is True
    assert served.content == fakes.VIDEO_BYTES
    assert served.headers["content-type"] == "video/mp4"


def test_video_file_supports_seeking(tmp_path):
    client = make_client(tmp_path)
    client.post("/api/videos", json={"url": URL, "download": True})
    wait_until_done(client)

    part = client.get(
        f"/api/videos/{fakes.VIDEO_ID}/file", headers={"Range": "bytes=10-19"})

    # A <video> element asks for ranges. Without them it cannot seek.
    assert part.status_code == 206
    assert part.content == fakes.VIDEO_BYTES[10:20]


def test_embeddable_video_keeps_no_file(tmp_path):
    source = fakes.FakeSource()
    client = make_client(tmp_path, source=source)

    client.post("/api/videos", json={"url": URL})
    video = wait_until_done(client)

    assert video["local_video"] is False
    assert source.video_downloads == 0
    assert client.get(
        f"/api/videos/{fakes.VIDEO_ID}/file").status_code == 404


def test_downloaded_video_is_transcribed_without_a_second_download(tmp_path):
    source = fakes.FakeSource(subtitle_lang=None, embeddable=False)
    client = make_client(tmp_path, source=source)

    client.post("/api/videos", json={"url": URL, "download": True})
    video = wait_until_done(client)

    assert video["transcript_source"] == "whisper"
    assert source.audio_downloads == 0
    # The file is the video to watch, so transcription must not remove it.
    assert client.get(
        f"/api/videos/{fakes.VIDEO_ID}/file").status_code == 200


def test_retry_does_not_download_the_video_again(tmp_path):
    source = fakes.FakeSource(embeddable=False)

    def broken(prompt, system, schema):
        raise RuntimeError("claude is down")

    request = {"url": URL, "download": True}
    make_client(tmp_path, source=source, runner=broken).post(
        "/api/videos", json=request)
    client = make_client(tmp_path, source=source)
    assert wait_until_done(client)["status"] == "failed"

    client.post("/api/videos", json=request)

    assert wait_until_done(client)["local_video"] is True
    assert source.video_downloads == 1


def test_finished_video_can_be_downloaded_later(tmp_path):
    source = fakes.FakeSource()
    runner = fakes.FakeRunner()
    client = make_client(tmp_path, source=source, runner=runner)
    client.post("/api/videos", json={"url": URL})
    wait_until_done(client)

    started = client.post(f"/api/videos/{fakes.VIDEO_ID}/download")
    video = wait_for_download(client)
    client.post(f"/api/videos/{fakes.VIDEO_ID}/download")

    assert started.json()["video_download"] == "running"
    assert video["local_video"] is True
    assert video["status"] == "ready"
    assert video["segments"]
    # Only the file is fetched: no second analysis, no second download.
    # The analysis and the scenes.
    assert runner.calls == 2
    assert source.video_downloads == 1
    assert client.get(
        f"/api/videos/{fakes.VIDEO_ID}/file").content == fakes.VIDEO_BYTES


def test_failed_download_is_reported_and_can_be_retried(tmp_path):
    source = fakes.FakeSource()
    source.video_fails = True
    client = make_client(tmp_path, source=source)
    client.post("/api/videos", json={"url": URL})
    wait_until_done(client)

    client.post(f"/api/videos/{fakes.VIDEO_ID}/download")
    failed = wait_for_download(client)
    source.video_fails = False
    client.post(f"/api/videos/{fakes.VIDEO_ID}/download")
    retried = wait_for_download(client)

    assert failed["video_download"] == "failed"
    assert "無法下載影片" in failed["video_error"]
    assert failed["status"] == "ready"
    assert retried["local_video"] is True
    assert retried["video_error"] == ""


def test_unfinished_video_cannot_be_downloaded_separately(tmp_path):
    def broken(prompt, system, schema):
        raise RuntimeError("claude is down")

    client = make_client(tmp_path, runner=broken)
    client.post("/api/videos", json={"url": URL})
    wait_until_done(client)

    response = client.post(f"/api/videos/{fakes.VIDEO_ID}/download")

    assert response.status_code == 400


def test_delete_removes_the_downloaded_video(tmp_path):
    client = make_client(tmp_path)
    client.post("/api/videos", json={"url": URL, "download": True})
    wait_until_done(client)
    path = tmp_path / "videos" / fakes.VIDEO_ID / "video.mp4"
    assert path.is_file()

    client.delete(f"/api/videos/{fakes.VIDEO_ID}")

    assert not path.exists()


def test_unreachable_video_is_rejected_and_can_be_retried(tmp_path):
    source = fakes.FakeSource(fail=True)
    client = make_client(tmp_path, source=source)

    failed = client.post("/api/videos", json={"url": URL})
    source.fail = False
    client.post("/api/videos", json={"url": URL})
    retried = wait_until_done(client)

    assert failed.status_code == 400
    assert "無法取得影片資訊" in failed.json()["detail"]
    assert retried["status"] == "ready"
    assert retried["error"] == ""


def test_ready_video_is_returned_without_asking_youtube_again(tmp_path):
    source = fakes.FakeSource()
    client = make_client(tmp_path, source=source)
    client.post("/api/videos", json={"url": URL})
    wait_until_done(client)

    source.embeddable = False
    again = client.post("/api/videos", json={"url": URL})

    assert again.json()["status"] == "ready"
    assert source.info_fetches == 1


def test_retry_after_failed_analysis_keeps_the_transcript(tmp_path):
    source = fakes.FakeSource(subtitle_lang=None)

    def broken(prompt, system, schema):
        raise RuntimeError("claude is down")

    make_client(tmp_path, source=source, runner=broken).post(
        "/api/videos", json={"url": URL})
    client = make_client(tmp_path, source=source)
    assert wait_until_done(client)["status"] == "failed"

    client.post("/api/videos", json={"url": URL})

    assert wait_until_done(client)["status"] == "ready"
    assert source.audio_downloads == 1


def test_invalid_url_is_rejected(tmp_path):
    client = make_client(tmp_path)

    response = client.post("/api/videos", json={"url": "https://x.test/1"})

    assert response.status_code == 400
    assert "YouTube" in response.json()["detail"]
    assert client.get("/api/videos").json() == []


def test_list_and_delete(tmp_path):
    client = make_client(tmp_path)
    client.post("/api/videos", json={"url": URL})
    wait_until_done(client)

    listed = client.get("/api/videos").json()
    deleted = client.delete(f"/api/videos/{fakes.VIDEO_ID}")

    assert [video["id"] for video in listed] == [fakes.VIDEO_ID]
    # The list is light: the transcript is served per video.
    assert "segments" not in listed[0]
    assert deleted.status_code == 204
    assert client.get("/api/videos").json() == []
    assert client.get(f"/api/videos/{fakes.VIDEO_ID}").status_code == 404


class BlockedRunner(fakes.FakeRunner):
    """Hold every answer back until ``release`` is set."""

    def __init__(self):
        super().__init__()
        self.started = threading.Event()
        self.release = threading.Event()

    def __call__(self, prompt, system, schema):
        self.started.set()
        self.release.wait(60)
        return super().__call__(prompt, system, schema)


OTHER_ID = "bbbbbbbbbbb"


def wait_for_folder_to_go(folder):
    deadline = time.monotonic() + 10
    while folder.exists():
        if time.monotonic() > deadline:
            pytest.fail("the cancelled video left files behind")
        time.sleep(0.02)


def test_queued_video_can_be_cancelled(tmp_path):
    runner = BlockedRunner()
    published = []
    client = make_client(
        tmp_path, runner=runner,
        publisher=lambda folder, message: published.append(folder.name))
    client.post("/api/videos", json={"url": URL})
    client.post("/api/videos", json={"url": OTHER_ID})
    assert client.get(f"/api/videos/{OTHER_ID}").json()["status"] == "queued"

    assert client.delete(f"/api/videos/{OTHER_ID}").status_code == 204
    assert [video["id"] for video in client.get("/api/videos").json()] == [
        fakes.VIDEO_ID]
    runner.release.set()

    # The other video goes on, and the cancelled one never starts.
    assert wait_until_done(client)["status"] == "ready"
    client.post("/api/videos", json={"url": "ccccccccccc"})
    wait_until_done(client, "ccccccccccc")
    assert client.get(f"/api/videos/{OTHER_ID}").status_code == 404
    assert not (tmp_path / "videos" / OTHER_ID).exists()
    assert OTHER_ID not in published


def test_running_video_can_be_cancelled(tmp_path):
    runner = BlockedRunner()
    published = []
    client = make_client(
        tmp_path, runner=runner,
        publisher=lambda folder, message: published.append(folder.name))
    client.post("/api/videos", json={"url": URL})
    assert runner.started.wait(60)

    assert client.delete(f"/api/videos/{fakes.VIDEO_ID}").status_code == 204
    assert client.get("/api/videos").json() == []
    client.post("/api/videos", json={"url": OTHER_ID})
    runner.release.set()

    assert wait_until_done(client, OTHER_ID)["status"] == "ready"
    assert client.get(f"/api/videos/{fakes.VIDEO_ID}").status_code == 404
    wait_for_folder_to_go(tmp_path / "videos" / fakes.VIDEO_ID)
    assert fakes.VIDEO_ID not in published


def test_cancelled_video_can_be_submitted_again_at_once(tmp_path):
    runner = BlockedRunner()
    client = make_client(tmp_path, runner=runner)
    client.post("/api/videos", json={"url": URL})
    assert runner.started.wait(60)
    client.delete(f"/api/videos/{fakes.VIDEO_ID}")

    again = client.post("/api/videos", json={"url": URL}).json()
    assert again["status"] == "queued"
    runner.release.set()

    # The end of the first run must not remove or change the second.
    video = wait_until_done(client)
    assert video["status"] == "ready"
    assert video["segments"]


def test_finished_and_deleted_videos_are_published(tmp_path):
    published = []
    done = threading.Event()

    def publisher(folder, message):
        published.append((folder, message))
        done.set()

    client = make_client(tmp_path, publisher=publisher)
    client.post("/api/videos", json={"url": URL})
    video = wait_until_done(client)
    assert done.wait(5)
    done.clear()
    client.delete(f"/api/videos/{fakes.VIDEO_ID}")
    assert done.wait(5)

    folder = tmp_path / "videos" / fakes.VIDEO_ID
    assert published == [
        (folder, f"Add the analysis of {video['title']}"),
        (folder, f"Remove the analysis of {video['title']}"),
    ]


def test_folder_is_kept_and_published(tmp_path):
    published = []
    client = make_client(
        tmp_path, publisher=lambda folder, message: published.append(
            json.loads((folder / "meta.json").read_text("utf-8"))["folder"]))
    client.post("/api/videos", json={"url": URL})
    wait_until_done(client)

    moved = client.put(
        f"/api/videos/{fakes.VIDEO_ID}/folder", json={"folder": " 旅遊  韓語 "})
    assert moved.json()["folder"] == "旅遊 韓語"
    renamed = client.post(
        "/api/folders/rename", json={"folder": "旅遊 韓語", "name": "旅遊"})
    assert renamed.json() == {"moved": 1}
    assert client.get("/api/videos").json()[0]["folder"] == "旅遊"
    client.post("/api/folders/rename", json={"folder": "旅遊", "name": ""})

    deadline = time.monotonic() + 10
    while len(published) < 4 and time.monotonic() < deadline:
        time.sleep(0.02)
    assert published[-1] == ""
    assert client.get("/api/videos").json()[0]["folder"] == ""


def test_folder_requests_that_cannot_work(tmp_path):
    client = make_client(tmp_path)
    client.post("/api/videos", json={"url": URL})
    wait_until_done(client)

    path = f"/api/videos/{fakes.VIDEO_ID}/folder"
    assert client.put(path, json={"folder": "가" * 41}).status_code == 400
    assert client.put(
        "/api/videos/aaaaaaaaaaa/folder",
        json={"folder": "A"}).status_code == 404
    # No name is not a folder: its videos stay where they are.
    assert client.post(
        "/api/folders/rename",
        json={"folder": "", "name": "A"}).json() == {"moved": 0}


def test_retry_keeps_the_folder(tmp_path):
    client = make_client(tmp_path)
    client.post("/api/videos", json={"url": URL})
    wait_until_done(client)
    client.put(
        f"/api/videos/{fakes.VIDEO_ID}/folder", json={"folder": "旅遊"})
    store_module.Store(tmp_path).update_meta(
        fakes.VIDEO_ID, status="failed")

    client.post("/api/videos", json={"url": URL})

    assert wait_until_done(client)["folder"] == "旅遊"


def test_pull_updates_a_video_from_github(tmp_path):
    pulled = []

    def puller(folder):
        pulled.append(folder)
        return True

    client = make_client(tmp_path, puller=puller)
    client.post("/api/videos", json={"url": URL})
    wait_until_done(client)

    response = client.post(f"/api/videos/{fakes.VIDEO_ID}/pull")

    assert response.json() == {"updated": True}
    assert pulled == [tmp_path / "videos" / fakes.VIDEO_ID]
    assert client.post("/api/videos/zzzzzzzzzzz/pull").status_code == 404


def test_pull_reports_why_it_failed(tmp_path):
    def puller(folder):
        raise errors.PipelineError("無法連線到 GitHub，請確認網路後再試。")

    client = make_client(tmp_path, puller=puller)
    client.post("/api/videos", json={"url": URL})
    wait_until_done(client)

    response = client.post(f"/api/videos/{fakes.VIDEO_ID}/pull")

    assert response.status_code == 400
    assert response.json()["detail"] == "無法連線到 GitHub，請確認網路後再試。"


def test_settings_turn_publishing_on_by_default(monkeypatch):
    monkeypatch.delenv("PODCAST_LEARNER_AUTO_PUSH", raising=False)
    assert config.load().auto_push
    monkeypatch.setenv("PODCAST_LEARNER_AUTO_PUSH", "0")
    assert not config.load().auto_push


def test_unknown_video_is_not_found(tmp_path):
    client = make_client(tmp_path)

    assert client.get("/api/videos/abcdefghijk").status_code == 404
    assert client.get("/api/videos/not-an-id").status_code == 404
    assert client.delete("/api/videos/abcdefghijk").status_code == 404


def test_recover_fails_videos_left_by_a_dead_process(tmp_path):
    store = store_module.Store(tmp_path)
    store.save_meta({"id": fakes.VIDEO_ID, "status": "processing"})
    pipeline = pipeline_module.Pipeline(
        store, config.Settings(data_dir=tmp_path))

    pipeline.recover()

    meta = store.get_meta(fakes.VIDEO_ID)
    assert meta["status"] == "failed"
    assert meta["error"]


def test_recover_fails_a_download_left_by_a_dead_process(tmp_path):
    store = store_module.Store(tmp_path)
    store.save_meta({
        "id": fakes.VIDEO_ID, "status": "ready",
        "video_download": "running"})
    pipeline = pipeline_module.Pipeline(
        store, config.Settings(data_dir=tmp_path))

    pipeline.recover()

    meta = store.get_meta(fakes.VIDEO_ID)
    assert meta["status"] == "ready"
    assert meta["video_download"] == "failed"
    assert meta["video_error"]


def test_sync_sends_the_ready_videos_and_counts_the_new_ones(tmp_path):
    calls = []

    def syncer(videos_dir, ready):
        calls.append((videos_dir, ready))
        # What a pull from the other computer leaves behind.
        other = videos_dir / "zzzzzzzzzzz"
        other.mkdir()
        (other / "meta.json").write_text(
            '{"id": "zzzzzzzzzzz", "status": "ready", "local_video": true}',
            encoding="utf-8")
        return {"pulled": 1, "pushed": 1}

    client = make_client(tmp_path, syncer=syncer)
    client.post("/api/videos", json={"url": URL})
    wait_until_done(client)

    response = client.post("/api/sync")

    assert response.json() == {
        "pulled": 1, "pushed": 1, "added": 1, "removed": 0}
    assert calls == [(tmp_path / "videos", [fakes.VIDEO_ID])]
    # The other computer had the video file; this one does not.
    pulled = client.get("/api/videos/zzzzzzzzzzz").json()
    assert pulled["local_video"] is False


def test_sync_failure_is_reported(tmp_path):
    def syncer(videos_dir, ready):
        raise errors.PipelineError("同步失敗：測試")

    client = make_client(tmp_path, syncer=syncer)

    response = client.post("/api/sync")

    assert response.status_code == 400
    assert response.json()["detail"] == "同步失敗：測試"

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
