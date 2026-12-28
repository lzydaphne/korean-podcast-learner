import { useState } from 'react'
import { Link } from 'react-router-dom'
import CardStar from '../components/CardStar'
import HaruLink from '../components/HaruLink'
import Icon from '../components/Icon'
import LevelBadge from '../components/LevelBadge'
import PlaceList from '../components/PlaceList'
import SpeakButton from '../components/SpeakButton'
import StarredSentences from '../components/StarredSentences'
import StarSync from '../components/StarSync'
import { useCards } from '../hooks/useCards'
import { useHaruCards } from '../hooks/useHaruCards'
import {
  STARRED_GRAMMAR,
  STARRED_SENTENCES,
  STARRED_WORDS,
  useStoredSet,
} from '../hooks/useStoredSet'
import { addToHaru } from '../lib/haruAccount'
import {
  STAR_SORTS,
  loadStarSort,
  saveStarSort,
  sortStarred,
} from '../lib/starSort'
import type { StarSort } from '../lib/starSort'
import { groupByVideo } from '../lib/stars'
import type { CommonGrammar, CommonWord } from '../lib/words'

/**
 * The starred cards of all videos. A card stays until the page is left, so
 * a star that was removed by mistake can be put back.
 */
export default function StarsPage() {
  const { index, error } = useCards()
  const [starredWords] = useStoredSet(STARRED_WORDS)
  const [starredGrammar] = useStoredSet(STARRED_GRAMMAR)
  // A removed star stays listed until the page is left. Those that arrive
  // from another device are added.
  const shownWords = useSeen(starredWords)
  const shownGrammar = useSeen(starredGrammar)

  const [starredSentences] = useStoredSet(STARRED_SENTENCES)
  const shownSentences = useSeen(starredSentences)

  const [sort, setSort] = useState(loadStarSort)
  const videos = groupByVideo(shownSentences, sort)

  const words = index && sortStarred(index.cards.words, shownWords, sort)
  const grammar =
    index && sortStarred(index.cards.grammar, shownGrammar, sort)

  return (
    <main className="mx-auto max-w-3xl px-4 py-5 sm:py-8">
      <header className="flex items-center gap-2">
        <Link
          to="/"
          aria-label="回到影片列表"
          className="-ml-2 grid h-11 w-11 shrink-0 place-items-center rounded-xl hover:bg-accent-soft"
        >
          <Icon name="back" className="h-6 w-6" />
        </Link>
        <h1 className="min-w-0 flex-1 text-lg font-bold sm:text-xl">
          星號卡片
        </h1>
        <HaruLink compact />
      </header>

      {error && (
        <p role="alert" className="mt-4 text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      {!index && !error && <p className="mt-4 text-muted">載入中…</p>}
      {index && !words?.length && !grammar?.length && !videos.length && (
        <p className="mt-4 rounded-2xl bg-card p-8 text-center text-muted">
          還沒有星號卡片。在單字、文法卡片或影片的句子上按星星，就會收在這裡。
        </p>
      )}
      {(!!words?.length || !!grammar?.length) && (
        <HaruBatch
          // Not sorted: another order would load the videos again.
          words={index?.cards.words.filter(({ id }) => starredWords.has(id))}
          grammar={index?.cards.grammar.filter(({ id }) =>
            starredGrammar.has(id),
          )}
        />
      )}
      <StarSync />
      {(words?.length ?? 0) + (grammar?.length ?? 0) + videos.length > 1 && (
        <div className="mt-5 flex justify-end">
          <select
            value={sort}
            onChange={(event) => {
              const next = event.target.value as StarSort
              setSort(next)
              saveStarSort(next)
            }}
            aria-label="排序"
            className="min-h-11 rounded-xl bg-card px-2 text-base lg:text-sm"
          >
            {STAR_SORTS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      )}
      {index && !!videos.length && (
        <StarredSentences videos={videos} titles={index.titles} />
      )}
      {index && !!words?.length && (
        <Section title={`單字 ${words.length}`}>
          {words.map((word) => (
            <StarredCard
              key={word.id}
              list={STARRED_WORDS}
              card={word}
              name={word.word}
              notes={[word.reading, word.hanja]}
              titles={index.titles}
              speak
            />
          ))}
        </Section>
      )}
      {index && !!grammar?.length && (
        <Section title={`文法 ${grammar.length}`}>
          {grammar.map((entry) => (
            <StarredCard
              key={entry.id}
              list={STARRED_GRAMMAR}
              card={entry}
              name={entry.pattern}
              titles={index.titles}
            />
          ))}
        </Section>
      )}
    </main>
  )
}

/** Offers the starred cards to Haru, which skips those it has. */
function HaruBatch({
  words,
  grammar,
}: {
  words?: CommonWord[]
  grammar?: CommonGrammar[]
}) {
  const { cards, error } = useHaruCards(words, grammar)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')

  async function save() {
    setSaving(true)
    setMessage('')
    try {
      if (!(await addToHaru(cards ?? []))) {
        return // The page leaves for Haru.
      }
      setMessage('已收藏到 Haru。')
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : '收藏失敗')
    }
    setSaving(false)
  }

  return (
    <section className="mt-3 rounded-2xl bg-card p-4">
      <p className="font-bold">把單字和文法加到 Haru 複習</p>
      <p className="mt-1 text-sm text-muted">
        按一下就會存進 Haru。已經收藏過的單字和文法會略過。
      </p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
      {!cards && !error && (
        <p className="mt-3 text-sm text-muted">準備卡片中…</p>
      )}
      {!!cards?.length && (
        <button
          type="button"
          disabled={saving}
          className="mt-3 min-h-11 rounded-xl bg-fill px-4 text-sm font-semibold text-white disabled:opacity-60"
          onClick={() => void save()}
        >
          {saving ? '收藏中…' : `加到 Haru（${cards.length} 張）`}
        </button>
      )}
      {message && (
        <p role="status" className="mt-2 text-sm">
          {message}
        </p>
      )}
    </section>
  )
}

/** Everything that was in the set while the page is open. */
function useSeen(items: ReadonlySet<string>): ReadonlySet<string> {
  const [seen, setSeen] = useState(items)
  if ([...items].some((item) => !seen.has(item))) {
    const all = new Set([...seen, ...items])
    setSeen(all)
    return all
  }
  return seen
}

function Section({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <section className="mt-5">
      <h2 className="font-bold">{title}</h2>
      <ul className="mt-2 space-y-2">{children}</ul>
    </section>
  )
}

interface CardProps {
  list: string
  card: CommonWord | CommonGrammar
  name: string
  /** Shown small behind the name. */
  notes?: string[]
  titles: ReadonlyMap<string, string>
  speak?: boolean
}

function StarredCard({
  list,
  card,
  name,
  notes = [],
  titles,
  speak = false,
}: CardProps) {
  return (
    <li className="rounded-2xl bg-card px-3.5 pt-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-1.5">
            <span lang="ko" className="text-lg leading-snug font-bold">
              {name}
            </span>
            {notes.filter(Boolean).map((note) => (
              <span key={note} lang="ko" className="text-sm text-muted">
                {note}
              </span>
            ))}
            <LevelBadge level={card.level} />
          </p>
          <p className="font-semibold">{card.meaning}</p>
        </div>
        {speak && <SpeakButton text={name} label="朗讀單字" />}
        <CardStar list={list} id={card.id} />
      </div>
      {/* Its line is tall enough to tap, so it needs no space around it. */}
      <div className="-mt-2">
        <PlaceList
          summary={`出現在 ${card.videos.length} 部影片，共 ${card.count} 次`}
          places={card.videos}
          titles={titles}
        />
      </div>
    </li>
  )
}
