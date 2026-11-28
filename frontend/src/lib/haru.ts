import type {
  Example,
  GrammarEntry,
  ReadyVideo,
  Segment,
  VocabEntry,
} from '../types/video'

/** What a card needs from its video: the link and the explanations. */
export type CardVideo = Pick<
  ReadyVideo,
  'url' | 'segments' | 'vocabulary' | 'grammar'
>

/** A card for Haru, the user's flashcard extension. */
export interface HaruCard {
  korean: string
  chinese: string
  notes: string
  /** Haru's 收藏類型: 句子, 文法, or 單字. */
  kind: 'sentence' | 'grammar' | 'vocabulary'
  /** Example sentences, each with its own play button in Haru. */
  examples?: HaruExample[]
  /** The fields of a 單字 card. */
  vocabulary?: HaruVocabulary
  /** Where the card came from: the video, at the sentence. */
  source: string
}

/** Haru's word fields. The cloze hides `answer` in `exampleKorean`. */
export interface HaruVocabulary {
  original: string
  partOfSpeech: string
  collocation: string
  exampleKorean: string
  exampleChinese: string
  cloze: string
  answer: string
}

export interface HaruExample {
  korean: string
  chinese: string
  /** The moment of the video that says it. */
  source?: string
}

/** Haru keeps at most this many examples on a card. */
export const MAX_EXAMPLES = 10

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

/** A sentence, with the explanations of its words and grammar. */
export function sentenceCard(segment: Segment, video: CardVideo): HaruCard {
  // In the order of the sentence, each word once.
  const ids = new Set(segment.tokens.map((token) => token.v))
  const words = [...ids]
    .map((id) => video.vocabulary.find((entry) => entry.id === id))
    .filter((entry): entry is VocabEntry => !!entry)
    .map((entry) =>
      [
        `${entry.word} ${entry.reading}：${entry.meaning}`,
        entry.usage && `  用法：${entry.usage}`,
      ]
        .filter(Boolean)
        .join('\n'),
    )
  const grammar = segment.grammar
    .map((id) => video.grammar.find((entry) => entry.id === id))
    .filter((entry): entry is GrammarEntry => !!entry)
    .map((entry) =>
      [
        `${entry.pattern}：${entry.meaning}`,
        entry.usage && `  接續：${entry.usage}`,
        entry.explanation && `  說明：${entry.explanation}`,
      ]
        .filter(Boolean)
        .join('\n'),
    )
  const notes = [
    words.length > 0 && `單字\n${words.join('\n')}`,
    grammar.length > 0 && `文法\n${grammar.join('\n')}`,
  ]
  return {
    korean: segment.ko,
    chinese: segment.zh,
    notes: notes.filter(Boolean).join('\n\n'),
    kind: 'sentence',
    source: sourceAt(video.url, segment.start),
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

/** A 單字 card, with the word fields that Haru quizzes on. */
export function vocabCard(entry: VocabEntry, url: string): HaruCard {
  const { ko, zh } = entry.example
  // The cloze needs the word as written; a conjugated form has none.
  const present = !!entry.word && ko.includes(entry.word)
  return {
    korean: entry.word,
    chinese: entry.meaning,
    notes: [entry.reading, entry.hanja, entry.level].filter(Boolean).join(' · '),
    kind: 'vocabulary',
    vocabulary: {
      original: entry.word,
      partOfSpeech: entry.pos,
      collocation: entry.usage,
      exampleKorean: ko,
      exampleChinese: zh,
      cloze: present ? ko.replace(entry.word, '___') : '',
      answer: present ? entry.word : '',
    },
    source: url,
  }
}

/**
 * A 文法 card. Its examples are the sentences of the video that use the
 * pattern, in order and linked to their moment, then the written examples.
 */
export function grammarCard(entry: GrammarEntry, video: CardVideo): HaruCard {
  const heard = entry.occurrences
    .map(({ segment }) => video.segments.find((s) => s.id === segment))
    .filter((segment): segment is Segment => !!segment)
    .map((segment) => ({
      korean: segment.ko,
      chinese: segment.zh,
      source: sourceAt(video.url, segment.start),
    }))
  const written = entry.examples.map((e) => ({ korean: e.ko, chinese: e.zh }))
  const seen = new Set<string>()
  const examples = [...heard, ...written]
    .filter((e) => !seen.has(e.korean) && !!seen.add(e.korean))
    .slice(0, MAX_EXAMPLES)
  const notes = [
    entry.level,
    entry.usage && `接續：${entry.usage}`,
    entry.explanation && `說明：${entry.explanation}`,
  ]
  return {
    korean: entry.pattern,
    chinese: entry.meaning,
    notes: notes.filter(Boolean).join('\n'),
    kind: 'grammar',
    examples,
    source: video.url,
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
