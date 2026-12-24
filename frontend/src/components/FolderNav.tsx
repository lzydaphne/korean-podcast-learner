import { useState } from 'react'
import type { DragEvent } from 'react'
import type { FolderFilter } from '../lib/folders'
import Icon from './Icon'

interface Props {
  total: number
  unfiled: number
  folders: { name: string; count: number }[]
  selected: FolderFilter
  onSelect: (filter: FolderFilter) => void
  /** Missing where folders cannot change. */
  onCreate?: () => void
  /** The folder of the video that is being dragged, or null. */
  dragged: FolderFilter
  /** A video was dropped on a folder, or on 新資料夾 (null). */
  onDrop: (folder: FolderFilter) => void
}

const ITEM =
  'flex min-h-11 max-w-60 shrink-0 items-center gap-2 rounded-full px-4 text-sm transition-colors lg:w-full lg:max-w-none lg:rounded-xl lg:px-3'

/** The folders: a sidebar on a wide screen, a row of chips on a phone. */
export default function FolderNav({
  total,
  unfiled,
  folders,
  selected,
  onSelect,
  onCreate,
  dragged,
  onDrop,
}: Props) {
  const [over, setOver] = useState<string | null>(null)
  const dragging = dragged !== null
  const items: { value: FolderFilter; label: string; count: number }[] = [
    { value: null, label: '全部', count: total },
    ...folders.map(({ name, count }) => ({ value: name, label: name, count })),
    ...(unfiled > 0 || dragging
      ? [{ value: '', label: '未分類', count: unfiled }]
      : []),
  ]

  /** What makes a button take a dragged video. */
  function target(key: string, folder: FolderFilter) {
    if (!dragging || folder === dragged) {
      return {}
    }
    return {
      onDragOver: (event: DragEvent) => {
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
        setOver(key)
      },
      onDragLeave: () => setOver(null),
      onDrop: (event: DragEvent) => {
        event.preventDefault()
        setOver(null)
        onDrop(folder)
      },
    }
  }

  function targetStyle(key: string, accepts: boolean) {
    if (!dragging) {
      return ''
    }
    if (!accepts) {
      return 'opacity-45'
    }
    // The children must not take the events of the button.
    return `*:pointer-events-none outline-2 -outline-offset-2 ${
      over === key ? 'outline-sun' : 'outline-dashed outline-line'
    }`
  }

  return (
    <div
      role="group"
      aria-label="資料夾"
      className="scroll-row -mx-4 flex gap-2 overflow-x-auto px-4 py-1 lg:mx-0 lg:max-h-[calc(100dvh-4rem)] lg:flex-col lg:gap-1 lg:overflow-x-hidden lg:overflow-y-auto lg:rounded-2xl lg:bg-card lg:p-2"
    >
      <p className="hidden px-3 pt-2 pb-1 text-sm font-semibold text-muted lg:block">
        資料夾
      </p>
      {items.map(({ value, label, count }) => (
        <button
          key={value ?? '*'}
          type="button"
          {...(value === null ? {} : target(`/${value}`, value))}
          title={label}
          aria-pressed={selected === value}
          className={`${ITEM} ${
            selected === value
              ? 'bg-fill font-semibold text-white'
              : 'bg-card text-ink hover:bg-accent-soft'
          } ${targetStyle(`/${value}`, value !== null && value !== dragged)}`}
          onClick={() => onSelect(value)}
        >
          <Icon name="folder" className="hidden h-4 w-4 lg:block" />
          <span className="min-w-0 truncate">{label}</span>{' '}
          <span className="tabular-nums opacity-75 lg:ml-auto">{count}</span>
        </button>
      ))}
      {onCreate && (
        <button
          type="button"
          {...target('+', null)}
          className={`${ITEM} font-semibold text-accent hover:bg-accent-soft ${targetStyle('+', true)}`}
          onClick={onCreate}
        >
          ＋ 新資料夾
        </button>
      )}
      {onCreate && (
        <p className="hidden px-3 pt-1 pb-2 text-xs text-muted lg:block">
          把影片拖到資料夾就能分類。
        </p>
      )}
    </div>
  )
}
