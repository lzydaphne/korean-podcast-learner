import { useEffect, useRef, useState } from 'react'
import { askUrl } from '../lib/ask'
import { copyText } from '../lib/clipboard'
import type { Segment } from '../types/video'
import Icon from './Icon'

const NOTE_MS = 2000
const LABELS = {
  idle: '複製韓文句子',
  copied: '已複製',
  failed: '無法複製，請長按句子自己選取',
}

/** Copy a sentence, or ask ChatGPT about it. */
export default function SentenceTools({ segment }: { segment: Segment }) {
  const [state, setState] = useState<keyof typeof LABELS>('idle')
  const timer = useRef(0)

  useEffect(() => () => clearTimeout(timer.current), [])

  async function copy() {
    let next: typeof state = 'copied'
    try {
      await copyText(segment.ko)
    } catch {
      next = 'failed'
    }
    setState(next)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setState('idle'), NOTE_MS)
  }

  return (
    <span className="relative inline-flex shrink-0 items-center">
      <button
        type="button"
        aria-label={LABELS.idle}
        title={LABELS.idle}
        className={`grid h-9 w-9 place-items-center rounded-full hover:bg-accent-soft hover:text-accent ${
          state === 'copied' ? 'text-accent' : 'text-muted'
        }`}
        onClick={() => void copy()}
      >
        <Icon
          name={state === 'copied' ? 'check' : 'copy'}
          className="h-4.5 w-4.5"
        />
      </button>
      <a
        href={askUrl(segment)}
        target="_blank"
        rel="noreferrer"
        aria-label="用 ChatGPT 問這一句"
        title="用 ChatGPT 問這一句"
        className="inline-flex h-9 items-center rounded-full px-1.5 text-xs font-semibold text-muted hover:bg-accent-soft hover:text-accent"
      >
        GPT
      </a>
      {state !== 'idle' && (
        <span
          role="status"
          className={`absolute top-full right-0 z-20 mt-1 w-max max-w-64 rounded-lg px-2 py-1 text-xs shadow-lg ${
            state === 'failed' ? 'bg-red-600 text-white' : 'bg-ink text-paper'
          }`}
        >
          {LABELS[state]}
        </span>
      )}
    </span>
  )
}
