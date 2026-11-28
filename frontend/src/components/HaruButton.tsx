import { useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { haruAvailable, saveToHaru, type HaruCard } from '../lib/haru'
import type { ReadyVideo } from '../types/video'

interface Props {
  /** Build the card from the link of the video. */
  card: (url: string) => HaruCard
  /** What is saved, for the accessible name: 「收藏句子到 Haru」. */
  label: string
}

type State = 'idle' | 'saving' | 'saved' | 'error'

/** Save to Haru, the flashcard extension. Hidden when it is not there. */
export default function HaruButton({ card, label }: Props) {
  const video = useOutletContext<ReadyVideo | undefined>()
  const [available, setAvailable] = useState(false)
  const [state, setState] = useState<State>('idle')
  const [message, setMessage] = useState('')

  useEffect(() => {
    let live = true
    void haruAvailable().then((value) => {
      if (live) {
        setAvailable(value)
      }
    })
    return () => {
      live = false
    }
  }, [])

  if (!available) {
    return null
  }

  async function save() {
    setState('saving')
    try {
      const url = video?.url || location.href
      const result = await saveToHaru([card(url)])
      setState('saved')
      setMessage(
        result.syncWarning ||
          (result.added > 0 ? '已收藏到 Haru' : '已收藏過了'),
      )
    } catch (error) {
      setState('error')
      setMessage(error instanceof Error ? error.message : '收藏失敗')
    }
  }

  const icon = { idle: '＋', saving: '…', saved: '✓', error: '!' }[state]
  return (
    <button
      type="button"
      aria-label={label}
      title={message || label}
      disabled={state === 'saving'}
      className={`inline-flex h-6 shrink-0 items-center justify-center gap-0.5 rounded-full px-1.5 text-xs transition-colors hover:bg-accent-soft hover:text-accent ${
        state === 'error' ? 'text-red-600' : 'text-muted'
      } ${state === 'saved' ? 'text-accent' : ''}`}
      onClick={(event) => {
        event.stopPropagation()
        void save()
      }}
    >
      <span aria-hidden="true">{icon}</span>
      <span aria-hidden="true">Haru</span>
    </button>
  )
}
