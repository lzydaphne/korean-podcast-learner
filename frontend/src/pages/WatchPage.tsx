import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ComponentProps, CSSProperties, PointerEvent } from 'react'
import {
  Link,
  useLocation,
  useOutletContext,
  useSearchParams,
} from 'react-router-dom'
import { GrammarDetail, VocabDetail } from '../components/Details'
import HaruButton from '../components/HaruButton'
import Icon from '../components/Icon'
import KoText from '../components/KoText'
import SentenceTools from '../components/SentenceTools'
import StarButton from '../components/StarButton'
import SubtitleOverlay from '../components/SubtitleOverlay'
import Toggle from '../components/Toggle'
import TranscriptList from '../components/TranscriptList'
import { useLocalPlayer } from '../hooks/useLocalPlayer'
import { useStoredFlag } from '../hooks/useStoredFlag'
import {
  KNOWN_WORDS,
  STARRED_SENTENCES,
  useStoredSet,
} from '../hooks/useStoredSet'
import { useVideoDownload } from '../hooks/useVideoDownload'
import { useYouTubePlayer } from '../hooks/useYouTubePlayer'
import { videoFileUrl } from '../lib/api'
import { READ_ONLY } from '../lib/site'
import {
  clampVideoWidth,
  loadVideoWidth,
  saveVideoWidth,
} from '../lib/layout'
import { grammarCard, sentenceCard, vocabCard } from '../lib/haru'
import { loopAction } from '../lib/loop'
import { loadPosition, savePosition } from '../lib/position'
import { loadSpeed, saveSpeed, SPEEDS } from '../lib/speed'
import {
  hasReached,
  starId,
  starredIndices,
  stepStarred,
} from '../lib/stars'
import type { JumpState } from '../lib/studyView'
import { segmentIndexAt } from '../lib/subtitles'
import type {
  GrammarEntry,
  ReadyVideo,
  Segment,
  Selection,
  VocabEntry,
} from '../types/video'

type PanelTab = 'sentence' | 'transcript' | 'stars'

/** How long to wait for the player to arrive after a jump, in ms. */
const JUMP_MS = 2000

// An iPhone cannot put anything but a video element in fullscreen.
const CAN_FULLSCREEN = document.fullscreenEnabled

interface ControlProps {
  icon: ComponentProps<typeof Icon>['name']
  label: string
  shortcut: string
  /** Set for a control that stays on until it is pressed again. */
  pressed?: boolean
  onClick: () => void
}

function Control({ icon, label, shortcut, pressed, onClick }: ControlProps) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      title={`快捷鍵：${shortcut}`}
      className={`flex min-h-14 min-w-15 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-xs transition-colors sm:min-w-20 ${
        pressed
          ? 'bg-accent-soft font-semibold text-accent'
          : 'text-muted hover:bg-accent-soft hover:text-accent'
      }`}
      onClick={onClick}
    >
      <Icon name={icon} className="h-6 w-6" />
      {label}
    </button>
  )
}

function isTyping(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
  )
}

export default function WatchPage() {
  const video = useOutletContext<ReadyVideo>()
  const { segments } = video
  const [params, setParams] = useSearchParams()
  const { state } = useLocation()
  const from = (state as JumpState | null)?.from
  // `?t=` is a one-time request to play from a sentence. Without it the
  // video resumes where the viewer stopped.
  const [requested] = useState(() => Number(params.get('t')) || 0)
  const [startAt] = useState(
    () => requested || loadPosition(video.id, video.duration),
  )
  const hasTimeParam = params.has('t')

  useEffect(() => {
    // Dropping the parameter makes a reload resume at the saved position
    // and not jump back to the requested sentence.
    if (hasTimeParam) {
      setParams({}, { replace: true, state })
      // The list that the link was in can be scrolled far down.
      window.scrollTo(0, 0)
    }
  }, [hasTimeParam, setParams, state])

  const vocabById = useMemo(
    () => new Map(video.vocabulary.map((entry) => [entry.id, entry])),
    [video.vocabulary],
  )
  const grammarById = useMemo(
    () => new Map(video.grammar.map((entry) => [entry.id, entry])),
    [video.grammar],
  )

  // The sentence that started last. It stays current during the pause
  // after it, so the side panel does not go blank between sentences.
  const [currentIndex, setCurrentIndex] = useState(() =>
    segmentIndexAt(segments, startAt),
  )
  const [speaking, setSpeaking] = useState(false)
  const [selection, setSelection] = useState<Selection | null>(null)
  const [panelTab, setPanelTab] = useState<PanelTab>('sentence')
  const [fullscreen, setFullscreen] = useState(false)
  const [showKo, setShowKo] = useStoredFlag('subtitle-ko', true)
  const [showZh, setShowZh] = useStoredFlag('subtitle-zh', true)
  const [atTop, setAtTop] = useStoredFlag('subtitle-top', false)
  const [pauseEach, setPauseEach] = useStoredFlag('pause-each', false)
  // Hide each sentence until the viewer has heard it and asks for it.
  const [listenFirst, setListenFirst] = useStoredFlag('listen-first', false)
  const [revealed, setRevealed] = useState<number | null>(null)
  // Without the pause the next sentence would start before the answer.
  const stopEach = pauseEach || listenFirst
  const [speed, setSpeed] = useState(loadSpeed)
  const [known] = useStoredSet(KNOWN_WORDS)
  const [stars, setStar] = useStoredSet(STARRED_SENTENCES)
  const starred = useMemo(
    () => starredIndices(video.id, segments, stars),
    [video.id, segments, stars],
  )
  const starredSegments = useMemo(
    () => starred.map((index) => segments[index]),
    [segments, starred],
  )
  // Play only the hard sentences. Without any left it does nothing.
  const [starsWanted, setStarsWanted] = useState(false)
  const starsOnly = starsWanted && starred.length > 0
  const starsRef = useRef<number[] | null>(null)
  const jumpRef = useRef<{ index: number; until: number } | null>(null)
  // null keeps the default split: the video takes the room that the side
  // panel leaves.
  const [videoWidth, setVideoWidth] = useState(loadVideoWidth)
  const stageRef = useRef<HTMLDivElement>(null)
  const layoutRef = useRef<HTMLDivElement>(null)
  // Index of the sentence that repeats, or null. The ref is for handleTime,
  // which the players keep between renders.
  const [loopIndex, setLoopIndex] = useState<number | null>(null)
  const loopRef = useRef<number | null>(null)
  const seekRef = useRef<(seconds: number) => void>(() => {})
  const pauseRef = useRef<() => void>(() => {})
  const pauseEachRef = useRef(stopEach)
  // The sentence of the last report, and the one that already paused.
  const playingRef = useRef(-1)
  const pausedRef = useRef(-1)
  // Keep the sentence that paused on screen until playback resumes.
  const holdRef = useRef(false)

  const setLoop = useCallback((index: number | null) => {
    loopRef.current = index
    setLoopIndex(index)
  }, [])

  const handleTime = useCallback(
    (time: number) => {
      const looped = loopRef.current
      let index = segmentIndexAt(segments, time)
      if (looped !== null) {
        const action = loopAction(
          segments[looped],
          time,
          segments[looped + 1]?.start,
        )
        if (action === 'restart') {
          seekRef.current(segments[looped].start)
          return
        }
        if (action === 'leave') {
          setLoop(index >= 0 ? index : null)
        } else {
          index = looped
        }
      }

      // A jump takes a moment. Until then the player reports old positions.
      const jump = jumpRef.current
      if (jump) {
        if (hasReached(segments[jump.index], time)) {
          index = jump.index
          if (time >= segments[jump.index].start) {
            jumpRef.current = null
          }
        } else if (Date.now() < jump.until) {
          return
        } else {
          jumpRef.current = null
        }
      }

      const paused = pausedRef.current
      if (paused >= 0 && time < segments[paused].end - 0.5) {
        // Back inside the sentence: it may pause again at its end.
        pausedRef.current = -1
      }
      const playing = playingRef.current
      if (
        pauseEachRef.current &&
        looped === null &&
        playing >= 0 &&
        playing !== pausedRef.current &&
        loopAction(segments[playing], time, segments[playing + 1]?.start) ===
          'restart'
      ) {
        pausedRef.current = playing
        holdRef.current = true
        pauseRef.current()
      }
      if (
        holdRef.current &&
        playing === pausedRef.current &&
        loopAction(segments[playing], time, segments[playing + 1]?.start) !==
          'leave'
      ) {
        index = playing
      }
      const only = starsRef.current
      if (only && looped === null && !holdRef.current && !jumpRef.current) {
        const ended =
          index < 0 ||
          loopAction(segments[index], time, segments[index + 1]?.start) !==
            'stay'
        if (ended || !only.includes(index)) {
          const next = stepStarred(only, index, ended ? 1 : 0)
          // The seek reports its own time first, so the jump is set after it.
          seekRef.current(segments[next].start)
          jumpRef.current = { index: next, until: Date.now() + JUMP_MS }
          return
        }
      }
      playingRef.current = index

      setCurrentIndex(index)
      setSpeaking(index >= 0 && time < segments[index].end)
      savePosition(video.id, time)
    },
    [segments, video.id, setLoop],
  )
  const playerRef = useRef<HTMLDivElement>(null)
  const download = useVideoDownload(video)
  const youtubePlayer = useYouTubePlayer(
    playerRef,
    download.local ? null : video.id,
    startAt,
    requested > 0,
    speed,
    handleTime,
  )
  const localPlayer = useLocalPlayer(
    playerRef,
    download.local ? videoFileUrl(video.id) : null,
    startAt,
    requested > 0,
    speed,
    handleTime,
  )
  const { playing, error, seek, pause, toggle } = download.local
    ? localPlayer
    : youtubePlayer

  useEffect(() => {
    seekRef.current = seek
    pauseRef.current = pause
  }, [seek, pause])
  useEffect(() => {
    starsRef.current = starsOnly ? starred : null
  }, [starsOnly, starred])
  useEffect(() => {
    pauseEachRef.current = stopEach
  }, [stopEach])
  useEffect(() => {
    if (playing) {
      holdRef.current = false
    }
  }, [playing])

  const shownIndex = Math.max(currentIndex, 0)
  const current: Segment | undefined = segments[shownIndex]
  const hidden = listenFirst && revealed !== shownIndex
  // Chinese that is switched on stays, to try saying it in Korean.
  const zhOnly = hidden && showZh && !!current?.zh
  const reveal = useCallback(() => setRevealed(shownIndex), [shownIndex])
  const currentGrammar = useMemo(
    () =>
      (current?.grammar ?? [])
        .map((id) => grammarById.get(id))
        .filter((entry): entry is GrammarEntry => !!entry),
    [current, grammarById],
  )
  const currentWords = useMemo(() => {
    const ids = new Set(current?.tokens.map((token) => token.v))
    return [...ids]
      .map((id) => (id ? vocabById.get(id) : undefined))
      .filter((entry): entry is VocabEntry => !!entry)
  }, [current, vocabById])

  const select = useCallback(
    (next: Selection) => {
      pause()
      setSelection(next)
    },
    [pause],
  )
  const selectWord = useCallback(
    (id: string) => select({ kind: 'vocab', id }),
    [select],
  )
  const seekTo = useCallback(
    (segment: Segment) => {
      jumpRef.current = null
      if (loopRef.current !== null) {
        setLoop(segments.indexOf(segment))
      }
      seek(segment.start)
    },
    [segments, seek, setLoop],
  )
  const step = useCallback(
    (offset: -1 | 0 | 1) => {
      let index = segments[currentIndex + offset] ? currentIndex + offset : 0
      if (starsOnly) {
        index = stepStarred(starred, currentIndex, offset)
      }
      jumpRef.current = null
      if (!segments[index]) {
        return
      }
      if (loopRef.current !== null) {
        setLoop(index)
      }
      seek(segments[index].start)
    },
    [segments, currentIndex, seek, setLoop, starsOnly, starred],
  )
  const toggleStar = useCallback(() => {
    if (current) {
      setStar(starId(video.id, current), !stars.has(starId(video.id, current)))
    }
  }, [video.id, current, stars, setStar])
  const toggleLoop = useCallback(() => {
    setLoop(loopRef.current === null ? Math.max(currentIndex, 0) : null)
  }, [currentIndex, setLoop])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (
        isTyping(event.target) ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) {
        return
      }
      const key = event.key.toLowerCase()
      if (key === ' ') {
        toggle()
      } else if (key === 'a' || key === 'arrowleft') {
        step(-1)
      } else if (key === 'd' || key === 'arrowright') {
        step(1)
      } else if (key === 's' || key === 'r') {
        step(0)
      } else if (key === 'l') {
        toggleLoop()
      } else if (key === 'p') {
        setPauseEach(!pauseEach)
      } else if (key === 'f') {
        toggleStar()
      } else if (key === 'w' && hidden) {
        reveal()
      } else if (key === 'escape') {
        setSelection(null)
        return
      } else {
        return
      }
      event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    toggle,
    step,
    toggleLoop,
    toggleStar,
    pauseEach,
    setPauseEach,
    hidden,
    reveal,
  ])

  useEffect(() => {
    const onChange = () =>
      setFullscreen(document.fullscreenElement === stageRef.current)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  function resizeVideo(event: PointerEvent<HTMLDivElement>) {
    const layout = layoutRef.current
    if (!layout || !event.currentTarget.hasPointerCapture(event.pointerId)) {
      return
    }
    const box = layout.getBoundingClientRect()
    setVideoWidth(clampVideoWidth(event.clientX - box.left, box.width))
  }

  function resetVideoWidth() {
    setVideoWidth(null)
    saveVideoWidth(null)
  }

  function changeListenFirst(on: boolean) {
    setListenFirst(on)
    setRevealed(null)
    if (on) {
      // Nothing on the page may give the sentence away.
      setSelection(null)
      setPanelTab('sentence')
    }
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      void document.exitFullscreen()
    } else {
      void stageRef.current?.requestFullscreen()
    }
  }

  const selectedVocab =
    selection?.kind === 'vocab' ? vocabById.get(selection.id) : undefined
  const selectedGrammar =
    selection?.kind === 'grammar' ? grammarById.get(selection.id) : undefined
  const detail = (selectedVocab || selectedGrammar) && (
    <div data-testid="detail" className="relative">
      <button
        type="button"
        aria-label="關閉"
        className="absolute -top-1 -right-1 rounded-full bg-card p-2 text-muted hover:text-accent"
        onClick={() => setSelection(null)}
      >
        <Icon name="close" />
      </button>
      {selectedVocab && (
        <VocabDetail
          entry={selectedVocab}
          segments={segments}
          onSeek={seekTo}
        />
      )}
      {selectedGrammar && (
        <GrammarDetail
          entry={selectedGrammar}
          segments={segments}
          onSeek={seekTo}
        />
      )}
    </div>
  )

  return (
    <div
      ref={layoutRef}
      className="items-start gap-4 py-3 max-lg:portrait:pb-24 lg:flex lg:flex-wrap"
    >
      <div
        data-testid="video-column"
        className={
          // Below lg the column dissolves, so that the video can stay
          // in view while the rest of the page scrolls under it.
          `max-lg:contents ${
            videoWidth === null
              ? 'lg:min-w-0 lg:flex-1'
              : 'lg:w-(--video-width) lg:max-w-full lg:shrink-0'
          }`
        }
        style={{ '--video-width': `${videoWidth}px` } as CSSProperties}
      >
        {from && (
          <Link
            to={from}
            state={{ restore: true }}
            className="mb-2 inline-flex min-h-11 items-center gap-1 rounded-xl bg-accent-soft pr-4 pl-2.5 text-sm font-semibold text-accent hover:bg-line"
          >
            <Icon name="back" />
            回到剛才的位置
          </Link>
        )}
        <div
          ref={stageRef}
          className="@container relative aspect-video overflow-hidden rounded-2xl bg-black max-lg:z-10 max-lg:mx-auto max-lg:portrait:sticky max-lg:portrait:top-[env(safe-area-inset-top)] max-lg:landscape:w-[min(100%,calc((100dvh-1rem)*16/9))]"
        >
          <div
            ref={playerRef}
            data-testid="player"
            className="absolute inset-0 [&>iframe]:h-full [&>iframe]:w-full"
          />
          {error && (
            <div
              role="alert"
              className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/90 p-4 text-center text-white"
            >
              <p>{error}</p>
              {!download.local && download.running && (
                <p className="text-sm">
                  正在下載影片到本機…（
                  {Math.round(download.progress * 100)}%）
                </p>
              )}
              {!READ_ONLY && !download.local && !download.running && (
                <button
                  type="button"
                  className="min-h-11 rounded-xl bg-white px-5 font-semibold text-[#1a2042]"
                  onClick={download.start}
                >
                  下載影片到本機
                </button>
              )}
              {download.error && (
                <p className="text-sm text-white/80">{download.error}</p>
              )}
            </div>
          )}
          {current && hidden && fullscreen && (
            <div
              className={`pointer-events-none absolute inset-x-0 flex justify-center ${
                zhOnly && !atTop ? 'top-[12%]' : 'bottom-[14%]'
              }`}
            >
              <button
                type="button"
                className="pointer-events-auto min-h-12 rounded-xl bg-black/75 px-6 font-semibold text-white"
                onClick={reveal}
              >
                揭曉這一句
              </button>
            </div>
          )}
          {current &&
            (!hidden || zhOnly) &&
            (speaking || (listenFirst && !playing)) && (
              <SubtitleOverlay
                segment={current}
                grammar={currentGrammar}
                showKo={showKo && !hidden}
                showZh={showZh}
                atTop={atTop}
                selection={selection}
                onSelect={select}
              />
            )}
          {fullscreen && detail && (
            <div className="absolute top-4 right-4 max-h-[70%] w-88 max-w-[45%] overflow-y-auto rounded-xl bg-card p-4 shadow-2xl">
              {detail}
            </div>
          )}
        </div>

        {/* On an upright phone the player controls stay under the thumb. */}
        <div
          role="group"
          aria-label="播放控制"
          className="mt-3 flex items-center justify-center gap-1 rounded-2xl bg-card p-1.5 sm:gap-2 max-lg:portrait:fixed max-lg:portrait:inset-x-0 max-lg:portrait:bottom-0 max-lg:portrait:z-20 max-lg:portrait:mt-0 max-lg:portrait:justify-around max-lg:portrait:rounded-none max-lg:portrait:border-t max-lg:portrait:border-line max-lg:portrait:pb-[calc(0.375rem+env(safe-area-inset-bottom))]"
        >
          <Control
            icon="replay"
            label="重聽這句"
            shortcut="S 或 R"
            onClick={() => step(0)}
          />
          <Control
            icon="previous"
            label="上一句"
            shortcut="A 或 ←"
            onClick={() => step(-1)}
          />
          <button
            type="button"
            aria-label={playing ? '暫停' : '播放'}
            title="快捷鍵：空白鍵"
            className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-fill text-white transition-opacity hover:opacity-90"
            onClick={toggle}
          >
            <Icon name={playing ? 'pause' : 'play'} className="h-7 w-7" />
          </button>
          <Control
            icon="next"
            label="下一句"
            shortcut="D 或 →"
            onClick={() => step(1)}
          />
          <Control
            icon="loop"
            label="循環這句"
            shortcut="L"
            pressed={loopIndex !== null}
            onClick={toggleLoop}
          />
        </div>

        <div className="scroll-row -mx-4 mt-3 flex items-center gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:px-0">
          <Toggle
            label="先聽再看"
            checked={listenFirst}
            onChange={changeListenFirst}
          />
          {starred.length > 0 && (
            <Toggle
              label={`只聽難句 ${starred.length}`}
              checked={starsOnly}
              onChange={setStarsWanted}
            />
          )}
          <select
            aria-label="播放速度"
            value={speed}
            className={`min-h-10 shrink-0 rounded-full px-3 text-base lg:text-sm ${
              speed === 1
                ? 'bg-card text-muted'
                : 'bg-accent-soft font-semibold text-accent'
            }`}
            onChange={(event) => {
              const next = Number(event.target.value)
              setSpeed(next)
              saveSpeed(next)
            }}
          >
            {SPEEDS.map((value) => (
              <option key={value} value={value}>
                {value === 1 ? '原速' : `${value} 倍速`}
              </option>
            ))}
          </select>
          <Toggle label="韓文字幕" checked={showKo} onChange={setShowKo} />
          <Toggle label="中文字幕" checked={showZh} onChange={setShowZh} />
          {!listenFirst && (
            <Toggle
              label="每句暫停"
              checked={pauseEach}
              onChange={setPauseEach}
            />
          )}
          <Toggle label="字幕置頂" checked={atTop} onChange={setAtTop} />
          {CAN_FULLSCREEN && (
            <button
              type="button"
              className="ml-auto inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full bg-card px-3.5 text-sm whitespace-nowrap text-muted hover:text-ink"
              onClick={toggleFullscreen}
            >
              <Icon name="expand" className="h-4 w-4" />
              全螢幕
            </button>
          )}
        </div>
        <p className="mt-2 text-xs text-muted">
          {listenFirst
            ? '先聽再看：每句播完會暫停，聽完再揭曉韓文，按播放聽下一句。開著中文字幕，就能先看中文試著翻成韓文。'
            : '點字幕裡的單字或文法標籤，影片會暫停並顯示解說。'}
          <span className="hidden lg:inline">
            拖曳影片右邊的直條可以調整影片大小。快捷鍵：空白鍵
            播放／暫停，A 上一句，S 重聽這句，D 下一句（← R →
            也可以），L 循環這句，P 每句暫停，W 揭曉這一句，F 加入難句，Esc 關閉解說。
          </span>
          {download.local && ' 這部影片播放的是下載到本機的檔案。'}
          {video.transcript_source === 'whisper' &&
            ' 這部影片的韓文字幕由本機語音辨識產生，可能有錯字。'}
          {video.transcript_source === 'screen' &&
            ' 這部影片的韓文字幕從影片畫面讀取，可能有錯字。'}
        </p>
      </div>

      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="調整影片大小"
        title="拖曳調整影片大小，按兩下恢復預設"
        className="hidden w-2 shrink-0 cursor-col-resize touch-none self-stretch rounded-full bg-line transition-colors hover:bg-accent active:bg-accent lg:block"
        onPointerDown={(event) =>
          event.currentTarget.setPointerCapture(event.pointerId)
        }
        onPointerMove={resizeVideo}
        onPointerUp={() => saveVideoWidth(videoWidth)}
        onDoubleClick={resetVideoWidth}
      />

      <aside
        className={`mt-4 space-y-3 lg:mt-0 ${
          videoWidth === null ? 'lg:w-96 lg:shrink-0' : 'lg:min-w-80 lg:flex-1'
        }`}
      >
        {detail && !fullscreen && (
          <div className="rounded-2xl bg-card p-4 ring-2 ring-accent/40 sm:p-5">
            {detail}
          </div>
        )}

        <div className="rounded-2xl bg-card p-2">
          <div className="flex rounded-xl bg-paper p-1">
            {(
              [
                ['sentence', '這一句'],
                ['transcript', '逐字稿'],
                ['stars', starred.length ? `難句 ${starred.length}` : '難句'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={`min-h-10 flex-1 rounded-lg text-sm font-semibold ${
                  panelTab === value
                    ? 'bg-card text-ink'
                    : 'text-muted hover:text-ink'
                }`}
                onClick={() => setPanelTab(value)}
              >
                {label}
              </button>
            ))}
          </div>

          {panelTab === 'sentence' && current && hidden && (
            <div className="flex flex-col items-center px-3 pt-8 pb-3 text-center">
              <span className="grid h-14 w-14 place-items-center rounded-full bg-accent-soft text-accent">
                <Icon name="ear" className="h-7 w-7" />
              </span>
              <p className="mt-3 text-lg font-bold">
                {zhOnly ? current.zh : '先聽，猜猜看在說什麼'}
              </p>
              <p className="mt-1 text-sm text-muted">
                {zhOnly
                  ? '試著翻成韓文，再揭曉對答案。'
                  : '聽不清楚就按「重聽這句」。'}
              </p>
              <button
                type="button"
                title="快捷鍵：W"
                className="mt-6 min-h-13 w-full rounded-xl bg-fill font-semibold text-white hover:opacity-90"
                onClick={reveal}
              >
                揭曉這一句
              </button>
              <button
                type="button"
                aria-pressed={stars.has(starId(video.id, current))}
                title="快捷鍵：F"
                className={`mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold ${
                  stars.has(starId(video.id, current))
                    ? 'bg-accent-soft text-accent [&_path]:fill-current'
                    : 'bg-paper text-muted hover:text-accent'
                }`}
                onClick={toggleStar}
              >
                <Icon name="star" />
                {stars.has(starId(video.id, current)) ? '已加入難句' : '聽不出來，加入難句'}
              </button>
            </div>
          )}
          {panelTab === 'sentence' && current && !hidden && (
            <div className="px-2 pt-4 pb-2 sm:px-3">
              <div className="flex items-start gap-2">
                <p className="min-w-0 flex-1 text-[1.35rem] leading-relaxed font-semibold">
                  <KoText
                    tokens={current.tokens}
                    selectedWord={selectedVocab?.id}
                    onWord={selectWord}
                  />
                </p>
                <StarButton
                  starred={stars.has(starId(video.id, current))}
                  onChange={toggleStar}
                />
                <span className="mt-1.5">
                  <HaruButton
                    label="收藏句子到 Haru"
                    text={current.ko}
                    card={(video) => sentenceCard(current, video)}
                  />
                </span>
              </div>
              <div className="mt-1 flex items-start gap-2">
                <p className="min-w-0 flex-1 pt-1.5 text-muted">{current.zh}</p>
                <SentenceTools key={current.id} segment={current} />
              </div>

              {currentWords.length > 0 && (
                <>
                  <h3 className="mt-5 mb-1 text-xs font-semibold text-muted">
                    單字
                  </h3>
                  <ul>
                    {currentWords.map((entry) => (
                      <li key={entry.id} className="flex items-center gap-1">
                        <button
                          type="button"
                          className="flex min-w-0 flex-1 min-h-11 items-center gap-2 rounded-lg px-1.5 text-left hover:bg-paper"
                          onClick={() => selectWord(entry.id)}
                        >
                          <span
                            lang="ko"
                            className={`shrink-0 ${
                              known.has(entry.id)
                                ? 'text-muted'
                                : 'font-semibold text-leaf'
                            }`}
                          >
                            {entry.word}
                          </span>
                          <span lang="ko" className="text-xs text-muted">
                            {entry.reading}
                          </span>
                          <span className="truncate text-sm text-muted">
                            {entry.meaning}
                          </span>
                        </button>
                        <HaruButton
                          label="收藏單字到 Haru"
                          card={(video) => vocabCard(entry, video.url)}
                        />
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {currentGrammar.length > 0 && (
                <>
                  <h3 className="mt-5 mb-1 text-xs font-semibold text-muted">
                    文法
                  </h3>
                  <ul>
                    {currentGrammar.map((entry) => (
                      <li key={entry.id} className="flex items-center gap-1">
                        <button
                          type="button"
                          className="flex min-w-0 flex-1 min-h-11 items-center gap-2 rounded-lg px-1.5 text-left hover:bg-paper"
                          onClick={() =>
                            select({ kind: 'grammar', id: entry.id })
                          }
                        >
                          <span
                            lang="ko"
                            className="shrink-0 font-semibold text-plum"
                          >
                            {entry.pattern}
                          </span>
                          <span className="truncate text-sm text-muted">
                            {entry.meaning}
                          </span>
                        </button>
                        <HaruButton
                          label="收藏文法到 Haru"
                          card={(video) => grammarCard(entry, video.url)}
                        />
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

          {panelTab === 'stars' && starred.length === 0 && (
            <p className="px-4 py-8 text-center text-sm text-muted">
              還沒有難句。聽不出來的句子按星號，就會收在這裡，之後可以只聽這些句子。
            </p>
          )}
          {panelTab === 'stars' && starred.length > 0 && (
            <TranscriptList
              segments={starredSegments}
              activeIndex={starred.indexOf(currentIndex)}
              follow={playing}
              selectedWord={selectedVocab?.id}
              onSeek={seekTo}
              onWord={selectWord}
              className="max-h-[50dvh] overflow-y-auto p-2 lg:max-h-[60vh]"
            />
          )}
          {panelTab === 'stars' && (
            <Link
              to="/stars?tab=sentences"
              className="flex min-h-11 items-center justify-center text-sm font-semibold text-accent hover:underline"
            >
              所有影片的難句 →
            </Link>
          )}
          {panelTab === 'transcript' && (
            <TranscriptList
              segments={segments}
              activeIndex={currentIndex}
              follow={playing}
              selectedWord={selectedVocab?.id}
              onSeek={seekTo}
              onWord={selectWord}
              className="max-h-[50dvh] overflow-y-auto p-2 lg:max-h-[60vh]"
            />
          )}
        </div>
      </aside>
    </div>
  )
}
