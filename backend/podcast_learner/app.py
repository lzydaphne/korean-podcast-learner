"""FastAPI application. All routes live under ``/api``."""

import contextlib

from fastapi import APIRouter, FastAPI, HTTPException
from fastapi import responses
import pydantic

from podcast_learner import config
from podcast_learner import errors
from podcast_learner import inbox as inbox_module
from podcast_learner import pipeline as pipeline_module
from podcast_learner import store as store_module
from podcast_learner import update


class SubmitRequest(pydantic.BaseModel):
    url: str
    download: bool = False


class InboxRequest(pydantic.BaseModel):
    url: str


class FolderRequest(pydantic.BaseModel):
    folder: str


class RenameRequest(pydantic.BaseModel):
    folder: str
    name: str


def _refusal(exc):
    return responses.JSONResponse(
        status_code=400, content={"detail": str(exc), "code": exc.code})


def create_app(pipeline=None, inbox=None, updater=None):
    """Return the application.

    :param pipeline: A ``pipeline.Pipeline``. The default one stores data
        under the configured data directory.
    :param inbox: An ``inbox.Inbox``. The default one keeps its state
        beside the videos of the pipeline.
    :param updater: An ``update.Updater``. Without one, the app updates
        itself only when it uses the default pipeline.
    """
    if pipeline is None:
        settings = config.load()
        pipeline = pipeline_module.Pipeline(
            store_module.Store(settings.data_dir), settings)
        pipeline.recover()
        if settings.auto_pull:
            updater = update.Updater(pipeline)
    store = pipeline.store
    if inbox is None:
        inbox = inbox_module.Inbox(
            pipeline, store.videos_dir().parent / "inbox.json")
    router = APIRouter(prefix="/api")

    def require_meta(video_id):
        try:
            meta = store.get_meta(video_id)
        except ValueError:
            meta = None
        if meta is None:
            raise HTTPException(status_code=404, detail="找不到這部影片。")
        return meta

    @router.get("/health")
    def health():
        return {"status": "ok"}

    @router.get("/videos")
    def list_videos():
        return store.list_meta()

    @router.post("/videos")
    def submit_video(request: SubmitRequest):
        try:
            return pipeline.submit(request.url, download=request.download)
        except errors.PipelineError as exc:
            return _refusal(exc)

    @router.post("/sync")
    def sync_videos():
        try:
            return pipeline.sync()
        except errors.PipelineError as exc:
            return _refusal(exc)

    @router.get("/update")
    def get_update():
        return updater.status() if updater else {"error": ""}

    @router.get("/inbox")
    def get_inbox():
        return inbox.status()

    @router.put("/inbox")
    def connect_inbox(request: InboxRequest):
        try:
            return inbox.connect(request.url)
        except errors.PipelineError as exc:
            return _refusal(exc)

    @router.delete("/inbox")
    def disconnect_inbox():
        return inbox.disconnect()

    @router.post("/inbox/check")
    def check_inbox():
        return inbox.check()

    @router.get("/videos/{video_id}")
    def get_video(video_id: str):
        meta = require_meta(video_id)
        if meta["status"] == "ready":
            content = store.get_content(video_id)
            if content is not None:
                meta.update(content)
        return meta

    @router.put("/videos/{video_id}/folder")
    def move_video(video_id: str, request: FolderRequest):
        require_meta(video_id)
        try:
            return pipeline.move(video_id, request.folder)
        except errors.PipelineError as exc:
            return _refusal(exc)

    @router.post("/folders/rename")
    def rename_folder(request: RenameRequest):
        try:
            return {"moved": pipeline.rename_folder(
                request.folder, request.name)}
        except errors.PipelineError as exc:
            return _refusal(exc)

    @router.post("/videos/{video_id}/download")
    def download_video(video_id: str):
        require_meta(video_id)
        try:
            return pipeline.download_video(video_id)
        except errors.PipelineError as exc:
            return _refusal(exc)

    @router.post("/videos/{video_id}/pull")
    def pull_video(video_id: str):
        require_meta(video_id)
        try:
            updated = pipeline.pull(video_id)
        except errors.PipelineError as exc:
            return _refusal(exc)
        return {"updated": updated}

    @router.get("/videos/{video_id}/file")
    def video_file(video_id: str):
        require_meta(video_id)
        path = store.video_path(video_id)
        if not path.is_file():
            raise HTTPException(status_code=404, detail="沒有下載的影片檔。")
        return responses.FileResponse(path, media_type="video/mp4")

    @router.delete("/videos/{video_id}", status_code=204)
    def delete_video(video_id: str):
        require_meta(video_id)
        if pipeline.cancel(video_id):
            return
        if pipeline.is_active(video_id):
            raise HTTPException(
                status_code=409, detail="影片正在下載或更新，請等它完成再刪除。")
        pipeline.delete(video_id)

    # Not at import: the tests import this module, and must not start work.
    @contextlib.asynccontextmanager
    async def lifespan(_app):
        inbox.start()
        if updater:
            updater.start()
        yield
        inbox.stop()
        if updater:
            updater.stop()

    app = FastAPI(title="Korean Podcast Learner", lifespan=lifespan)
    app.include_router(router)
    return app


app = create_app()

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
