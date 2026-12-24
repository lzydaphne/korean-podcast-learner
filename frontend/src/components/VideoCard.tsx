import { Link } from 'react-router-dom'
import { loadPosition } from '../lib/position'
import { READ_ONLY } from '../lib/site'
import { isActive, stageLabel } from '../lib/stages'
import { formatTime } from '../lib/subtitles'
import type { VideoMeta } from '../types/video'
import Icon from './Icon'

const NEW_FOLDER = '\n'

interface Props {
  video: VideoMeta
  folders: string[]
  onMove: (video: VideoMeta, folder: string) => void
  onDelete: (video: VideoMeta) => void
  onRetry: (video: VideoMeta) => void
  /** The card is picked up, or let go with null. */
  onDrag: (video: VideoMeta | null) => void
}

export default function VideoCard({
  video,
  folders,
  onMove,
  onDelete,
  onRetry,
  onDrag,
}: Props) {
  const title = video.title || video.url
  const position = loadPosition(video.id, video.duration)

  function pickFolder(value: string) {
    if (value !== NEW_FOLDER) {
      onMove(video, value)
      return
    }
    const name = window.prompt('新資料夾的名稱')?.trim()
    if (name) {
      onMove(video, name)
    }
  }

  return (
    <li
      draggable={!READ_ONLY}
      className={`flex min-w-0 gap-3 rounded-2xl bg-card p-3 sm:flex-col ${
        READ_ONLY ? '' : 'cursor-grab'
      }`}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', title)
        onDrag(video)
      }}
      onDragEnd={() => onDrag(null)}
    >
      <Link
        to={`/v/${video.id}`}
        draggable={READ_ONLY}
        tabIndex={-1}
        aria-hidden="true"
        className="relative block aspect-video w-32 shrink-0 self-start overflow-hidden rounded-xl bg-accent-soft sm:w-full"
      >
        {video.thumbnail && (
          <img
            src={video.thumbnail}
            alt=""
            loading="lazy"
            draggable={READ_ONLY}
            className="h-full w-full object-cover"
          />
        )}
        {video.duration > 0 && (
          <span className="absolute right-1.5 bottom-2 rounded-md bg-black/75 px-1.5 text-xs text-white tabular-nums">
            {formatTime(video.duration)}
          </span>
        )}
        {position > 0 && (
          <span
            className="absolute bottom-0 left-0 h-1 bg-sun"
            style={{ width: `${(position / video.duration) * 100}%` }}
          />
        )}
      </Link>

      <div className="flex min-w-0 flex-1 flex-col">
        <Link
          to={`/v/${video.id}`}
          draggable={READ_ONLY}
          lang="ko"
          className="line-clamp-2 leading-snug font-semibold hover:text-accent"
        >
          {title}
        </Link>
        <p lang="ko" className="mt-0.5 truncate text-sm text-muted">
          {video.channel}
        </p>
        {video.counts && video.status === 'ready' && (
          <p className="mt-1 text-xs text-muted">
            單字 {video.counts.vocabulary}・文法 {video.counts.grammar}
          </p>
        )}

        {video.status === 'ready' && (
          <div className="mt-auto flex flex-wrap gap-2 pt-3 text-sm font-semibold">
            <Link
              to={`/v/${video.id}/study`}
              draggable={READ_ONLY}
              className="inline-flex min-h-10 items-center rounded-xl bg-fill px-3.5 text-white hover:opacity-90"
            >
              先學習
            </Link>
            <Link
              to={`/v/${video.id}/watch`}
              draggable={READ_ONLY}
              className="inline-flex min-h-10 items-center rounded-xl bg-accent-soft px-3.5 text-accent hover:bg-line"
            >
              邊看邊學
            </Link>
          </div>
        )}
        {isActive(video) && (
          <p className="mt-3 flex items-center gap-2 text-sm text-muted">
            <span className="h-2 w-2 animate-pulse rounded-full bg-sun" />
            {stageLabel(video)}
          </p>
        )}
        {video.status === 'failed' && (
          <div className="mt-3 flex items-center gap-3 text-sm">
            <span className="font-semibold text-danger" title={video.error}>
              處理失敗
            </span>
            <button
              type="button"
              className="min-h-10 rounded-xl bg-accent-soft px-3.5 font-semibold text-accent hover:bg-line"
              onClick={() => onRetry(video)}
            >
              重試
            </button>
          </div>
        )}

        {!READ_ONLY && (
          <div className="mt-2 flex items-center gap-2 text-sm text-muted">
            <label className="flex min-w-0 items-center gap-1 hover:text-accent">
              <Icon name="folder" className="h-4 w-4" />
              <select
                aria-label="資料夾"
                value={video.folder ?? ''}
                className="min-h-10 max-w-40 min-w-0 truncate bg-transparent"
                onChange={(event) => pickFolder(event.target.value)}
              >
                <option value="">未分類</option>
                {folders.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
                <option value={NEW_FOLDER}>＋ 新資料夾…</option>
              </select>
            </label>
            {!isActive(video) && (
              <button
                type="button"
                className="ml-auto min-h-10 px-1 hover:text-danger"
                onClick={() => onDelete(video)}
              >
                刪除
              </button>
            )}
          </div>
        )}
      </div>
    </li>
  )
}
