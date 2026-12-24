import { useEffect, useRef, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import {
  haruAvailable,
  haruLink,
  saveToHaru,
  type CardVideo,
  type HaruCard,
} from '../lib/haru'
import { READ_ONLY } from '../lib/site'
import type { ReadyVideo } from '../types/video'

interface Props {
  /** Build the card; the video gives its link and explanations. */
  card: (video: CardVideo) => HaruCard
  /** What is saved, for the accessible name: 「收藏句子到 Haru」. */
  label: string
  /** The sentence to save. Haru takes only text with Korean in it. */
  text?: string
}

type State = 'idle' | 'saving' | 'saved' | 'error'

const MISSING =
  '沒有連上 Haru 擴充功能。請到擴充功能頁重新載入 Haru（1.18.9 以上），再重新整理這一頁。'
const NOTE_MS = 5000

/**
 * Save to Haru. The extension answers only pages on this computer or its
 * network, so the hosted copy opens Haru with the card instead.
 */
export default function HaruButton(props: Props) {
  if (props.text !== undefined && !/[가-힣]/.test(props.text)) {
    return null
  }
  return READ_ONLY ? <OpenButton {...props} /> : <SaveButton {...props} />
}

function useCard(build: Props['card']) {
  const video = useOutletContext<ReadyVideo | undefined>()
  return () =>
    build(video ?? { url: location.href, vocabulary: [], grammar: [] })
}

function OpenButton({ card, label }: Props) {
  const build = useCard(card)
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="inline-flex min-h-9 shrink-0 items-center gap-0.5 rounded-full border border-line px-2.5 text-xs text-muted hover:border-accent hover:bg-accent-soft hover:text-accent"
      onClick={(event) => {
        event.stopPropagation()
        // Built on the click: a page has hundreds of these. The name makes
        // the next card reuse the same tab.
        window.open(haruLink(build()), 'haru')
      }}
    >
      <span aria-hidden="true">＋ Haru</span>
    </button>
  )
}

function SaveButton({ card, label }: Props) {
  const build = useCard(card)
  const [state, setState] = useState<State>('idle')
  const [message, setMessage] = useState('')
  const [note, setNote] = useState(false)
  const timer = useRef(0)

  useEffect(() => () => clearTimeout(timer.current), [])

  function report(next: State, text: string) {
    setState(next)
    setMessage(text)
    setNote(true)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setNote(false), NOTE_MS)
  }

  async function save() {
    setState('saving')
    try {
      if (!(await haruAvailable())) {
        report('error', MISSING)
        return
      }
      const result = await saveToHaru([build()])
      report(
        'saved',
        result.syncWarning ||
          (result.added > 0 ? '已收藏到 Haru' : '已收藏過了'),
      )
    } catch (error) {
      report('error', error instanceof Error ? error.message : '收藏失敗')
    }
  }

  const icon = { idle: '＋', saving: '…', saved: '✓', error: '!' }[state]
  return (
    <span className="relative inline-flex shrink-0">
      <button
        type="button"
        aria-label={label}
        title={message || label}
        disabled={state === 'saving'}
        className={`inline-flex min-h-9 items-center justify-center gap-0.5 rounded-full border px-2.5 text-xs transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent ${
          state === 'error'
            ? 'border-red-300 text-red-600'
            : state === 'saved'
              ? 'border-accent/40 text-accent'
              : 'border-line text-muted'
        }`}
        onClick={(event) => {
          event.stopPropagation()
          void save()
        }}
      >
        <span aria-hidden="true">{icon}</span>
        <span aria-hidden="true">Haru</span>
      </button>
      {note && (
        <span
          role="status"
          className={`absolute top-full right-0 z-20 mt-1 w-max max-w-64 rounded-lg px-2 py-1 text-xs shadow-lg ${
            state === 'error' ? 'bg-red-600 text-white' : 'bg-ink text-paper'
          }`}
        >
          {message}
        </span>
      )}
    </span>
  )
}
