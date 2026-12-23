import { HARU_URL } from '../lib/site'

export default function HaruLink({ compact = false }: { compact?: boolean }) {
  return (
    <a
      href={HARU_URL}
      aria-label="Haru 複習"
      className={`inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-accent ${
        compact
          ? 'px-1 hover:underline'
          : 'rounded-xl bg-accent-soft px-4 hover:bg-line'
      }`}
    >
      {compact ? 'Haru →' : 'Haru 複習 →'}
    </a>
  )
}
