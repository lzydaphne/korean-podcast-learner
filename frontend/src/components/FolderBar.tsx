import type { FolderFilter } from '../lib/folders'

interface Props {
  total: number
  unfiled: number
  folders: { name: string; count: number }[]
  selected: FolderFilter
  onSelect: (filter: FolderFilter) => void
}

/** One chip for each folder. It scrolls sideways when it is long. */
export default function FolderBar({
  total,
  unfiled,
  folders,
  selected,
  onSelect,
}: Props) {
  const chips: { value: FolderFilter; label: string; count: number }[] = [
    { value: null, label: '全部', count: total },
    ...folders.map(({ name, count }) => ({ value: name, label: name, count })),
    ...(unfiled > 0 ? [{ value: '', label: '未分類', count: unfiled }] : []),
  ]
  return (
    <div
      role="group"
      aria-label="資料夾"
      className="scroll-row -mx-4 flex gap-2 overflow-x-auto px-4 py-1"
    >
      {chips.map(({ value, label, count }) => (
        <button
          key={value ?? '*'}
          type="button"
          aria-pressed={selected === value}
          className={`min-h-11 max-w-60 shrink-0 truncate rounded-full px-4 text-sm transition-colors ${
            selected === value
              ? 'bg-fill font-semibold text-white'
              : 'bg-card text-ink hover:bg-accent-soft'
          }`}
          onClick={() => onSelect(value)}
        >
          {label} <span className="tabular-nums opacity-75">{count}</span>
        </button>
      ))}
    </div>
  )
}
