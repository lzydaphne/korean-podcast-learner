import { Link } from 'react-router-dom'
import { formatTime } from '../lib/subtitles'
import type { Place } from '../lib/words'

interface Props {
  summary: string
  places: Place[]
  titles: ReadonlyMap<string, string>
}

/** The videos that use a card, folded, each with a link to the moment. */
export default function PlaceList({ summary, places, titles }: Props) {
  return (
    <details className="mt-1 text-sm">
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-accent">
        {summary}
      </summary>
      <ul>
        {places.map(({ id, start }) => (
          <li key={id}>
            <Link
              to={`/v/${id}/watch?t=${start}`}
              className="flex min-h-11 items-center gap-2 rounded-lg px-1.5 hover:bg-paper"
            >
              <span className="shrink-0 text-xs font-semibold text-accent tabular-nums">
                ▶ {formatTime(start)}
              </span>
              <span className="truncate">{titles.get(id)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </details>
  )
}
