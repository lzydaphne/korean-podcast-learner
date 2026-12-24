import { useStoredSet } from '../hooks/useStoredSet'
import Icon from './Icon'

interface Props {
  /** The set that keeps the stars: STARRED_WORDS or STARRED_GRAMMAR. */
  list: string
  id: string
}

/** Stars a word or grammar card, in every video that has it. */
export default function CardStar({ list, id }: Props) {
  const [stars, setStar] = useStoredSet(list)
  const starred = stars.has(id)
  return (
    <button
      type="button"
      aria-label="加上星號"
      aria-pressed={starred}
      title={starred ? '拿掉星號' : '加上星號，之後在「星號卡片」一起看'}
      className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${
        starred
          ? 'bg-accent-soft text-accent [&_path]:fill-current'
          : 'text-muted hover:bg-accent-soft hover:text-accent'
      }`}
      onClick={() => setStar(id, !starred)}
    >
      <Icon name="star" />
    </button>
  )
}
