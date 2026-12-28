import Icon from './Icon'

interface Props {
  starred: boolean
  onChange: (starred: boolean) => void
}

/** Keeps a sentence in the list of hard sentences. */
export default function StarButton({ starred, onChange }: Props) {
  return (
    <button
      type="button"
      aria-label="加入難句"
      aria-pressed={starred}
      title={starred ? '從難句移除' : '加入難句，之後可以只聽這些句子，也會收在「星號卡片」'}
      className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${
        starred
          ? 'bg-accent-soft text-accent [&_path]:fill-current'
          : 'text-muted hover:bg-accent-soft hover:text-accent'
      }`}
      onClick={() => onChange(!starred)}
    >
      <Icon name="star" />
    </button>
  )
}
