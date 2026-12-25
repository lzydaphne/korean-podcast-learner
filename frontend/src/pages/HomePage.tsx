import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import ContinueCard from '../components/ContinueCard'
import FolderDialog from '../components/FolderDialog'
import FolderNav from '../components/FolderNav'
import HaruLink from '../components/HaruLink'
import InboxCard from '../components/InboxCard'
import UpdateNotice from '../components/UpdateNotice'
import VideoCard from '../components/VideoCard'
import {
  deleteVideo,
  isNotEmbeddable,
  listVideos,
  moveVideo,
  renameFolder,
  submitVideo,
  syncVideos,
} from '../lib/api'
import { inFolder, listFolders } from '../lib/folders'
import type { FolderFilter } from '../lib/folders'
import { READ_ONLY } from '../lib/site'
import { deleteQuestion } from '../lib/stages'
import { syncMessage } from '../lib/sync'
import type { VideoMeta } from '../types/video'

const REFRESH_MS = 3000

export default function HomePage() {
  const navigate = useNavigate()
  const [videos, setVideos] = useState<VideoMeta[] | null>(null)
  const [url, setUrl] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  // The submitted video cannot be embedded, so a download is offered.
  const [blocked, setBlocked] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [syncNote, setSyncNote] = useState('')
  // The folder that the dialog fills: '' for a new one, null when closed.
  const [filling, setFilling] = useState<string | null>(null)
  const [dragged, setDragged] = useState<VideoMeta | null>(null)
  // The video dropped on 新資料夾, which the dialog starts with.
  const [first, setFirst] = useState<string>()
  // The folder is in the address, so that going back returns to it.
  const [params, setParams] = useSearchParams()
  const folders = listFolders(videos ?? [])
  const wanted = params.get('folder')
  const known =
    wanted === '' || folders.some((folder) => folder.name === wanted)
  const filter: FolderFilter = known ? wanted : null
  const shown = inFolder(videos ?? [], filter)

  // The hosted copy cannot make the first folder.
  const showFolders = !READ_ONLY || folders.length > 0

  const refresh = useCallback(
    () =>
      listVideos()
        .then(setVideos)
        .catch((reason: Error) => setError(reason.message)),
    [],
  )

  useEffect(() => {
    void refresh()
    if (READ_ONLY) {
      return
    }
    const timer = window.setInterval(refresh, REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [refresh])

  async function submit(download: boolean) {
    if (!url.trim()) {
      return
    }
    setSubmitting(true)
    setError('')
    setBlocked(false)
    try {
      const video = await submitVideo(url, download)
      navigate(`/v/${video.id}`)
    } catch (reason) {
      setError((reason as Error).message)
      setBlocked(isNotEmbeddable(reason))
      setSubmitting(false)
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    void submit(false)
  }

  async function handleDelete(video: VideoMeta) {
    if (!window.confirm(deleteQuestion(video))) {
      return
    }
    try {
      await deleteVideo(video.id)
      setError('')
    } catch (reason) {
      setError((reason as Error).message)
    }
    void refresh()
  }

  async function handleSync() {
    setSyncing(true)
    setSyncNote('')
    try {
      setSyncNote(syncMessage(await syncVideos()))
      setError('')
    } catch (reason) {
      setError((reason as Error).message)
    }
    setSyncing(false)
    void refresh()
  }

  function selectFolder(next: FolderFilter) {
    setParams(next === null ? {} : { folder: next }, { replace: true })
  }

  async function handleMove(video: VideoMeta, folder: string) {
    try {
      await moveVideo(video.id, folder)
      setError('')
    } catch (reason) {
      setError((reason as Error).message)
    }
    void refresh()
  }

  function openDialog(folder: string, videoId?: string) {
    setFirst(videoId)
    setFilling(folder)
  }

  function handleDrop(folder: FolderFilter) {
    if (dragged && folder === null) {
      openDialog('', dragged.id)
    } else if (dragged && folder !== null) {
      void handleMove(dragged, folder)
    }
    // A card that leaves the list never reports the end of its drag.
    setDragged(null)
  }

  async function fillFolder(folder: string, chosen: VideoMeta[]) {
    try {
      for (const video of chosen) {
        await moveVideo(video.id, folder)
      }
      setError('')
    } catch (reason) {
      setError((reason as Error).message)
    }
    await refresh()
    selectFolder(folder)
  }

  async function changeFolder(folder: string, name: string) {
    try {
      await renameFolder(folder, name)
      setError('')
      await refresh()
      selectFolder(name || null)
    } catch (reason) {
      setError((reason as Error).message)
      void refresh()
    }
  }

  function handleRename(folder: string) {
    const name = window.prompt('資料夾的新名稱', folder)
    if (name?.trim() && name.trim() !== folder) {
      void changeFolder(folder, name.trim().replace(/\s+/g, ' '))
    }
  }

  function handleDissolve(folder: string) {
    if (
      window.confirm(`移除資料夾「${folder}」？裡面的影片會變成未分類，不會刪除。`)
    ) {
      void changeFolder(folder, '')
    }
  }

  async function handleRetry(video: VideoMeta) {
    try {
      await submitVideo(video.url)
      setError('')
    } catch (reason) {
      setError((reason as Error).message)
    }
    void refresh()
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-5 sm:py-8">
      <header className="flex items-center gap-3">
        <span
          lang="ko"
          aria-hidden="true"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-fill text-xl font-bold text-white"
        >
          한
        </span>
        <h1 className="min-w-0 flex-1 text-lg leading-tight font-bold sm:text-xl">
          韓語 Podcast 學習
        </h1>
        <HaruLink />
      </header>

      <div
        className={
          showFolders
            ? 'lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-6'
            : ''
        }
      >
        <div className="lg:col-start-2">
          {videos !== null && <ContinueCard videos={videos} />}

          {!READ_ONLY && (
            <form
              onSubmit={handleSubmit}
              className="mt-4 flex gap-2 rounded-2xl bg-card p-2"
            >
              <input
                type="text"
                inputMode="url"
                value={url}
                onChange={(event) => {
                  setUrl(event.target.value)
                  setBlocked(false)
                }}
                placeholder="貼上韓語 YouTube 影片的連結"
                aria-label="YouTube 影片連結"
                className="min-w-0 flex-1 rounded-xl bg-transparent px-3"
              />
              <button
                type="submit"
                disabled={submitting || !url.trim()}
                className="min-h-12 shrink-0 rounded-xl bg-fill px-5 font-semibold text-white transition-opacity disabled:opacity-45"
              >
                {submitting ? '送出中…' : '開始分析'}
              </button>
            </form>
          )}
          {!READ_ONLY && <InboxCard onChange={() => void refresh()} />}
          {!READ_ONLY && <UpdateNotice />}
          {error && (
            <p role="alert" className="mt-3 text-sm font-semibold text-danger">
              {error}
            </p>
          )}
          {blocked && (
            <button
              type="button"
              disabled={submitting}
              className="mt-2 min-h-11 rounded-xl bg-accent-soft px-4 text-sm font-semibold text-accent disabled:opacity-45"
              onClick={() => void submit(true)}
            >
              下載影片到本機
            </button>
          )}

        </div>

        {showFolders && (
          <aside
            className={`mt-5 ${dragged ? 'sticky top-0 z-10 bg-paper' : ''} lg:sticky lg:top-5 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:self-start`}
          >
            <FolderNav
              total={videos?.length ?? 0}
              unfiled={inFolder(videos ?? [], '').length}
              folders={folders}
              selected={filter}
              onSelect={selectFolder}
              onCreate={READ_ONLY ? undefined : () => openDialog('')}
              dragged={dragged && (dragged.folder ?? '')}
              onDrop={handleDrop}
            />
          </aside>
        )}

        <section className="mt-3 lg:col-start-2 lg:mt-7">
          <div className="flex min-h-11 flex-wrap items-center gap-x-3">
            <h2 className="max-w-full min-w-0 truncate text-lg font-bold">
              {filter === null ? '我的影片' : filter || '未分類'}
            </h2>
            <Link
              to="/words"
              className="ml-auto inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-accent hover:bg-accent-soft"
            >
              常見單字 →
            </Link>
            <Link
              to="/stars"
              className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-accent hover:bg-accent-soft"
            >
              星號卡片 →
            </Link>
            {!READ_ONLY && (
              <button
                type="button"
                disabled={syncing}
                title="上傳這台電腦分析好的影片，並下載其他電腦的影片（透過 GitHub）"
                className="min-h-11 rounded-xl px-3 text-sm font-semibold text-accent hover:bg-accent-soft disabled:opacity-45"
                onClick={() => void handleSync()}
              >
                {syncing ? '同步中…' : '⇅ 同步'}
              </button>
            )}
            {syncNote && (
              <p role="status" className="w-full text-sm text-muted">
                {syncNote}
              </p>
            )}
          </div>
          {!READ_ONLY && filter && (
            <div className="flex flex-wrap gap-x-1 text-sm text-muted">
              <button
                type="button"
                className="min-h-11 pr-3 hover:text-accent"
                onClick={() => openDialog(filter)}
              >
                ＋ 加入影片
              </button>
              <button
                type="button"
                className="min-h-11 px-3 hover:text-accent"
                onClick={() => handleRename(filter)}
              >
                重新命名資料夾
              </button>
              <button
                type="button"
                className="min-h-11 px-3 hover:text-danger"
                onClick={() => handleDissolve(filter)}
              >
                移除資料夾
              </button>
            </div>
          )}
          {videos === null && !error && (
            <p className="mt-4 text-muted">載入中…</p>
          )}
          {videos?.length === 0 && (
            <p className="mt-4 rounded-2xl bg-card p-8 text-center text-muted">
              {READ_ONLY
                ? '還沒有影片。'
                : '還沒有影片。貼上第一個連結開始學習吧！'}
            </p>
          )}
          <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
            {shown.map((video) => (
              <VideoCard
                key={video.id}
                video={video}
                folders={folders.map(({ name }) => name)}
                onMove={(item, folder) => void handleMove(item, folder)}
                onDelete={handleDelete}
                onRetry={handleRetry}
                onDrag={setDragged}
              />
            ))}
          </ul>
        </section>
      </div>

      {filling !== null && (
        <FolderDialog
          folder={filling}
          first={first}
          videos={videos ?? []}
          onSave={fillFolder}
          onClose={() => setFilling(null)}
        />
      )}
    </main>
  )
}
