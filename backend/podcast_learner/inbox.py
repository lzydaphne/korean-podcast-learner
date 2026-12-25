"""Analyze the videos of one YouTube playlist without being asked.

A phone adds a video to the playlist in the YouTube app. A computer that
runs this backend reads the playlist, so the phone needs no login here and
the computer may be off at that moment.
"""

import datetime
import logging
import threading
import time

from podcast_learner import errors
from podcast_learner import store as store_module

_LOG = logging.getLogger(__name__)
_IDLE_SECONDS = 300
_WAITING_SECONDS = 60
_ATTEMPTS = 3
# An analysis spends the Claude quota of the user, and a playlist can hold
# hundreds of videos.
DAILY_LIMIT = 5


class Inbox:
    """Submit the new videos of the playlist, one at a time.

    The state stays on this computer, so that only the computer where the
    user connected the playlist works on it.

    :param path: JSON file with the state.
    :param today: Function returning the current date.
    """

    def __init__(self, pipeline, path, today=datetime.date.today):
        self._pipeline = pipeline
        self._path = path
        self._today = today
        self._lock = threading.RLock()
        self._wake = threading.Event()
        self._stopped = False
        self._error = ""
        self._waiting = 0
        # What the last look at the playlist found, and when.
        self._videos = None
        self._checked_at = 0

    def start(self):
        """Check the playlist in the background until ``stop``."""
        self._stopped = False
        threading.Thread(target=self._loop, daemon=True).start()

    def stop(self):
        self._stopped = True
        self._wake.set()

    def _loop(self):
        while not self._stopped:
            try:
                self.check()
            except Exception:
                _LOG.exception("checking the playlist failed")
            self._wake.wait(
                _WAITING_SECONDS if self._waiting else _IDLE_SECONDS)
            self._wake.clear()

    def status(self):
        """Describe the playlist for the UI."""
        state = self._load()
        return {
            "playlist": state["playlist"],
            "title": state["title"],
            "waiting": self._waiting,
            "total": None if self._videos is None else len(self._videos),
            "checked_at": self._checked_at,
            "missing": self._missing(state),
            "limit": DAILY_LIMIT,
            "limit_reached": self._started_today(state) >= DAILY_LIMIT,
            "error": self._error,
            "skipped": [
                {"id": video_id, "title": item["title"],
                 "url": self._pipeline.source.watch_url(video_id),
                 "error": item["error"]}
                for video_id, item in state["seen"].items()
                if item.get("skipped")],
        }

    def _missing(self, state):
        """Return the videos that count as seen but are not on this computer.

        The user deleted them, or another computer analyzed them and this
        one has not synced yet. Without a word about it, they look lost.
        """
        return [
            {"id": video["id"], "title": video["title"],
             "url": self._pipeline.source.watch_url(video["id"])}
            for video in self._videos or []
            if state["seen"].get(video["id"], {}).get("attempts", 0) < 0
            and self._pipeline.store.get_meta(video["id"]) is None]

    def _note(self, found):
        self._videos = found["videos"]
        self._checked_at = time.time()

    def connect(self, url):
        """Follow the playlist of ``url``.

        :raises errors.PipelineError: when it cannot be read.
        """
        playlist = self._pipeline.source.parse_playlist_id(url)
        if playlist is None:
            raise errors.PipelineError(
                "請貼上播放清單的連結。「稍後觀看」和「喜歡的影片」"
                "只有你自己看得到，不能使用。")
        found = self._pipeline.source.fetch_playlist(playlist)
        with self._lock:
            state = self._load()
            state.update(playlist=playlist, title=found["title"])
            self._waiting = len(self._pending(state, found["videos"]))
            self._note(found)
            self._save(state)
            self._error = ""
        self._wake.set()
        return self.status()

    def disconnect(self):
        """Forget the playlist but not the videos it already brought."""
        with self._lock:
            state = self._load()
            state.update(playlist="", title="")
            self._save(state)
            self._error = ""
            self._waiting = 0
            self._videos = None
            self._checked_at = 0
        return self.status()

    def check(self):
        """Read the playlist and submit its next video if nothing runs."""
        with self._lock:
            state = self._load()
            if state["playlist"]:
                self._check(state)
        return self.status()

    def _check(self, state):
        try:
            found = self._pipeline.source.fetch_playlist(state["playlist"])
        except errors.PipelineError as exc:
            self._error = str(exc)
            return
        self._error = ""
        self._note(found)
        state["title"] = found["title"]
        pending = self._pending(state, found["videos"])
        if pending and not self._pipeline.is_busy():
            # Another computer may have analyzed it since the last sync.
            remote = self._pipeline.remote_ids()
            for video in pending:
                if video["id"] in remote and not video["interrupted"]:
                    self._remember(state, video)
            pending = self._pending(state, found["videos"])
            self._submit_next(state, pending)
            pending = self._pending(state, found["videos"])
        self._waiting = len(pending)
        self._save(state)

    def _pending(self, state, videos):
        """Return the videos to submit, the ones that failed before last.

        A video that is or was in the app counts as seen. So a video that
        the user deletes does not come back.
        """
        pending = []
        for video in videos:
            meta = self._pipeline.store.get_meta(video["id"])
            interrupted = bool(meta and meta.get("interrupted"))
            if meta is not None and not interrupted:
                self._remember(state, video)
            seen = state["seen"].get(video["id"], {"attempts": 0})
            if seen.get("skipped"):
                continue
            if interrupted or seen["attempts"] >= 0:
                pending.append({
                    **video, "interrupted": interrupted,
                    "attempts": max(seen["attempts"], 0)})
        pending.sort(
            key=lambda v: (not v["interrupted"], v["attempts"]))
        return pending

    def _submit_next(self, state, pending):
        for video in pending:
            started = self._started_today(state)
            if started >= DAILY_LIMIT and not video["interrupted"]:
                return
            try:
                self._pipeline.submit(
                    self._pipeline.source.watch_url(video["id"]))
            except errors.NotEmbeddableError as exc:
                self._fail(state, video, exc, _ATTEMPTS)
                continue
            except errors.PipelineError as exc:
                self._fail(state, video, exc, video["attempts"] + 1)
                continue
            self._remember(state, video)
            if not video["interrupted"]:
                state["started"] = {
                    "day": self._today().isoformat(), "count": started + 1}
            return

    def _started_today(self, state):
        started = state["started"]
        if started["day"] != self._today().isoformat():
            return 0
        return started["count"]

    @staticmethod
    def _remember(state, video):
        state["seen"][video["id"]] = {
            "title": video["title"], "attempts": -1}

    @staticmethod
    def _fail(state, video, exc, attempts):
        state["seen"][video["id"]] = {
            "title": video["title"], "attempts": attempts,
            "error": str(exc), "skipped": attempts >= _ATTEMPTS}

    def _load(self):
        return {
            "playlist": "", "title": "", "seen": {},
            "started": {"day": "", "count": 0},
            **(store_module.read_json(self._path) or {})}

    def _save(self, state):
        store_module.write_json(self._path, state)

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
