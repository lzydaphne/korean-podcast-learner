import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import HaruLink from '../components/HaruLink'
import Icon from '../components/Icon'
import KnownButton from '../components/KnownButton'
import LevelBadge from '../components/LevelBadge'
import SpeakButton from '../components/SpeakButton'
import Toggle from '../components/Toggle'
import { useStoredFlag } from '../hooks/useStoredFlag'
import { KNOWN_WORDS, useStoredSet } from '../hooks/useStoredSet'
import { listVideos, listWords } from '../lib/api'
import { countByLevel } from '../lib/study'
import { formatTime } from '../lib/subtitles'
import type { CommonWord } from '../lib/words'
import { LEVELS } from '../types/video'
import type { Level } from '../types/video'

const PAGE_SIZE = 50

export default function WordsPage() {
  const [words, setWords] = useState<CommonWord[] | null>(null)
  const [titles, setTitles] = useState<ReadonlyMap<string, string>>(new Map())
  const [error, setError] = useState('')
  const [levels, setLevels] = useState<ReadonlySet<Level>>(new Set())
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [known] = useStoredSet(KNOWN_WORDS)
  const [hideKnown, setHideKnown] = useStoredFlag('hide-known', true)

  useEffect(() => {
    let left = false
    listVideos()
      .then(async (videos) => {
        const found = await listWords(videos)
        if (!left) {
          setTitles(new Map(videos.map(({ id, title }) => [id, title])))
          setWords(found)
        }
      })
      .catch((reason: Error) => {
        if (!left) {
          setError(reason.message)
        }
      })
    return () => {
      left = true
    }
  }, [])

  const knownCount = useMemo(
    () => (words ?? []).filter(({ id }) => known.has(id)).length,
    [words, known],
  )
  const open = useMemo(
    () => (words ?? []).filter(({ id }) => !hideKnown || !known.has(id)),
    [words, known, hideKnown],
  )
  const counts = useMemo(() => countByLevel(open), [open])
  const shown = open.filter(
    ({ level }) => levels.size === 0 || levels.has(level),
  )

  function toggleLevel(level: Level) {
    const next = new Set(levels)
    if (!next.delete(level)) {
      next.add(level)
    }
    setLevels(next)
    setLimit(PAGE_SIZE)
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
          常見單字
        </h1>
        <HaruLink compact />
      </header>

      {error && (
        <p role="alert" className="mt-4 text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      {!words && !error && <p className="mt-4 text-muted">載入中…</p>}
      {words?.length === 0 && (
        <p className="mt-4 rounded-2xl bg-card p-8 text-center text-muted">
          還沒有在兩部以上影片都出現的單字。
        </p>
      )}

      {words && words.length > 0 && (
        <>
          <section className="mt-3 rounded-2xl bg-card p-4">
            <p className="font-bold">
              已會 {knownCount}／{words.length} 個
            </p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full bg-leaf"
                style={{ width: `${(knownCount / words.length) * 100}%` }}
              />
            </div>
            <p className="mt-2 text-sm text-muted">
              這些單字出現在兩部以上的影片，越多影片用到的排越前面。從上面開始學，最划算。
            </p>
          </section>

          <div
            role="group"
            aria-label="篩選"
            className="scroll-row -mx-4 mt-3 flex gap-2 overflow-x-auto px-4"
          >
            {knownCount > 0 && (
              <Toggle
                label={`隱藏已會 ${knownCount}`}
                checked={hideKnown}
                onChange={setHideKnown}
              />
            )}
            {LEVELS.map((level) => (
              <Toggle
                key={level}
                label={`${level} ${counts[level]}`}
                checked={levels.has(level)}
                onChange={() => toggleLevel(level)}
              />
            ))}
          </div>

          <ul className="mt-3 space-y-2">
            {shown.slice(0, limit).map((word) => (
              <li key={word.id} className="rounded-2xl bg-card p-4">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2">
                      <span lang="ko" className="text-xl font-bold">
                        {word.word}
                      </span>
                      <span lang="ko" className="text-sm text-muted">
                        {word.reading}
                      </span>
                      {word.hanja && (
                        <span lang="zh-Hant" className="text-sm text-muted">
                          {word.hanja}
                        </span>
                      )}
                      <LevelBadge level={word.level} />
                    </p>
                    <p className="mt-1 font-semibold">{word.meaning}</p>
                  </div>
                  <SpeakButton text={word.word} label="朗讀單字" />
                  <KnownButton id={word.id} />
                </div>
                <details className="mt-1 text-sm">
                  <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-accent">
                    出現在 {word.videos.length} 部影片，共 {word.count} 次
                  </summary>
                  <ul>
                    {word.videos.map(({ id, start }) => (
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
              </li>
            ))}
          </ul>
          {shown.length === 0 && (
            <p className="mt-8 text-center text-muted">沒有符合條件的項目。</p>
          )}
          {shown.length > limit && (
            <button
              type="button"
              className="mx-auto mt-6 block min-h-12 rounded-xl bg-accent-soft px-6 font-semibold text-accent hover:bg-line"
              onClick={() => setLimit(limit + PAGE_SIZE)}
            >
              顯示更多（還有 {shown.length - limit} 個）
            </button>
          )}
        </>
      )}
    </main>
  )
}
