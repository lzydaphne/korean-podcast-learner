import { HARU_URL } from '../lib/site'

export default function HaruLink({ compact = false }: { compact?: boolean }) {
  return (
    <a
      href={HARU_URL}
      aria-label="Haru 複習"
      className={`shrink-0 text-sm text-muted transition-colors hover:text-accent ${
        compact
          ? ''
          : 'rounded-full border border-line px-3 py-1.5 hover:border-accent'
      }`}
    >
      {compact ? 'Haru →' : 'Haru 複習 →'}
    </a>
  )
}
