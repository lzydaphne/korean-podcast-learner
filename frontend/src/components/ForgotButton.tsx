import { useEffect, useMemo, useRef, useState } from 'react'
import { useStoredSet } from '../hooks/useStoredSet'
import { countForgotten, noteForgotten } from '../lib/forgotten'

const UNDO_MS = 4000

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
    timer.current = window.setTimeout(() => setUndo(null), UNDO_MS)
  }

  // The undo is a part of the pill, so that it covers nothing. The shorter
  // text makes room for it: the row keeps its lines on a phone.
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full ${
        undo ? 'bg-accent-soft' : ''
      }`}
    >
      <button
        type="button"
        aria-label={count > 0 ? `又忘了，已經忘了 ${count} 次` : '又忘了'}
        title="看到它又想不起來時按一下，累積次數"
        className={`inline-flex h-9 items-center rounded-full text-xs font-semibold whitespace-nowrap tabular-nums ${
          undo ? 'pr-1.5 pl-3' : 'px-3'
        } ${
          count > 0
            ? 'bg-accent-soft text-accent'
            : 'bg-paper text-muted hover:text-accent'
        }`}
        onClick={note}
      >
        {undo ? `${count} 次` : count > 0 ? `忘了 ${count} 次` : '又忘了'}
      </button>
      {undo && (
        <button
          type="button"
          className="h-9 rounded-full pr-3 pl-1.5 text-xs font-semibold text-accent underline"
          onClick={() => {
            clearTimeout(timer.current)
            undo()
            setUndo(null)
          }}
        >
          復原
        </button>
      )}
      <span role="status" className="sr-only">
        {undo && `第 ${count} 次`}
      </span>
    </span>
  )
}
