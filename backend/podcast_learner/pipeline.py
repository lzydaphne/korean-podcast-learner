"""Turn a YouTube URL into a stored, analyzed video."""

import concurrent.futures
import functools
import logging
import os
import threading
import time

from podcast_learner import analysis
from podcast_learner import claude
from podcast_learner import errors
from podcast_learner import proofread
from podcast_learner import publish as publish_module
from podcast_learner import remote_screen
from podcast_learner import scenes as scenes_module
from podcast_learner import screen as screen_module
from podcast_learner import store as store_module
from podcast_learner import transcribe
from podcast_learner import transcript
from podcast_learner import youtube

_LOG = logging.getLogger(__name__)
_FOLDER_LENGTH = 40


class _Cancelled(Exception):
    """The user does not want the video anymore."""


class Pipeline:
    """Run one video at a time on a background thread.

    :param source: Object with the functions of the ``youtube`` module.
    :param transcriber: ``transcriber(audio_path, model)`` returning
        segments.
    :param runner: ``runner(prompt, system, schema)`` for the proofreading
        and the analysis. The default runs ``claude -p``.
    :param screen_reader: ``screen_reader(video_path, on_progress)``
        returning the subtitles in the picture as segments. The default
        needs the ``screen`` extra and is left out without it.
    :param publisher: ``publisher(folder, message)`` for the data of a
        finished or deleted video. The default commits and pushes with git
        when ``settings.auto_push`` is on.
    :param puller: ``puller(folder)`` that replaces the data of a video
        with its version on GitHub and returns whether it changed.
    :param syncer: ``syncer(videos_dir, ready_ids)`` behind the sync
        button. The default commits, pulls, and pushes with git.
    :param remote_lister: ``remote_lister(videos_dir)`` returning the ids
        of the videos on GitHub.
    """

    def __init__(self, store, settings, source=youtube,
                 transcriber=transcribe.transcribe, runner=None,
                 screen_reader=None,
                 publisher=None, puller=publish_module.pull,
                 syncer=publish_module.sync,
                 remote_lister=publish_module.remote_ids):
        self.store = store
        self._settings = settings
        self.source = source
        self._transcriber = transcriber
        self._runner = runner or functools.partial(
            claude.run_json, settings=settings)
        if screen_reader is None:
            if screen_module.is_available():
                screen_reader = screen_module.read
            if settings.screen_ssh:
                screen_reader = remote_screen.with_fallback(
                    settings.screen_ssh, screen_reader)
        self._screen_reader = screen_reader
        self._executor = concurrent.futures.ThreadPoolExecutor(max_workers=1)
        # A download for a finished video must not wait behind an analysis.
        self._downloads = concurrent.futures.ThreadPoolExecutor(
            max_workers=1)
        self._active = set()
        # The cancel flag of each queued or running analysis, by video id.
        self._runs = {}
        self._lock = threading.Lock()
        if publisher is None and settings.auto_push:
            publisher = publish_module.publish
        self._publisher = publisher
        self._puller = puller
        self._syncer = syncer
        self._remote_lister = remote_lister
        # git must not run twice at once, nor hold up an analysis.
        self._publishing = concurrent.futures.ThreadPoolExecutor(
            max_workers=1)

    def recover(self):
        """Fail the videos that a previous process left unfinished."""
        for meta in self.store.list_meta():
            if meta["status"] in ("queued", "processing"):
                self.store.update_meta(
                    meta["id"], status="failed", interrupted=True,
                    error="伺服器在處理途中重新啟動，請再試一次。")
            if meta.get("video_download") == "running":
                self.store.update_meta(
                    meta["id"], video_download="failed",
                    video_error="伺服器在下載途中重新啟動，請再試一次。")

    def publish(self, video_id, message):
        """Hand the folder of a video to the publisher, if there is one."""
        if self._publisher is None:
            return None
        return self._publishing.submit(
            self._publisher, self.store.video_dir(video_id), message)

    def pull(self, video_id):
        """Take the analysis of a video from GitHub.

        :returns: Whether it changed.
        """
        with self._lock:
            if video_id in self._active:
                raise errors.PipelineError("影片還在處理中，請等處理完再更新。")
            self._active.add(video_id)
        try:
            # git must not run while a publish runs.
            changed = self._publishing.submit(
                self._puller, self.store.video_dir(video_id)).result()
            # The downloaded video is this computer's; git does not keep it.
            local = self.store.video_path(video_id).is_file()
            meta = self.store.get_meta(video_id)
            if meta is not None and meta.get("local_video") != local:
                self.store.update_meta(video_id, local_video=local)
            return changed
        finally:
            with self._lock:
                self._active.discard(video_id)

    def sync(self):
        """Exchange the finished videos with the other computers.

        :raises errors.PipelineError: when git fails.
        :returns: How many videos came and went, and the commit counts.
        """
        metas = self.store.list_meta()
        before = {meta["id"] for meta in metas}
        ready = sorted(
            meta["id"] for meta in metas if meta["status"] == "ready")
        counts = self._publishing.submit(
            self._syncer, self.store.videos_dir(), ready).result()
        after = {meta["id"] for meta in self.store.list_meta()}
        return {
            **counts,
            "added": len(after - before),
            "removed": len(before - after),
        }

    def update(self):
        """Pull the app and the videos from GitHub, unless work is running.

        New code restarts the server, which would cut an analysis off.

        :raises errors.PipelineError: with a message for the user.
        :returns: Whether something was pulled.
        """
        def run():
            videos_dir = self.store.videos_dir()
            if not publish_module.has_update(videos_dir):
                return False
            # The lock keeps a new video out until the files are written.
            with self._lock:
                if self._active:
                    return False
                publish_module.apply_update(videos_dir)
            return True

        return self._publishing.submit(run).result()

    def cancel(self, video_id):
        """Remove a video that is queued or being analyzed.

        A running step cannot be stopped halfway. Its result is dropped,
        and the next video starts after it.

        :returns: False when the video has no analysis to cancel.
        """
        with self._lock:
            cancelled = self._runs.pop(video_id, None)
            if cancelled is None:
                return False
            cancelled.set()
            self._active.discard(video_id)
            self.store.delete(video_id)
            return True

    def delete(self, video_id):
        """Delete a video and publish its removal."""
        title = (self.store.get_meta(video_id) or {}).get("title", video_id)
        self.store.delete(video_id)
        return self.publish(video_id, f"Remove the analysis of {title}")

    def move(self, video_id, folder):
        """Put a video in a folder, or in none with an empty name.

        A folder is only a name in the metadata of its videos, so it
        travels with them through git and is gone with its last video.

        :returns: The metadata of the video.
        """
        folder = " ".join(folder.split())
        if len(folder) > _FOLDER_LENGTH:
            raise errors.PipelineError(
                f"資料夾名稱最多 {_FOLDER_LENGTH} 個字。")
        meta = self.store.get_meta(video_id)
        if meta is None or meta.get("folder", "") == folder:
            return meta
        meta = self.store.update_meta(video_id, folder=folder)
        # An unfinished video is published when its analysis is done.
        if meta["status"] == "ready":
            self.publish(video_id, f"Move {meta['title']} to a folder")
        return meta

    def rename_folder(self, folder, name):
        """Rename a folder. An empty name takes its videos out of it.

        :returns: How many videos moved.
        """
        ids = [meta["id"] for meta in self.store.list_meta()
               if folder and meta.get("folder", "") == folder]
        for video_id in ids:
            self.move(video_id, name)
        return len(ids)

    def remote_ids(self):
        """Return the ids of the videos that are on GitHub."""
        return self._publishing.submit(
            self._remote_lister, self.store.videos_dir()).result()

    def is_busy(self):
        with self._lock:
            return bool(self._active)

    def is_active(self, video_id):
        with self._lock:
            return video_id in self._active

    def submit(self, url, download=False):
        """Queue a video and return its metadata.

        A video that is ready or already in the queue is returned as it
        is. A failed video is queued again.

        :param download: Keep a copy of the video and play that. Without
            it, a video that the page cannot embed is refused.
        """
        video_id = self.source.parse_video_id(url)
        if video_id is None:
            raise errors.PipelineError("請輸入有效的 YouTube 影片連結。")
        with self._lock:
            existing = self._existing(video_id)
        if existing is not None:
            return existing

        # The slow steps are wasted on a video that the page cannot play,
        # so this is checked before anything is queued.
        info = self.source.fetch_info(video_id)
        if not info.pop("embeddable", True) and not download:
            raise errors.NotEmbeddableError(
                "這部影片不允許在 YouTube 以外的網站播放（上傳者關閉了嵌入，"
                "或影片有觀看限制）。可以把影片下載到本機來觀看。")
        tracks = {key: info.pop(key) for key in (
            "subtitle_lang", "auto_lang", "reference_lang")}

        with self._lock:
            existing = self._existing(video_id)
            if existing is not None:
                return existing
            previous = self.store.get_meta(video_id) or {}
            meta = {
                "id": video_id,
                "url": self.source.watch_url(video_id),
                **info,
                "created_at": previous.get("created_at", time.time()),
                "folder": previous.get("folder", ""),
                "local_video": self.store.video_path(video_id).is_file(),
                "video_download": "",
                "video_error": "",
                "status": "queued",
                "stage": "queued",
                "progress": 0,
                "error": "",
            }
            self.store.save_meta(meta)
            self._active.add(video_id)
            cancelled = self._runs[video_id] = threading.Event()
        self._executor.submit(
            self._run, video_id, tracks, download, cancelled)
        return meta

    def _existing(self, video_id):
        """Return the metadata of a video that needs no new run.

        The caller holds the lock.
        """
        meta = self.store.get_meta(video_id)
        if meta is not None and (
                meta["status"] == "ready" or video_id in self._active):
            return meta
        return None

    def download_video(self, video_id):
        """Start downloading the video of a finished video.

        The analysis is not run again. ``video_download`` in the metadata
        tells how the download goes.
        """
        with self._lock:
            meta = self.store.get_meta(video_id)
            if meta is None or meta["status"] != "ready":
                raise errors.PipelineError("影片還沒有處理完成。")
            if meta.get("local_video") or video_id in self._active:
                return meta
            self._active.add(video_id)
            meta = self.store.update_meta(
                video_id, video_download="running", video_error="",
                video_progress=0)
        self._downloads.submit(self._run_download, video_id)
        return meta

    def _run_download(self, video_id):
        update = functools.partial(self.store.update_meta, video_id)
        try:
            self._save_video(
                video_id, lambda fraction: update(video_progress=fraction))
            update(local_video=True, video_download="")
        except errors.PipelineError as exc:
            update(video_download="failed", video_error=str(exc))
        except Exception as exc:
            _LOG.exception("downloading %s failed", video_id)
            update(video_download="failed", video_error=f"下載失敗：{exc}")
        finally:
            with self._lock:
                self._active.discard(video_id)

    def _save_video(self, video_id, on_progress):
        """Download into the work directory, then move the whole file."""
        last = -1

        def throttled(fraction):
            nonlocal last
            if fraction - last >= 0.02:
                last = fraction
                on_progress(fraction)

        path = self.source.download_video(
            video_id, self.store.work_dir(video_id), throttled)
        os.replace(path, self.store.video_path(video_id))

    def _run(self, video_id, tracks, download, cancelled):
        update = functools.partial(self._update_run, video_id, cancelled)
        try:
            try:
                self._process(video_id, tracks, download, update)
            except errors.PipelineError as exc:
                update(status="failed", error=str(exc))
            except _Cancelled:
                raise
            except Exception as exc:
                _LOG.exception("processing %s failed", video_id)
                update(status="failed", error=f"處理失敗：{exc}")
        except _Cancelled:
            _LOG.info("%s was cancelled", video_id)
        finally:
            with self._lock:
                if self._runs.get(video_id) is cancelled:
                    del self._runs[video_id]
                    self._active.discard(video_id)
                elif video_id not in self._active:
                    # The step that was running may have written files.
                    self.store.delete(video_id)

    def _update_run(self, video_id, cancelled, **fields):
        """Update the metadata, or stop the analysis if it is cancelled.

        The video may be queued again already, and a cancelled run must
        not write to that new entry.
        """
        with self._lock:
            if cancelled.is_set():
                raise _Cancelled
            return self.store.update_meta(video_id, **fields)

    def _process(self, video_id, tracks, download, update):
        update(status="processing")
        work_dir = self.store.work_dir(video_id)
        title = self.store.get_meta(video_id)["title"]

        if download and not self.store.video_path(video_id).is_file():
            update(stage="video", progress=0)
            self._save_video(
                video_id, lambda fraction: update(progress=fraction))
            update(local_video=True)
        segments, transcript_source = self._transcript(
            video_id, tracks["subtitle_lang"], work_dir, update)
        update(transcript_source=transcript_source)

        def on_progress(done, total):
            update(progress=done / total)

        if transcript_source == "whisper":
            screen = self._screen(video_id, work_dir, update)
            captions = self._captions(video_id, tracks, work_dir)
            system = proofread.SYSTEM
            if screen_module.is_dialogue(screen, segments):
                captions["whisper"] = segments
                segments = screen_module.fill_gaps(screen, segments)
                system = proofread.SCREEN_SYSTEM
                update(transcript_source="screen")
            elif screen:
                captions["screen"] = screen
            update(stage="proofread", progress=0)
            segments = proofread.proofread(
                title, segments, self._runner,
                work_dir / "proofread", captions, on_progress=on_progress,
                workers=self._settings.claude_workers, system=system)

        update(stage="analyze", progress=0)
        content = analysis.analyze(
            title, segments, self._runner, work_dir / "chunks",
            on_progress=on_progress, workers=self._settings.claude_workers)
        self.store.save_content(video_id, content)
        self._save_scenes(video_id, title, content["segments"], work_dir)
        update(
            status="ready", stage="done", progress=1,
            counts={key: len(value) for key, value in content.items()})
        self.publish(video_id, f"Add the analysis of {title}")

    def _save_scenes(self, video_id, title, segments, work_dir):
        """Store the scenes, which a video can also do without."""
        try:
            scenes = scenes_module.classify(
                title, segments, self._runner, work_dir / "scenes",
                workers=self._settings.claude_workers)
        except Exception as exc:
            _LOG.warning("no scenes of %s: %s", video_id, exc)
            return
        self.store.save_scenes(video_id, scenes)

    def _screen(self, video_id, work_dir, update):
        """Return the subtitles in the picture of a video.

        They only help, so a picture that cannot be read gives none.
        """
        saved_path = work_dir / "screen.json"
        saved = store_module.read_json(saved_path)
        if saved is not None:
            return saved
        if self._screen_reader is None:
            return []

        update(stage="screen", progress=0)
        last = 0

        def on_progress(fraction):
            nonlocal last
            if fraction - last >= 0.02:
                last = fraction
                update(progress=fraction)

        video_path = self.store.video_path(video_id)
        picture_path = None
        try:
            if not video_path.is_file():
                video_path = picture_path = self.source.download_picture(
                    video_id, work_dir)
            screen = transcript.clean(
                self._screen_reader(video_path, on_progress))
        except _Cancelled:
            raise
        except Exception as exc:
            _LOG.warning("no text in the picture of %s: %s", video_id, exc)
            return []
        finally:
            if picture_path is not None:
                picture_path.unlink(missing_ok=True)
        store_module.write_json(saved_path, screen)
        return screen

    def _captions(self, video_id, tracks, work_dir):
        """Return the caption tracks to proofread against.

        They only help, so a track that cannot be fetched is left out.
        """
        saved_path = work_dir / "captions.json"
        captions = store_module.read_json(saved_path) or {}
        for name in ("auto", "reference"):
            lang = tracks[f"{name}_lang"]
            if lang is None or name in captions:
                continue
            try:
                document = self.source.download_subtitles(
                    video_id, lang, work_dir, automatic=name == "auto")
            except errors.PipelineError as exc:
                _LOG.warning("no %s captions of %s: %s", name, video_id, exc)
                continue
            captions[name] = transcript.clean(
                transcript.parse_json3(document))
        store_module.write_json(saved_path, captions)
        return captions

    def _transcript(self, video_id, subtitle_lang, work_dir, update):
        # Transcription is the slow step, so a retry reuses its result.
        saved_path = work_dir / "transcript.json"
        saved = store_module.read_json(saved_path)
        if saved is not None:
            return saved["segments"], saved["source"]

        if subtitle_lang is not None:
            update(stage="subtitles")
            document = self.source.download_subtitles(
                video_id, subtitle_lang, work_dir)
            raw = transcript.parse_json3(document)
            source = "youtube"
        else:
            video_path = self.store.video_path(video_id)
            if video_path.is_file():
                audio_path = video_path
            else:
                update(stage="audio")
                audio_path = self.source.download_audio(video_id, work_dir)
            update(stage="transcribe")
            raw = self._transcriber(audio_path, self._settings.whisper_model)
            if audio_path != video_path:
                audio_path.unlink(missing_ok=True)
            source = "whisper"

        segments = transcript.clean(raw)
        if not segments:
            raise errors.PipelineError("這部影片沒有可辨識的韓語內容。")
        store_module.write_json(
            saved_path, {"segments": segments, "source": source})
        return segments, source

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
