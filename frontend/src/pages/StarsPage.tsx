import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import CardStar from '../components/CardStar'
import ForgotButton from '../components/ForgotButton'
import HaruLink from '../components/HaruLink'
import Icon from '../components/Icon'
import LevelBadge from '../components/LevelBadge'
import PlaceList from '../components/PlaceList'
import SceneBadge from '../components/SceneBadge'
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
import {
  FORGOTTEN_GRAMMAR,
  FORGOTTEN_WORDS,
  countForgotten,
} from '../lib/forgotten'
import { addToHaru } from '../lib/haruAccount'
import { countScenes, sceneAt } from '../lib/scenes'
import { filteredVideos, filterGroups } from '../lib/starFilter'
import {
  STAR_SORTS,
  loadStarSort,
  saveStarSort,
  sortStarred,
} from '../lib/starSort'
import type { StarSort } from '../lib/starSort'
import { groupByVideo } from '../lib/stars'
import type { CommonGrammar, CommonWord } from '../lib/words'

type Tab = 'sentences' | 'words' | 'grammar'

const TABS: { value: Tab; label: string }[] = [
  { value: 'sentences', label: '難句' },
  { value: 'words', label: '單字' },
  { value: 'grammar', label: '文法' },
]

const SELECT_CLASS =
  'min-h-11 min-w-0 rounded-xl bg-card px-2 text-base lg:text-sm'

/**
 * The starred sentences and cards of all videos, by kind. One stays until
 * the page is left, so a star that was removed by mistake can be put back.
 */
export default function StarsPage() {
  const { index, error } = useCards()
  // In the address, so that coming back from a video shows the same list.
  const [params, setParams] = useSearchParams()
  const [starredSentences] = useStoredSet(STARRED_SENTENCES)
  const [starredWords] = useStoredSet(STARRED_WORDS)
  const [starredGrammar] = useStoredSet(STARRED_GRAMMAR)
  // A removed star stays listed until the page is left. Those that arrive
  // from another device are added.
  const shownSentences = useSeen(starredSentences)
  const shownWords = useSeen(starredWords)
  const shownGrammar = useSeen(starredGrammar)
  const [sort, setSort] = useState(loadStarSort)
  const [wordItems] = useStoredSet(FORGOTTEN_WORDS)
  const [grammarItems] = useStoredSet(FORGOTTEN_GRAMMAR)
  const forgottenWords = useMemo(() => countForgotten(wordItems), [wordItems])
  const forgottenGrammar = useMemo(
    () => countForgotten(grammarItems),
    [grammarItems],
  )

  const all = {
    sentences: groupByVideo(shownSentences, sort),
    words: sortStarred(
      index?.cards.words ?? [],
      shownWords,
      sort,
      forgottenWords,
    ),
    grammar: sortStarred(
      index?.cards.grammar ?? [],
      shownGrammar,
      sort,
      forgottenGrammar,
    ),
  }
  const tab =
    TABS.find(({ value }) => value === params.get('tab'))?.value ??
    TABS.find(({ value }) => all[value].length > 0)?.value ??
    'sentences'
  // How many stars of the open list each video has.
  const stars = new Map(
    all.sentences.map(({ id, starts }) => [id, starts.length]),
  )
  if (tab !== 'sentences') {
    stars.clear()
    for (const { id } of all[tab].flatMap(({ videos }) => videos)) {
      stars.set(id, (stars.get(id) ?? 0) + 1)
    }
  }
  const wanted = params.get('in') ?? ''
  const groups = filterGroups(index?.videos ?? [], stars, wanted)
  // The video or folder may be gone.
  const filter = groups.some(({ options }) =>
    options.some(({ value }) => value === wanted),
  )
    ? wanted
    : ''
  const chosen = filteredVideos(index?.videos ?? [], filter)
  const isChosen = ({ id }: { id: string }) => !chosen || chosen.has(id)

  const inVideos = {
    sentences: all.sentences.filter(isChosen),
    words: all.words.filter(({ videos }) => videos.some(isChosen)),
  }
  const grammar = all.grammar.filter(({ videos }) => videos.some(isChosen))
  const counts: Record<Tab, number> = {
    sentences: inVideos.sentences.reduce(
      (sum, { starts }) => sum + starts.length,
      0,
    ),
    words: inVideos.words.length,
    grammar: grammar.length,
  }

  const videoScenes = new Map(
    index?.videos.map(({ id, scenes }) => [id, scenes]),
  )
  const sceneOf = (id: string, start: number) =>
    sceneAt(videoScenes.get(id), start)
  // A grammar pattern is used in every scene, so its list has none.
  const scenes = countScenes(
    {
      sentences: inVideos.sentences.flatMap(({ id, starts }) =>
        starts.map((start) => sceneOf(id, start)),
      ),
      words: inVideos.words.map((word) => word.scene),
      grammar: [],
    }[tab],
  )
  const wantedScene = params.get('scene') ?? ''
  // The open list may have nothing of it.
  const scene = scenes.some(([name]) => name === wantedScene)
    ? wantedScene
    : ''
  const sentences = inVideos.sentences
    .map(({ id, starts }) => ({
      id,
      starts: starts.filter((start) => !scene || sceneOf(id, start) === scene),
    }))
    .filter(({ starts }) => starts.length > 0)
  const words = inVideos.words.filter(
    (word) => !scene || word.scene === scene,
  )
  const empty = TABS.every(({ value }) => all[value].length === 0)
  // A sentence has no level and no count.
  const sorts = STAR_SORTS.filter(
    ({ value }) => tab !== 'sentences' || ['newest', 'oldest'].includes(value),
  )

  function choose(name: 'tab' | 'in' | 'scene', value: string) {
    const next = new URLSearchParams(params)
    // Without it, a filter that empties the first tab would change the tab.
    next.set('tab', tab)
    next.set(name, value)
    for (const key of ['in', 'scene']) {
      if (!next.get(key)) {
        next.delete(key)
      }
    }
    setParams(next, { replace: true })
  }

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
      <StarSync />
      {index && empty && (
        <p className="mt-4 rounded-2xl bg-card p-8 text-center text-muted">
          還沒有星號卡片。在單字、文法卡片或影片的句子上按星星，就會收在這裡。
        </p>
      )}
      {index && !empty && (
        <>
          <div className="mt-4 flex rounded-xl bg-line/60 p-1">
            {TABS.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={tab === value}
                className={`min-h-11 flex-1 rounded-lg px-3 text-sm font-semibold whitespace-nowrap transition-colors ${
                  tab === value ? 'bg-card text-ink' : 'text-muted hover:text-ink'
                }`}
                onClick={() => choose('tab', value)}
              >
                {label} {counts[value]}
              </button>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <select
              value={filter}
              onChange={(event) => choose('in', event.target.value)}
              aria-label="影片或資料夾"
              className={`flex-1 ${SELECT_CLASS}`}
            >
              <option value="">全部影片</option>
              {groups.map(({ label, options }) => (
                <optgroup key={label} label={label}>
                  {options.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <select
              value={sorts.some(({ value }) => value === sort) ? sort : 'newest'}
              onChange={(event) => {
                const next = event.target.value as StarSort
                setSort(next)
                saveStarSort(next)
              }}
              aria-label="排序"
              className={`shrink-0 ${SELECT_CLASS}`}
            >
              {sorts.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {scenes.length > 0 && (
            <div
              role="group"
              aria-label="場景"
              className="mt-3 flex flex-wrap gap-1.5"
            >
              {[['', counts[tab]] as const, ...scenes].map(([name, count]) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={scene === name}
                  className={`min-h-9 rounded-full px-3 text-sm font-semibold whitespace-nowrap ${
                    scene === name
                      ? 'bg-fill text-white'
                      : 'bg-card text-muted hover:text-ink'
                  }`}
                  onClick={() => choose('scene', name)}
                >
                  {name || '全部場景'} {count}
                </button>
              ))}
            </div>
          )}

          {counts[tab] === 0 && (
            <p className="mt-4 rounded-2xl bg-card p-8 text-center text-muted">
              這裡沒有加星號的{TABS.find(({ value }) => value === tab)!.label}。
            </p>
          )}
          {tab === 'sentences' && (
            <StarredSentences
              videos={sentences}
              titles={index.titles}
              sceneOf={sceneOf}
            />
          )}
          {tab !== 'sentences' && counts[tab] > 0 && (
            <HaruBatch
              // The cards of another list must not be sent by mistake.
              key={`${tab} ${filter} ${scene}`}
              // Not sorted: another order would load the videos again.
              words={
                tab === 'words'
                  ? index.cards.words.filter(
                      (word) => starredWords.has(word.id) && words.includes(word),
                    )
                  : []
              }
              grammar={
                tab === 'grammar'
                  ? index.cards.grammar.filter(
                      (entry) =>
                        starredGrammar.has(entry.id) && grammar.includes(entry),
                    )
                  : []
              }
            />
          )}
          {tab === 'words' && (
            <ul className="mt-3 space-y-2">
              {words.map((word) => (
                <StarredCard
                  key={word.id}
                  list={STARRED_WORDS}
                  forgotten={FORGOTTEN_WORDS}
                  card={word}
                  name={word.word}
                  notes={[word.reading, word.hanja]}
                  scene={word.scene}
                  titles={index.titles}
                  speak
                />
              ))}
            </ul>
          )}
          {tab === 'grammar' && (
            <ul className="mt-3 space-y-2">
              {grammar.map((entry) => (
                <StarredCard
                  key={entry.id}
                  list={STARRED_GRAMMAR}
                  forgotten={FORGOTTEN_GRAMMAR}
                  card={entry}
                  name={entry.pattern}
                  titles={index.titles}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  )
}

/** Offers the cards of the open list to Haru, which skips those it has. */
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
      <p className="font-bold">把下面的卡片加到 Haru 複習</p>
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

interface CardProps {
  list: string
  /** The list that counts how often it was forgotten. */
  forgotten: string
  card: CommonWord | CommonGrammar
  name: string
  /** Shown small behind the name. */
  notes?: string[]
  scene?: string
  titles: ReadonlyMap<string, string>
  speak?: boolean
}

function StarredCard({
  list,
  forgotten,
  card,
  name,
  notes = [],
  scene,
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
            {scene && <SceneBadge scene={scene} />}
          </p>
          <p className="font-semibold">{card.meaning}</p>
        </div>
        {speak && <SpeakButton text={name} label="朗讀單字" />}
        <ForgotButton list={forgotten} id={card.id} />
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
