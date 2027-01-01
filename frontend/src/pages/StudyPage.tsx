import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  useLocation,
  useNavigate,
  useNavigationType,
  useOutletContext,
} from 'react-router-dom'
import { GrammarDetail, VocabDetail } from '../components/Details'
import Icon from '../components/Icon'
import Toggle from '../components/Toggle'
import TranscriptList from '../components/TranscriptList'
import { useElsewhere } from '../hooks/useCards'
import { useStoredFlag } from '../hooks/useStoredFlag'
import {
  KNOWN_WORDS,
  STARRED_GRAMMAR,
  STARRED_WORDS,
  useStoredSet,
} from '../hooks/useStoredSet'
import { countByLevel, filterGrammar, filterVocabulary } from '../lib/study'
import type { VocabSort } from '../lib/study'
import { jumpFrom, loadStudyView, saveStudyView } from '../lib/studyView'
import type { JumpState, StudyTab } from '../lib/studyView'
import { grammarKey } from '../lib/words'
import { LEVELS } from '../types/video'
import type {
  Level,
  ReadyVideo,
  Segment,
  VocabEntry,
} from '../types/video'

const PAGE_SIZE = 60
// iOS zooms the page when a field with text under 16px takes focus.
const FIELD_TEXT = 'text-base lg:text-sm'

const SORTS: { value: VocabSort; label: string }[] = [
  { value: 'order', label: '依出現順序' },
  { value: 'count', label: '依出現次數' },
  { value: 'level', label: '依難度' },
]

export default function StudyPage() {
  const video = useOutletContext<ReadyVideo>()
  const navigate = useNavigate()
  const location = useLocation()
  const navigationType = useNavigationType()
  // Opening a video from a list starts anew. Coming back does not.
  const [left] = useState(() =>
    navigationType === 'POP' || (location.state as JumpState | null)?.restore
      ? loadStudyView(video.id)
      : {},
  )
  const [tab, setTab] = useState<StudyTab>(left.tab ?? 'vocabulary')
  const [levels, setLevels] = useState<ReadonlySet<Level>>(
    () => new Set(left.levels),
  )
  const [query, setQuery] = useState(left.query ?? '')
  const [sort, setSort] = useState<VocabSort>(left.sort ?? 'order')
  const [limit, setLimit] = useState(left.limit ?? PAGE_SIZE)
  const [lookup, setLookup] = useState<string | null>(left.lookup ?? null)

  const [known, setKnown] = useStoredSet(KNOWN_WORDS)
  const [hideKnown, setHideKnown] = useStoredFlag('hide-known', true)
  const [starredWords] = useStoredSet(STARRED_WORDS)
  const [starredGrammar] = useStoredSet(STARRED_GRAMMAR)
  const [starsWanted, setStarsWanted] = useState(left.starsWanted ?? false)
  // The word that was marked last. Its card is gone, so offer it back.
  const [marked, setMarked] = useState<VocabEntry | null>(null)

  const knownCount = useMemo(
    () => video.vocabulary.filter((entry) => known.has(entry.id)).length,
    [video.vocabulary, known],
  )
  const words = useMemo(
    () =>
      hideKnown
        ? video.vocabulary.filter((entry) => !known.has(entry.id))
        : video.vocabulary,
    [video.vocabulary, known, hideKnown],
  )
  const starred = useMemo(
    () => ({
      vocabulary: words.filter((entry) => starredWords.has(entry.id)),
      grammar: video.grammar.filter((entry) =>
        starredGrammar.has(grammarKey(entry)),
      ),
    }),
    [words, video.grammar, starredWords, starredGrammar],
  )
  const starCount = tab === 'transcript' ? 0 : starred[tab].length
  // Without a star left, the list would be empty and its switch gone.
  const starsOnly = starsWanted && starCount > 0
  const wordList = starsOnly ? starred.vocabulary : words
  const grammarList = starsOnly ? starred.grammar : video.grammar
  const vocabulary = useMemo(
    () => filterVocabulary(wordList, { levels, query }, sort),
    [wordList, levels, query, sort],
  )
  const grammar = useMemo(
    () => filterGrammar(grammarList, { levels, query }),
    [grammarList, levels, query],
  )
  const levelCounts = useMemo(
    () => countByLevel(tab === 'grammar' ? grammarList : wordList),
    [tab, grammarList, wordList],
  )
  const lookedUp = lookup
    ? video.vocabulary.find((entry) => entry.id === lookup)
    : undefined

  const tabs: { value: StudyTab; label: string }[] = [
    { value: 'vocabulary', label: `單字 ${video.vocabulary.length}` },
    { value: 'grammar', label: `文法 ${video.grammar.length}` },
    { value: 'transcript', label: '逐字稿' },
  ]

  const scrollRef = useRef(left.scroll ?? 0)
  const saveRef = useRef(() => {})
  useLayoutEffect(() => {
    saveRef.current = () =>
      saveStudyView(video.id, {
        tab,
        levels: [...levels],
        query,
        sort,
        limit,
        starsWanted,
        lookup,
        scroll: scrollRef.current,
      })
  })
  useLayoutEffect(() => {
    if (scrollRef.current > 0) {
      window.scrollTo(0, scrollRef.current)
    }
    // When the page is left, the next one may already have moved the scroll
    // position. So it is noted while the viewer scrolls.
    const onScroll = () => {
      scrollRef.current = window.scrollY
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      saveRef.current()
    }
  }, [])

  // The links to other videos load later and push the cards down.
  const loaded = useElsewhere() !== null
  const restoreRef = useRef(loaded ? 0 : (left.scroll ?? 0))
  useEffect(() => {
    const scroll = restoreRef.current
    if (!loaded || !scroll) {
      return
    }
    restoreRef.current = 0
    window.scrollTo(0, scroll)
  }, [loaded])
  useEffect(() => {
    const cancel = () => {
      restoreRef.current = 0
    }
    const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
    events.forEach((name) =>
      window.addEventListener(name, cancel, { passive: true }),
    )
    return () =>
      events.forEach((name) => window.removeEventListener(name, cancel))
  }, [])

  function watchFrom(segment: Segment) {
    navigate(`/v/${video.id}/watch?t=${Math.floor(segment.start)}`, {
      state: jumpFrom(location.pathname, location.state),
    })
  }

  function toggleLevel(level: Level) {
    const next = new Set(levels)
    if (!next.delete(level)) {
      next.add(level)
    }
    setLevels(next)
    setLimit(PAGE_SIZE)
  }

  return (
    <div className="mx-auto max-w-7xl py-3">
      <div className="flex rounded-xl bg-line/60 p-1 sm:w-fit">
        {tabs.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            className={`min-h-11 flex-1 rounded-lg px-3 text-sm font-semibold whitespace-nowrap transition-colors sm:min-w-32 ${
              tab === value
                ? 'bg-card text-ink'
                : 'text-muted hover:text-ink'
            }`}
            onClick={() => {
              setTab(value)
              setLimit(PAGE_SIZE)
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {tab !== 'transcript' && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setLimit(PAGE_SIZE)
            }}
            placeholder="搜尋韓文或中文"
            aria-label="搜尋"
            className={`min-h-11 min-w-0 flex-1 rounded-xl bg-card px-4 sm:max-w-72 ${FIELD_TEXT}`}
          />
          {tab === 'vocabulary' && (
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as VocabSort)}
              aria-label="排序"
              className={`min-h-11 shrink-0 rounded-xl bg-card px-2 sm:order-last sm:ml-auto ${FIELD_TEXT}`}
            >
              {SORTS.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )}
          <div
            role="group"
            aria-label="TOPIK 級數"
            className="scroll-row -mx-4 flex basis-[calc(100%+2rem)] gap-2 overflow-x-auto px-4 sm:mx-0 sm:basis-auto sm:px-0"
          >
            {starCount > 0 && (
              <Toggle
                label={`只看星號 ${starCount}`}
                checked={starsOnly}
                onChange={(on) => {
                  setStarsWanted(on)
                  setLimit(PAGE_SIZE)
                }}
              />
            )}
            {tab === 'vocabulary' && knownCount > 0 && (
              <Toggle
                label={`隱藏已會 ${knownCount}`}
                checked={hideKnown}
                onChange={setHideKnown}
              />
            )}
            {LEVELS.map((level) => (
              <Toggle
                key={level}
                label={`${level} ${levelCounts[level]}`}
                checked={levels.has(level)}
                onChange={() => toggleLevel(level)}
              />
            ))}
          </div>
        </div>
      )}

      {tab === 'vocabulary' && (
        <>
          <ul className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {vocabulary.slice(0, limit).map((entry) => (
              <li
                key={entry.id}
                className="min-w-0 rounded-2xl bg-card p-4 sm:p-5"
              >
                <VocabDetail
                  entry={entry}
                  segments={video.segments}
                  onSeek={watchFrom}
                  onKnown={(on) => setMarked(on ? entry : null)}
                />
              </li>
            ))}
          </ul>
          {vocabulary.length === 0 && <Empty />}
          {hideKnown && marked && known.has(marked.id) && (
            <div
              role="status"
              className="fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-sm items-center gap-2 rounded-xl bg-fill py-1 pr-1 pl-4 text-sm text-white shadow-lg"
            >
              <span className="min-w-0 flex-1 truncate">
                <span lang="ko">{marked.word}</span> 已標為已會
              </span>
              <button
                type="button"
                className="min-h-11 rounded-lg px-3 font-semibold hover:bg-white/15"
                onClick={() => setKnown(marked.id, false)}
              >
                復原
              </button>
              <button
                type="button"
                aria-label="關閉提示"
                className="grid min-h-11 w-11 place-items-center rounded-lg hover:bg-white/15"
                onClick={() => setMarked(null)}
              >
                <Icon name="close" className="h-4 w-4" />
              </button>
            </div>
          )}
          {vocabulary.length > limit && (
            <button
              type="button"
              className="mx-auto mt-6 block min-h-12 rounded-xl bg-accent-soft px-6 font-semibold text-accent hover:bg-line"
              onClick={() => setLimit(limit + PAGE_SIZE)}
            >
              顯示更多（還有 {vocabulary.length - limit} 個）
            </button>
          )}
        </>
      )}

      {tab === 'grammar' && (
        <>
          <ul className="mt-4 grid gap-3 lg:grid-cols-2">
            {grammar.map((entry) => (
              <li
                key={entry.id}
                className="min-w-0 rounded-2xl bg-card p-4 sm:p-5"
              >
                <GrammarDetail
                  entry={entry}
                  segments={video.segments}
                  onSeek={watchFrom}
                />
              </li>
            ))}
          </ul>
          {grammar.length === 0 && <Empty />}
        </>
      )}

      {tab === 'transcript' && (
        <div
          className={`mt-4 grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] ${
            lookedUp ? 'max-lg:pb-[55dvh]' : ''
          }`}
        >
          <div className="rounded-2xl bg-card p-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2 py-1">
              <span className="text-xs text-muted">
                點單字看解說，點時間從那一句開始看影片。
              </span>
            </div>
            <TranscriptList
              segments={video.segments}
              activeIndex={-1}
              selectedWord={lookup}
              onSeek={watchFrom}
              onWord={setLookup}
            />
          </div>
          {/* Below lg the explanation is a sheet over the bottom edge. */}
          <aside
            className={`relative rounded-2xl bg-card lg:sticky lg:top-4 ${
              lookedUp
                ? 'max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-20 max-lg:flex max-lg:max-h-[55dvh] max-lg:flex-col max-lg:rounded-b-none max-lg:pr-[env(safe-area-inset-right)] max-lg:pb-[env(safe-area-inset-bottom)] max-lg:pl-[env(safe-area-inset-left)] max-lg:shadow-[0_-8px_24px_rgb(0_0_0/0.18)]'
                : 'max-lg:hidden'
            }`}
          >
            {lookedUp ? (
              <>
                {/* Outside the scrolling part, so it never scrolls away. */}
                <button
                  type="button"
                  aria-label="關閉"
                  className="absolute top-2 right-[calc(0.5rem+env(safe-area-inset-right))] z-10 rounded-full bg-card p-2 leading-none text-muted hover:text-accent"
                  onClick={() => setLookup(null)}
                >
                  <Icon name="close" />
                </button>
                {/* The key starts each word at the top of the sheet. */}
                <div
                  key={lookedUp.id}
                  className="min-h-0 overflow-y-auto p-4 pr-10"
                >
                  <VocabDetail
                    entry={lookedUp}
                    segments={video.segments}
                    onSeek={watchFrom}
                  />
                </div>
              </>
            ) : (
              <p className="p-4 text-sm text-muted">點選逐字稿裡的單字。</p>
            )}
          </aside>
        </div>
      )}
    </div>
  )
}

function Empty() {
  return <p className="mt-8 text-center text-muted">沒有符合條件的項目。</p>
}
