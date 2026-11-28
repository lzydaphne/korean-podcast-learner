import type { Level } from '../types/video'

const STYLES: Record<Level, string> = {
  '1級': 'bg-emerald-100 text-emerald-800',
  '2級': 'bg-teal-100 text-teal-800',
  '3級': 'bg-sky-100 text-sky-800',
  '4級': 'bg-amber-100 text-amber-800',
  '5級': 'bg-orange-100 text-orange-800',
  '6級': 'bg-rose-100 text-rose-800',
}

export default function LevelBadge({ level }: { level: Level }) {
  return (
    <span
      title={`TOPIK ${level}`}
      className={`rounded px-1.5 py-0.5 text-xs font-semibold ${
        STYLES[level] ?? 'bg-stone-100 text-stone-700'
      }`}
    >
      {level}
    </span>
  )
}
