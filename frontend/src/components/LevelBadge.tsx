import type { Level } from '../types/video'

const EASY = 'bg-leaf-soft text-leaf'
const MIDDLE = 'bg-accent-soft text-accent'
const HARD = 'bg-warm-soft text-warm'

const STYLES: Record<Level, string> = {
  '1級': EASY,
  '2級': EASY,
  '3級': MIDDLE,
  '4級': MIDDLE,
  '5級': HARD,
  '6級': HARD,
}

export default function LevelBadge({ level }: { level: Level }) {
  return (
    <span
      title={`TOPIK ${level}`}
      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
        STYLES[level] ?? MIDDLE
      }`}
    >
      {level}
    </span>
  )
}
