import { useState } from 'react'
import { Link } from 'react-router-dom'
import CardStar from '../components/CardStar'
import HaruLink from '../components/HaruLink'
import Icon from '../components/Icon'
import LevelBadge from '../components/LevelBadge'
import PlaceList from '../components/PlaceList'
import SpeakButton from '../components/SpeakButton'
import { useCards } from '../hooks/useCards'
import {
  STARRED_GRAMMAR,
  STARRED_WORDS,
  useStoredSet,
} from '../hooks/useStoredSet'
import type { CommonGrammar, CommonWord } from '../lib/words'

/**
 * The starred cards of all videos. A card stays until the page is left, so
 * a star that was removed by mistake can be put back.
 */
export default function StarsPage() {
  const { index, error } = useCards()
  const [starredWords] = useStoredSet(STARRED_WORDS)
  const [starredGrammar] = useStoredSet(STARRED_GRAMMAR)
  const [shownWords] = useState(starredWords)
  const [shownGrammar] = useState(starredGrammar)

  const words = index?.cards.words.filter(({ id }) => shownWords.has(id))
  const grammar = index?.cards.grammar.filter(({ id }) => shownGrammar.has(id))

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
      {index && !words?.length && !grammar?.length && (
        <p className="mt-4 rounded-2xl bg-card p-8 text-center text-muted">
          還沒有星號卡片。在單字或文法卡片上按星星，就會收在這裡。
        </p>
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
      {index && (
        <p className="mt-6 text-sm text-muted">
          星號只存在這個瀏覽器，手機和電腦不會同步。
        </p>
      )}
    </main>
  )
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
    <li className="rounded-2xl bg-card p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2">
            <span lang="ko" className="text-xl font-bold">
              {name}
            </span>
            {notes.filter(Boolean).map((note) => (
              <span key={note} lang="ko" className="text-sm text-muted">
                {note}
              </span>
            ))}
            <LevelBadge level={card.level} />
          </p>
          <p className="mt-1 font-semibold">{card.meaning}</p>
        </div>
        {speak && <SpeakButton text={name} label="朗讀單字" />}
        <CardStar list={list} id={card.id} />
      </div>
      <PlaceList
        summary={`出現在 ${card.videos.length} 部影片，共 ${card.count} 次`}
        places={card.videos}
        titles={titles}
      />
    </li>
  )
}
