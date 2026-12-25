import datetime
import threading
import time

from fastapi.testclient import TestClient
import pytest

from podcast_learner import app as app_module
from podcast_learner import config
from podcast_learner import errors
from podcast_learner import inbox as inbox_module
from podcast_learner import pipeline as pipeline_module
from podcast_learner import store as store_module

import fakes

PLAYLIST = "https://youtube.com/playlist?list=PLabcdefghijklmnop&si=x"
IDS = [f"video{index:06d}" for index in range(8)]


class Day:
    def __init__(self):
        self.date = datetime.date(2026, 1, 1)

    def __call__(self):
        return self.date


def make(tmp_path, source, remote=(), runner=None, today=None):
    pipeline = pipeline_module.Pipeline(
        store_module.Store(tmp_path), config.Settings(data_dir=tmp_path),
        source=source, transcriber=fakes.fake_transcriber,
        runner=runner or fakes.FakeRunner(),
        remote_lister=lambda videos_dir: set(remote))
    return pipeline, inbox_module.Inbox(
        pipeline, tmp_path / "inbox.json", today=today or Day())


def settle(pipeline):
    # The first analysis loads the Kiwi model, slow on a busy machine.
    deadline = time.monotonic() + 60
    while pipeline.is_busy():
        if time.monotonic() > deadline:
            pytest.fail("the video was not processed in time")
        time.sleep(0.01)


def states(status):
    return [video["state"] for video in status["videos"]]


def stored(pipeline):
    return {meta["id"] for meta in pipeline.store.list_meta()}


def test_new_playlist_videos_are_analyzed_one_at_a_time(tmp_path):
    source = fakes.FakeSource()
    source.playlist = IDS[:2]
    release = threading.Event()
    answer = fakes.FakeRunner()

    def runner(*args):
        release.wait(60)
        return answer(*args)

    pipeline, inbox = make(tmp_path, source, runner=runner)
    assert inbox.connect(PLAYLIST)["waiting"] == 2

    assert inbox.check()["waiting"] == 1
    inbox.check()
    assert stored(pipeline) == {IDS[0]}

    release.set()
    settle(pipeline)
    assert inbox.check()["waiting"] == 0
    settle(pipeline)
    assert {meta["status"] for meta in pipeline.store.list_meta()} == {
        "ready"}
    assert stored(pipeline) == set(IDS[:2])


def test_deleted_video_does_not_come_back(tmp_path):
    source = fakes.FakeSource()
    source.playlist = IDS[:1]
    pipeline, inbox = make(tmp_path, source)
    # Submitted by hand before the playlist was connected.
    pipeline.submit(source.watch_url(IDS[0]))
    settle(pipeline)
    inbox.connect(PLAYLIST)

    assert states(inbox.check()) == ["ready"]

    pipeline.delete(IDS[0])
    status = inbox.check()

    assert stored(pipeline) == set()
    # The UI says so, and the user can ask for it again.
    assert states(status) == ["missing"]
    pipeline.submit(status["videos"][0]["url"])
    settle(pipeline)
    assert states(inbox.status()) == ["ready"]


def test_failed_analysis_is_reported(tmp_path):
    source = fakes.FakeSource()
    source.playlist = IDS[:2]

    def runner(*args):
        raise errors.PipelineError("額度用完")

    pipeline, inbox = make(tmp_path, source, runner=runner)
    inbox.connect(PLAYLIST)
    assert states(inbox.status()) == ["waiting", "waiting"]
    inbox.check()
    settle(pipeline)

    # It does not count as waiting, so only its state tells about it.
    status = inbox.status()
    assert states(status) == ["failed", "waiting"]
    assert "額度用完" in status["videos"][0]["error"]


def test_cancelled_video_does_not_come_back(tmp_path):
    source = fakes.FakeSource()
    source.playlist = IDS[:1]
    release = threading.Event()
    answer = fakes.FakeRunner()

    def runner(*args):
        release.wait(60)
        return answer(*args)

    pipeline, inbox = make(tmp_path, source, runner=runner)
    inbox.connect(PLAYLIST)
    inbox.check()
    assert stored(pipeline) == set(IDS[:1])

    assert pipeline.cancel(IDS[0])
    assert inbox.check()["waiting"] == 0
    release.set()
    assert stored(pipeline) == set()


def test_video_of_the_other_computer_is_left_alone(tmp_path):
    source = fakes.FakeSource()
    source.playlist = IDS[:2]
    pipeline, inbox = make(tmp_path, source, remote=IDS[:1])
    inbox.connect(PLAYLIST)

    inbox.check()
    settle(pipeline)

    assert stored(pipeline) == {IDS[1]}


def test_daily_limit_protects_the_claude_quota(tmp_path):
    source = fakes.FakeSource()
    source.playlist = IDS
    day = Day()
    pipeline, inbox = make(tmp_path, source, today=day)
    inbox.connect(PLAYLIST)

    for _ in IDS:
        inbox.check()
        settle(pipeline)
    assert len(stored(pipeline)) == inbox_module.DAILY_LIMIT
    assert inbox.status()["limit_reached"]

    day.date += datetime.timedelta(days=1)
    assert not inbox.status()["limit_reached"]
    inbox.check()
    settle(pipeline)
    assert len(stored(pipeline)) == inbox_module.DAILY_LIMIT + 1


def test_video_cut_off_by_a_shutdown_is_resumed(tmp_path):
    source = fakes.FakeSource()
    source.playlist = IDS[:1]
    pipeline, inbox = make(tmp_path, source)
    inbox.connect(PLAYLIST)
    inbox.check()
    settle(pipeline)
    pipeline.store.update_meta(IDS[0], status="processing")

    # The computer starts again. The video is on GitHub only if finished.
    pipeline, inbox = make(tmp_path, source, remote=IDS[:1])
    pipeline.recover()
    assert pipeline.store.get_meta(IDS[0])["status"] == "failed"
    inbox.check()
    settle(pipeline)

    assert pipeline.store.get_meta(IDS[0])["status"] == "ready"
    assert inbox.check()["waiting"] == 0


def test_unplayable_video_is_reported_and_does_not_block(tmp_path):
    source = fakes.FakeSource()
    source.playlist = IDS[:2]
    fetch = source.fetch_info
    source.fetch_info = lambda video_id: {
        **fetch(video_id), "embeddable": video_id != IDS[0]}
    pipeline, inbox = make(tmp_path, source)
    inbox.connect(PLAYLIST)

    status = inbox.check()
    settle(pipeline)

    assert stored(pipeline) == {IDS[1]}
    assert states(status)[0] == "skipped"
    assert "不允許" in status["videos"][0]["error"]


def test_video_without_info_is_given_up_after_three_tries(tmp_path):
    source = fakes.FakeSource(fail=True)
    source.playlist = IDS[:1]
    _, inbox = make(tmp_path, source)
    inbox.connect(PLAYLIST)

    assert states(inbox.check()) == ["waiting"]
    inbox.check()
    assert states(inbox.check()) == ["skipped"]
    inbox.check()
    assert source.info_fetches == 3


def test_cut_off_video_that_became_unavailable_is_given_up(tmp_path):
    source = fakes.FakeSource()
    source.playlist = IDS[:1]
    pipeline, inbox = make(tmp_path, source)
    inbox.connect(PLAYLIST)
    inbox.check()
    settle(pipeline)
    pipeline.store.update_meta(IDS[0], status="processing")
    pipeline.recover()

    source.fail = True
    fetches = source.info_fetches
    for _ in range(5):
        inbox.check()
    assert source.info_fetches == fetches + 3


def test_unreadable_playlist_is_refused_or_reported(tmp_path):
    source = fakes.FakeSource()
    _, inbox = make(tmp_path, source)
    with pytest.raises(errors.PipelineError, match="稍後觀看"):
        inbox.connect("https://youtube.com/playlist?list=WL")

    inbox.connect(PLAYLIST)
    source.playlist_fails = True
    assert "讀不到" in inbox.check()["error"]
    source.playlist_fails = False
    assert inbox.check()["error"] == ""


def test_api_connects_checks_and_disconnects(tmp_path):
    source = fakes.FakeSource()
    source.playlist = IDS[:1]
    pipeline, inbox = make(tmp_path, source)
    client = TestClient(app_module.create_app(pipeline, inbox))

    assert client.get("/api/inbox").json()["playlist"] == ""
    refused = client.put("/api/inbox", json={"url": "https://example.com"})
    assert refused.status_code == 400
    assert client.put("/api/inbox", json={"url": PLAYLIST}).json()[
        "title"] == "韓文"
    client.post("/api/inbox/check")
    settle(pipeline)
    assert stored(pipeline) == set(IDS[:1])

    source.playlist = IDS[:2]
    assert client.delete("/api/inbox").json()["playlist"] == ""
    client.post("/api/inbox/check")
    assert stored(pipeline) == set(IDS[:1])


def test_running_server_checks_without_being_asked(tmp_path):
    source = fakes.FakeSource()
    source.playlist = IDS[:1]
    pipeline, inbox = make(tmp_path, source)
    inbox.connect(PLAYLIST)

    with TestClient(app_module.create_app(pipeline, inbox)):
        deadline = time.monotonic() + 10
        while not stored(pipeline) and time.monotonic() < deadline:
            time.sleep(0.01)
    settle(pipeline)
    assert stored(pipeline) == set(IDS[:1])

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
