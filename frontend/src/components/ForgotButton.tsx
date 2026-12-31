import { useEffect, useMemo, useRef, useState } from 'react'
import { useStoredSet } from '../hooks/useStoredSet'
import { countForgotten, noteForgotten } from '../lib/forgotten'

const NOTE_MS = 5000

interface Props {
  /** FORGOTTEN_WORDS or FORGOTTEN_GRAMMAR. */
  list: string
  id: string
}

/** Counts how often a word or pattern was met again and had been forgotten. */
export default function ForgotButton({ list, id }: Props) {
  const [items] = useStoredSet(list)
  const count = useMemo(() => countForgotten(items).get(id) ?? 0, [items, id])
  const [undo, setUndo] = useState<(() => void) | null>(null)
  const timer = useRef(0)

  useEffect(() => () => clearTimeout(timer.current), [])

  function note() {
    const takeBack = noteForgotten(list, id)
    setUndo(() => takeBack)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setUndo(null), NOTE_MS)
  }

  return (
    <span className="relative inline-flex shrink-0">
      <button
        type="button"
        aria-label={count > 0 ? `又忘了，已經忘了 ${count} 次` : '又忘了'}
        title="看到它又想不起來時按一下，累積次數"
        className={`inline-flex h-9 items-center rounded-full px-3 text-xs font-semibold whitespace-nowrap tabular-nums ${
          count > 0
            ? 'bg-accent-soft text-accent'
            : 'bg-paper text-muted hover:text-accent'
        }`}
        onClick={note}
      >
        {count > 0 ? `忘了 ${count} 次` : '又忘了'}
      </button>
      {undo && (
        <span
          role="status"
          className="absolute top-full right-0 z-20 mt-1 flex w-max items-center gap-1 rounded-lg bg-ink pl-3 text-xs text-paper shadow-lg"
        >
          第 {count} 次
          <button
            type="button"
            className="min-h-9 px-3 font-semibold underline"
            onClick={() => {
              undo()
              setUndo(null)
            }}
          >
            復原
          </button>
        </span>
      )}
    </span>
  )
}
