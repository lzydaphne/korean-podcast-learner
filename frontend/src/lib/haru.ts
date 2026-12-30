import type {
  Example,
  GrammarEntry,
  ReadyVideo,
  Segment,
  VocabEntry,
} from '../types/video'

/** What a card needs from its video: the link and the explanations. */
export type CardVideo = Pick<ReadyVideo, 'url' | 'vocabulary' | 'grammar'>

/** A card for Haru, the user's flashcard site. */
export interface HaruCard {
  korean: string
  chinese: string
  notes: string
  /** Haru's 收藏類型: 句子, 文法, or 單字. */
  kind: 'sentence' | 'grammar' | 'vocabulary'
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
