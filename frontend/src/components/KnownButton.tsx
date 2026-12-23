import { KNOWN_WORDS, useStoredSet } from '../hooks/useStoredSet'
import Icon from './Icon'

interface Props {
  id: string
  /** Called after the word is marked or unmarked. */
  onChange?: (known: boolean) => void
}

/** Marks a word as known, in every video. */
export default function KnownButton({ id, onChange }: Props) {
  const [known, setKnown] = useStoredSet(KNOWN_WORDS)
  const pressed = known.has(id)
  return (
    <button
      type="button"
      aria-pressed={pressed}
      title={pressed ? '取消已會' : '以後在每部影片都當作已會的單字'}
      className={`inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-xs font-semibold whitespace-nowrap ${
        pressed
          ? 'bg-leaf-soft text-leaf'
          : 'bg-paper text-muted hover:text-leaf'
      }`}
      onClick={() => {
        setKnown(id, !pressed)
        onChange?.(!pressed)
      }}
    >
      {pressed && <Icon name="check" className="h-4 w-4" />}
      {pressed ? '已會' : '我會了'}
    </button>
  )
}
