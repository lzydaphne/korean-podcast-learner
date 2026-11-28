import type {
  Example,
  GrammarEntry,
  Segment,
  VocabEntry,
} from '../types/video'

/** A card for Haru, the user's flashcard extension. */
export interface HaruCard {
  korean: string
  chinese: string
  notes: string
  kind: 'sentence' | 'grammar'
  /** Where the card came from: the video, at the sentence. */
  source: string
}

export interface HaruResult {
  added: number
  duplicates: number
  syncWarning: string
}

const PAGE = 'korean-podcast-learner'
const EXTENSION = 'haru-podcast-bridge'
const HELLO_MS = 1500
const CAPTURE_MS = 30000

/** The video link that starts at `seconds`, or the link itself. */
export function sourceAt(url: string, seconds?: number): string {
  if (seconds === undefined) {
    return url
  }
  try {
    const link = new URL(url)
    link.searchParams.set('t', `${Math.floor(seconds)}s`)
    return link.href
  } catch {
    return url
  }
}

export function sentenceCard(segment: Segment, url: string): HaruCard {
  return {
    korean: segment.ko,
    chinese: segment.zh,
    notes: '',
    kind: 'sentence',
    source: sourceAt(url, segment.start),
  }
}

/** An example sentence of a word or grammar entry. */
export function exampleCard(
  example: Example,
  about: string,
  url: string,
): HaruCard {
  return {
    korean: example.ko,
    chinese: example.zh,
    notes: `例句：${about}`,
    kind: 'sentence',
    source: url,
  }
}

export function vocabCard(entry: VocabEntry, url: string): HaruCard {
  const head = [entry.reading, entry.hanja, entry.pos, entry.level]
    .filter(Boolean)
    .join(' · ')
  const notes = [
    head,
    entry.usage && `用法：${entry.usage}`,
    entry.example.ko && `例句：${entry.example.ko}\n${entry.example.zh}`,
  ]
  return {
    korean: entry.word,
    chinese: entry.meaning,
    notes: notes.filter(Boolean).join('\n'),
    kind: 'sentence',
    source: url,
  }
}

export function grammarCard(entry: GrammarEntry, url: string): HaruCard {
  const examples = entry.examples.map((e) => `${e.ko}\n${e.zh}`)
  const notes = [
    entry.level,
    entry.usage && `接續：${entry.usage}`,
    entry.explanation && `說明：${entry.explanation}`,
    examples.length > 0 && `例句：\n${examples.join('\n')}`,
  ]
  return {
    korean: entry.pattern,
    chinese: entry.meaning,
    notes: notes.filter(Boolean).join('\n'),
    kind: 'grammar',
    source: url,
  }
}

interface BridgeReply {
  source?: string
  id?: string
  type?: string
  ready?: boolean
  error?: string
  added?: number
  duplicates?: number
  syncWarning?: string
}

let counter = 0

/** Send one message to the extension and wait for its reply. */
function ask(
  message: object,
  timeout: number,
): Promise<BridgeReply | null> {
  const id = `${Date.now()}-${++counter}`
  return new Promise((resolve) => {
    const done = (value: BridgeReply | null) => {
      window.removeEventListener('message', listen)
      clearTimeout(timer)
      resolve(value)
    }
    const listen = (event: MessageEvent<BridgeReply>) => {
      const data = event.data
      if (
        event.source === window &&
        data?.source === EXTENSION &&
        data.id === id
      ) {
        done(data)
      }
    }
    const timer = setTimeout(() => done(null), timeout)
    window.addEventListener('message', listen)
    window.postMessage({ source: PAGE, id, ...message }, location.origin)
  })
}

let detected: Promise<boolean> | null = null

/**
 * Whether the Haru extension is installed with the podcast bridge. A miss is
 * not kept: the extension may be turned on after the page was opened.
 */
export function haruAvailable(): Promise<boolean> {
  detected ??= ask({ type: 'hello' }, HELLO_MS).then((reply) => {
    if (!reply?.ready) {
      detected = null
    }
    return !!reply?.ready
  })
  return detected
}

/** Save cards to Haru. Call it from a click: the extension checks. */
export async function saveToHaru(cards: HaruCard[]): Promise<HaruResult> {
  const reply = await ask({ type: 'capture', cards }, CAPTURE_MS)
  if (!reply) {
    throw new Error('Haru 沒有回應，請確認擴充功能已啟用。')
  }
  if (reply.error) {
    throw new Error(reply.error)
  }
  return {
    added: reply.added ?? 0,
    duplicates: reply.duplicates ?? 0,
    syncWarning: reply.syncWarning ?? '',
  }
}
