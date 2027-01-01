import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate, useParams } from 'react-router-dom'
import HaruLink from '../components/HaruLink'
import Icon from '../components/Icon'
import { ElsewhereContext, useOtherVideos } from '../hooks/useCards'
import { deleteVideo, getVideo, pullVideo, submitVideo } from '../lib/api'
import { READ_ONLY } from '../lib/site'
import {
  deleteQuestion,
  hasProgress,
  isActive,
  stageLabel,
} from '../lib/stages'
import type { ReadyVideo, Video } from '../types/video'

const POLL_MS = 2000
const NOTE_MS = 5000

function isReady(video: Video): video is ReadyVideo {
  return (
    video.status === 'ready' &&
    !!video.segments &&
    !!video.vocabulary &&
    !!video.grammar
  )
}

/** Take the analysis of this video from GitHub, made on another computer. */
function PullButton({ id, onUpdated }: { id: string; onUpdated: () => void }) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; failed: boolean }>()
  const timer = useRef(0)

  useEffect(() => () => clearTimeout(timer.current), [])

  async function pull() {
    setBusy(true)
    let next
    try {
      const { updated } = await pullVideo(id)
      if (updated) {
        onUpdated()
      }
      next = {
        text: updated ? '已更新為 GitHub 上的版本' : '已經是最新版本',
        failed: false,
      }
    } catch (reason) {
      next = { text: (reason as Error).message, failed: true }
    }
    setBusy(false)
    setNote(next)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setNote(undefined), NOTE_MS)
  }

  return (
    <span className="relative inline-flex shrink-0">
      <button
        type="button"
        disabled={busy}
        title="從 GitHub 取得這部影片最新的分析"
        className="min-h-11 rounded-xl px-3 text-sm font-semibold text-accent transition-colors hover:bg-accent-soft disabled:opacity-60"
        onClick={() => void pull()}
      >
        {busy ? '更新中…' : '⟳ 從 GitHub 更新'}
      </button>
      {note && (
        <span
          role="status"
          className={`absolute top-full right-0 z-20 mt-1 w-max max-w-64 rounded-lg px-2 py-1 text-xs shadow-lg ${
            note.failed ? 'bg-red-700 text-white' : 'bg-ink text-paper'
          }`}
        >
          {note.text}
        </span>
      )}
    </span>
  )
}

function Progress({
  video,
  onCancel,
}: {
  video: Video
  onCancel: () => void
}) {
  const known = hasProgress(video)
  return (
    <div className="mx-auto mt-16 max-w-md text-center">
      <p className="text-lg font-semibold">正在準備這部影片</p>
      <p className="mt-2 text-muted">{stageLabel(video)}</p>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-line">
        <div
          className={`h-full rounded-full bg-sun transition-all duration-500 ${
            known ? '' : 'w-1/3 animate-pulse'
          }`}
          style={known ? { width: `${video.progress * 100}%` } : undefined}
        />
      </div>
      <p className="mt-4 text-sm text-muted">
        沒有韓文字幕的影片需要先在本機做語音辨識，會花比較久的時間。
        可以先離開這個頁面，處理會在背景繼續。
      </p>
      {!READ_ONLY && (
        <button
          type="button"
          className="mt-4 min-h-11 rounded-xl px-4 text-sm font-semibold text-danger hover:bg-accent-soft"
          onClick={onCancel}
        >
          取消分析
        </button>
      )}
    </div>
  )
}

const TAB_CLASS = ({ isActive: active }: { isActive: boolean }) =>
  `inline-flex min-h-10 items-center rounded-lg px-3 text-sm font-semibold transition-colors sm:px-4 ${
    active ? 'bg-fill text-white' : 'text-muted hover:text-ink'
  }`

/** A link to another video starts it anew, with nothing of the last one. */
export default function VideoLayout() {
  const { id = '' } = useParams()
  return <VideoFrame key={id} id={id} />
}

function VideoFrame({ id }: { id: string }) {
  const navigate = useNavigate()
  const [video, setVideo] = useState<Video | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const elsewhere = useOtherVideos(id, !!video && isReady(video))

  useEffect(() => {
    let cancelled = false
    let timer: number | undefined

    async function load() {
      try {
        const loaded = await getVideo(id)
        if (cancelled) {
          return
        }
        setVideo(loaded)
        setError('')
        if (isActive(loaded)) {
          timer = window.setTimeout(load, POLL_MS)
        }
      } catch (reason) {
        if (!cancelled) {
          setError((reason as Error).message)
        }
      }
    }

    void load()
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [id, attempt])

  async function cancel() {
    if (!video || !window.confirm(deleteQuestion(video))) {
      return
    }
    try {
      await deleteVideo(video.id)
      navigate('/')
    } catch (reason) {
      setError((reason as Error).message)
    }
  }

  async function retry() {
    if (!video) {
      return
    }
    try {
      await submitVideo(video.url)
      setAttempt((count) => count + 1)
    } catch (reason) {
      setError((reason as Error).message)
    }
  }

  return (
    <div className="mx-auto max-w-[160rem] px-4 py-3 sm:py-4">
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 sm:gap-x-3">
        <Link
          to="/"
          aria-label="我的影片"
          className="-ml-2 grid h-11 w-11 shrink-0 place-items-center rounded-xl text-accent hover:bg-accent-soft"
        >
          <Icon name="back" className="h-6 w-6" />
        </Link>
        <HaruLink compact />
        {/* On a phone the title takes its own row under the navigation. */}
        <h1
          lang="ko"
          className="order-last min-w-0 basis-full truncate text-lg font-bold sm:order-none sm:flex-1 sm:basis-0"
        >
          {video?.title}
        </h1>
        {!READ_ONLY && video && isReady(video) && (
          <PullButton
            id={video.id}
            onUpdated={() => setAttempt((count) => count + 1)}
          />
        )}
        {video && isReady(video) && (
          <nav className="ml-auto flex gap-1 rounded-xl bg-card p-1 sm:ml-0">
            <NavLink
              to="study"
              state={{ restore: true }}
              className={TAB_CLASS}
            >
              先學習
            </NavLink>
            <NavLink to="watch" className={TAB_CLASS}>
              邊看邊學
            </NavLink>
          </nav>
        )}
      </header>

      {error && (
        <p role="alert" className="mt-8 text-center text-danger">
          {error}
        </p>
      )}
      {!video && !error && (
        <p className="mt-16 text-center text-muted">載入中…</p>
      )}
      {video && isActive(video) && (
        <Progress video={video} onCancel={() => void cancel()} />
      )}
      {video?.status === 'failed' && (
        <div className="mx-auto mt-16 max-w-md text-center">
          <p className="text-lg font-semibold">處理失敗</p>
          <p className="mt-2 text-sm break-words text-muted">{video.error}</p>
          <button
            type="button"
            className="mt-4 min-h-12 rounded-xl bg-fill px-6 font-semibold text-white"
            onClick={retry}
          >
            重試
          </button>
        </div>
      )}
      {video && isReady(video) && (
        <ElsewhereContext value={elsewhere}>
          <Outlet context={video} />
        </ElsewhereContext>
      )}
    </div>
  )
}
