import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { candidates } from '../lib/folders'
import type { VideoMeta } from '../types/video'
import Icon from './Icon'

interface Props {
  /** The folder that gets the videos, or '' to make a new one. */
  folder: string
  videos: VideoMeta[]
  /** The video that is checked from the start. */
  first?: string
  onSave: (folder: string, videos: VideoMeta[]) => Promise<void>
  onClose: () => void
}

/** Put several videos in a folder at once. */
export default function FolderDialog({
  folder,
  videos,
  first,
  onSave,
  onClose,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(folder)
  const [picked, setPicked] = useState<ReadonlySet<string>>(
    new Set(first ? [first] : []),
  )
  const [saving, setSaving] = useState(false)
  const choices = candidates(videos, folder, first)

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  function toggle(id: string) {
    const next = new Set(picked)
    if (!next.delete(id)) {
      next.add(id)
    }
    setPicked(next)
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    await onSave(
      name.trim().replace(/\s+/g, ' '),
      choices.filter((video) => picked.has(video.id)),
    )
    onClose()
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="folder-dialog-title"
      className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-3xl bg-card text-ink backdrop:bg-black/50"
      onClose={onClose}
    >
      <form
        onSubmit={(event) => void handleSubmit(event)}
        className="flex max-h-[85dvh] flex-col gap-3 p-5"
      >
        <div className="flex items-center">
          <h2
            id="folder-dialog-title"
            className="min-w-0 flex-1 truncate text-lg font-bold"
          >
            {folder ? `加入「${folder}」` : '新資料夾'}
          </h2>
          <button
            type="button"
            aria-label="關閉"
            className="grid h-11 w-11 place-items-center rounded-xl text-muted hover:bg-accent-soft"
            onClick={() => dialog.current?.close()}
          >
            <Icon name="close" />
          </button>
        </div>
        {!folder && (
          <input
            type="text"
            value={name}
            maxLength={40}
            onChange={(event) => setName(event.target.value)}
            placeholder="例如：aespa、慢速韓語"
            aria-label="資料夾名稱"
            className="min-h-12 shrink-0 rounded-xl bg-accent-soft px-3 text-base"
          />
        )}
        <p className="text-sm text-muted">
          勾選要放進去的影片。一部影片只會在一個資料夾裡。
        </p>
        <ul className="-mx-2 min-h-0 flex-1 overflow-y-auto">
          {choices.map((video) => (
            <li key={video.id}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-accent-soft">
                <input
                  type="checkbox"
                  checked={picked.has(video.id)}
                  className="h-5 w-5 shrink-0 accent-fill"
                  onChange={() => toggle(video.id)}
                />
                <span className="min-w-0 text-sm">
                  <span lang="ko" className="line-clamp-2">
                    {video.title || video.url}
                  </span>
                  <span className="block truncate text-xs text-muted">
                    {video.channel}
                    {video.folder && `・目前在「${video.folder}」`}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <button
          type="submit"
          disabled={saving || !name.trim() || picked.size === 0}
          className="min-h-12 shrink-0 rounded-xl bg-fill px-5 font-semibold text-white disabled:opacity-45"
        >
          {saving
            ? '移動中…'
            : picked.size > 0
              ? `放入 ${picked.size} 部影片`
              : '先勾選影片'}
        </button>
      </form>
    </dialog>
  )
}
