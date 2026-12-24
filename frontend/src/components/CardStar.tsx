import { useStoredSet } from '../hooks/useStoredSet'
import Icon from './Icon'

interface Props {
  /** The set that keeps the stars: STARRED_WORDS or STARRED_GRAMMAR. */
  list: string
  id: string
  /** Writes 星號 beside the star. */
  label?: boolean
}

/** Stars a word or grammar card, in every video that has it. */
export default function CardStar({ list, id, label = false }: Props) {
  const [stars, setStar] = useStoredSet(list)
  const starred = stars.has(id)
  return (
    <button
      type="button"
      aria-label="加上星號"
      aria-pressed={starred}
      title={starred ? '拿掉星號' : '加上星號，之後在「星號卡片」一起看'}
      className={`inline-flex h-9 shrink-0 items-center justify-center gap-1 rounded-full text-xs font-semibold ${
        label ? 'pr-3 pl-2' : 'w-9'
      } ${
        starred
          ? 'bg-accent-soft text-accent [&_path]:fill-current'
          : `text-muted hover:bg-accent-soft hover:text-accent ${label ? 'bg-paper' : ''}`
      }`}
      onClick={() => setStar(id, !starred)}
    >
      <Icon name="star" />
      {label && '星號'}
    </button>
  )
}
