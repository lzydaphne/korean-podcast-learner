"""Keep this copy of the app current with its GitHub branch."""

import logging
import threading

from podcast_learner import errors

_LOG = logging.getLogger(__name__)
_SECONDS = 300


class Updater:
    """Pull in the background while no video is being processed."""

    def __init__(self, pipeline):
        self._pipeline = pipeline
        self._stopped = threading.Event()
        self._error = ""

    def start(self):
        self._stopped.clear()
        threading.Thread(target=self._loop, daemon=True).start()

    def stop(self):
        self._stopped.set()

    def _loop(self):
        while not self._stopped.is_set():
            self.check()
            self._stopped.wait(_SECONDS)

    def status(self):
        """Return what the UI shows about the last update."""
        return {"error": self._error}

    def check(self):
        """Pull once. A failure is kept for the UI and tried again later."""
        try:
            if self._pipeline.update():
                _LOG.info("pulled the new commits from GitHub")
            self._error = ""
        except errors.PipelineError as exc:
            self._error = str(exc)
        except Exception as exc:
            _LOG.exception("the automatic update failed")
            self._error = f"自動更新失敗：{exc}"
        return self.status()

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
