import { formatTime, splitAround } from '../lib/subtitles'
import type {
  Example,
  GrammarEntry,
  Segment,
  VocabEntry,
} from '../types/video'
import {
  exampleCard,
  grammarCard,
  sentenceCard,
  vocabCard,
} from '../lib/haru'
import type { ReactNode } from 'react'
import { useElsewhere } from '../hooks/useCards'
import { STARRED_GRAMMAR, STARRED_WORDS } from '../hooks/useStoredSet'
import { FORGOTTEN_GRAMMAR, FORGOTTEN_WORDS } from '../lib/forgotten'
import { grammarKey } from '../lib/words'
import type { Place } from '../lib/words'
import CardStar from './CardStar'
import ForgotButton from './ForgotButton'
import HaruButton from './HaruButton'
import KnownButton from './KnownButton'
import LevelBadge from './LevelBadge'
import PlaceList from './PlaceList'
import SpeakButton from './SpeakButton'

const MAX_OCCURRENCES = 5

interface HeadProps {
  name: ReactNode
  speak?: ReactNode
  /** Pronunciation, part of speech and level, in small type. */
  facts: ReactNode
  meaning: string
  /** What can be done with the card. */
  children: ReactNode
}

/** The top of a card. Each kind of thing has a row, so none wraps oddly. */
function CardHead({ name, speak, facts, meaning, children }: HeadProps) {
  return (
    <>
      {/* The right end is free for the close button of a panel. */}
      <div className="flex items-center gap-2 pr-9">
        <span className="min-w-0 break-words">{name}</span>
        {speak}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-muted">
        {facts}
      </div>
      <p className="mt-3 text-[1.05rem] font-semibold">{meaning}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">{children}</div>
    </>
  )
}

function ExampleLine({
  example,
  about,
}: {
  example: Example
  /** The word or pattern that the example shows. */
  about: string
}) {
  return (
    <div className="rounded-xl bg-paper px-3 py-2.5">
      <p className="flex items-start gap-1.5">
        <span lang="ko" className="min-w-0 flex-1 pt-1.5 font-medium">
          {example.ko}
        </span>
        <SpeakButton text={example.ko} label="朗讀例句" />
        <HaruButton
          label="收藏例句到 Haru"
          card={(video) => exampleCard(example, about, video.url)}
        />
      </p>
      <p className="text-sm text-muted">{example.zh}</p>
    </div>
  )
}

/** Tells that other videos use the same card, and where. */
function OtherVideos({ places }: { places?: Place[] }) {
  const elsewhere = useElsewhere()
  if (!elsewhere || !places?.length) {
    return null
  }
  return (
    <PlaceList
      summary={`其他 ${places.length} 部影片也有出現`}
      places={places}
      titles={elsewhere.titles}
    />
  )
}

function Label({ children }: { children: string }) {
  return (
    <h4 className="mt-4 mb-1.5 text-xs font-semibold text-muted">
      {children}
    </h4>
  )
}

interface OccurrenceProps {
  segment: Segment
  /** Part of the sentence to highlight. */
  mark?: string
  onSeek: (segment: Segment) => void
}

function Occurrence({ segment, mark = '', onSeek }: OccurrenceProps) {
  const parts = splitAround(segment.ko, mark)
  return (
    <div className="flex items-start gap-1">
      <button
        type="button"
        className="flex min-w-0 flex-1 gap-2.5 rounded-lg px-1.5 py-1.5 text-left hover:bg-paper"
        title="從這一句開始播放"
        onClick={() => onSeek(segment)}
      >
        <span className="mt-1 shrink-0 text-xs font-semibold text-accent tabular-nums">
          ▶ {formatTime(segment.start)}
        </span>
        <span className="min-w-0">
          <span lang="ko" className="block">
            {parts.before}
            {parts.match && (
              <mark className="rounded-sm bg-plum-soft px-0.5 text-plum">
                {parts.match}
              </mark>
            )}
            {parts.after}
          </span>
          <span className="block text-sm text-muted">{segment.zh}</span>
        </span>
      </button>
      <span className="mt-1">
        <HaruButton
          label="收藏句子到 Haru"
          text={segment.ko}
          card={(video) => sentenceCard(segment, video)}
        />
      </span>
    </div>
  )
}

function OccurrenceList({
  items,
  onSeek,
}: {
  items: { segment: Segment; mark?: string }[]
  onSeek: (segment: Segment) => void
}) {
  const shown = items.slice(0, MAX_OCCURRENCES)
  return (
    <>
      <Label>{`影片中的句子（${items.length}）`}</Label>
      <div className="space-y-0.5">
        {shown.map(({ segment, mark }) => (
          <Occurrence
            key={segment.id}
            segment={segment}
            mark={mark}
            onSeek={onSeek}
          />
        ))}
      </div>
      {items.length > shown.length && (
        <p className="mt-1 text-xs text-muted">
          還有 {items.length - shown.length} 句
        </p>
      )}
    </>
  )
}

interface VocabProps {
  entry: VocabEntry
  segments: Segment[]
  onSeek: (segment: Segment) => void
  onKnown?: (known: boolean) => void
}

export function VocabDetail({
  entry,
  segments,
  onSeek,
  onKnown,
}: VocabProps) {
  const elsewhere = useElsewhere()
  return (
    <div>
      <CardHead
        name={
          <span lang="ko" className="text-[1.7rem] leading-tight font-bold">
            {entry.word}
          </span>
        }
        speak={<SpeakButton text={entry.word} label="朗讀單字" />}
        facts={
          <>
            <span lang="ko">{entry.reading}</span>
            {entry.hanja && (
              <span lang="zh-Hant" title="漢字詞">
                {entry.hanja}
              </span>
            )}
            <span>{entry.pos}</span>
            <LevelBadge level={entry.level} />
          </>
        }
        meaning={entry.meaning}
      >
        <CardStar list={STARRED_WORDS} id={entry.id} label />
        {/* Another word starts without the note of the last one. */}
        <ForgotButton key={entry.id} list={FORGOTTEN_WORDS} id={entry.id} />
        <KnownButton id={entry.id} onChange={onKnown} />
        <span className="ml-auto">
          <HaruButton
            label="收藏單字到 Haru"
            card={(video) => vocabCard(entry, video.url)}
          />
        </span>
      </CardHead>
      <OtherVideos places={elsewhere?.words.get(entry.id)} />

      <Label>用法</Label>
      <p className="text-sm leading-relaxed">{entry.usage}</p>

      <Label>例句</Label>
      <ExampleLine
        example={entry.example}
        about={`${entry.word}（${entry.meaning}）`}
      />

      <OccurrenceList
        items={entry.segments.map((id) => ({ segment: segments[id] }))}
        onSeek={onSeek}
      />
    </div>
  )
}

interface GrammarProps {
  entry: GrammarEntry
  segments: Segment[]
  onSeek: (segment: Segment) => void
}

export function GrammarDetail({ entry, segments, onSeek }: GrammarProps) {
  const elsewhere = useElsewhere()
  return (
    <div>
      <CardHead
        name={
          <span lang="ko" className="text-xl font-bold text-plum">
            {entry.pattern}
          </span>
        }
        facts={<LevelBadge level={entry.level} />}
        meaning={entry.meaning}
      >
        <CardStar list={STARRED_GRAMMAR} id={grammarKey(entry)} label />
        <ForgotButton
          key={entry.id}
          list={FORGOTTEN_GRAMMAR}
          id={grammarKey(entry)}
        />
        <span className="ml-auto">
          <HaruButton
            label="收藏文法到 Haru"
            card={(video) => grammarCard(entry, video.url)}
          />
        </span>
      </CardHead>
      <OtherVideos places={elsewhere?.grammar.get(grammarKey(entry))} />

      <Label>接續</Label>
      <p lang="ko" className="text-sm">
        {entry.usage}
      </p>

      <Label>說明</Label>
      <p className="text-sm leading-relaxed">{entry.explanation}</p>

      <Label>例句</Label>
      <div className="space-y-2">
        {entry.examples.map((example, index) => (
          <ExampleLine
            key={index}
            example={example}
            about={`${entry.pattern}（${entry.meaning}）`}
          />
        ))}
      </div>

      <OccurrenceList
        items={entry.occurrences.map((occurrence) => ({
          segment: segments[occurrence.segment],
          mark: occurrence.text,
        }))}
        onSeek={onSeek}
      />
    </div>
  )
}
