import { memo, useEffect, useRef } from 'react'
import { formatTime } from '../lib/subtitles'
import type { Segment } from '../types/video'
import { sentenceCard } from '../lib/haru'
import HaruButton from './HaruButton'
import KoText from './KoText'
import SentenceTools from './SentenceTools'

interface Props {
  segments: Segment[]
  /** Index of the sentence to highlight, or -1. */
  activeIndex: number
  /** Keep the highlighted sentence in view. */
  follow?: boolean
  selectedWord?: string | null
  onSeek: (segment: Segment) => void
  onWord: (id: string) => void
  className?: string
}

/** The whole transcript. Click a time to play, a word to look it up. */
function TranscriptList({
  segments,
  activeIndex,
  follow = false,
  selectedWord,
  onSeek,
  onWord,
  className = '',
}: Props) {
  const listRef = useRef<HTMLOListElement>(null)

  useEffect(() => {
    const list = listRef.current
    const row = list?.children[activeIndex] as HTMLElement | undefined
    if (!follow || !list || !row) {
      return
    }
    // scrollIntoView would also scroll the page; only the list may move.
    list.scrollTop = row.offsetTop - list.clientHeight / 2 + row.clientHeight
  }, [activeIndex, follow])

  return (
    <ol ref={listRef} className={`@container relative ${className}`}>
      {segments.map((segment, index) => (
        <li
          key={segment.id}
          className={`flex gap-3 rounded-xl px-3 py-2.5 ${
            index === activeIndex ? 'bg-accent-soft' : ''
          }`}
        >
          <button
            type="button"
            className="mt-1 shrink-0 self-start text-xs font-semibold tabular-nums text-accent hover:underline"
            title="從這一句開始播放"
            onClick={() => onSeek(segment)}
          >
            {formatTime(segment.start)}
          </button>
          <div className="min-w-0 flex-1">
            <p>
              <KoText
                tokens={segment.tokens}
                selectedWord={selectedWord}
                wordClass="hover:bg-card"
                onWord={onWord}
              />
            </p>
            <p className="mt-0.5 text-sm text-muted">{segment.zh}</p>
          </div>
          <div className="mt-0.5 flex flex-col items-end self-start @lg:flex-row-reverse @lg:items-center @lg:gap-1">
            <HaruButton
              label="收藏句子到 Haru"
              text={segment.ko}
              card={(video) => sentenceCard(segment, video)}
            />
            <SentenceTools segment={segment} />
          </div>
        </li>
      ))}
    </ol>
  )
}

export default memo(TranscriptList)
