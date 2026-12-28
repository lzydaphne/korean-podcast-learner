/** TOPIK levels, the easiest first. */
export const LEVELS = ['1級', '2級', '3級', '4級', '5級', '6級'] as const
export type Level = (typeof LEVELS)[number]

export interface Token {
  /** Surface form, as written in the sentence. */
  s: string
  /** Id of the vocabulary entry, present for explained words. */
  v?: string
}

export interface Segment {
  id: number
  start: number
  end: number
  ko: string
  zh: string
  tokens: Token[]
  /** Ids of the grammar entries that appear in this sentence. */
  grammar: string[]
}

export interface Example {
  ko: string
  zh: string
}

export interface VocabEntry {
  id: string
  word: string
  /** Pronunciation in Hangul, for example [조타] for 좋다. */
  reading: string
  /** The Chinese characters of a Sino-Korean word, or ''. */
  hanja: string
  pos: string
  level: Level
  meaning: string
  usage: string
  example: Example
  count: number
  segments: number[]
}

export interface GrammarOccurrence {
  segment: number
  /** The part of the sentence that uses the pattern, or ''. */
  text: string
}

export interface GrammarEntry {
  id: string
  pattern: string
  level: Level
  meaning: string
  explanation: string
  usage: string
  examples: Example[]
  occurrences: GrammarOccurrence[]
}

export type VideoStatus = 'queued' | 'processing' | 'ready' | 'failed'

/** Where a scene begins. It lasts until the next one. */
export interface SceneStart {
  start: number
  scene: string
}

export interface VideoMeta {
  id: string
  url: string
  title: string
  channel: string
  duration: number
  thumbnail: string
  created_at: number
  status: VideoStatus
  stage: string
  progress: number
  error: string
  transcript_source?: 'youtube' | 'whisper' | 'screen'
  counts?: { segments: number; vocabulary: number; grammar: number }
  /** The name of its folder. Missing or '' is no folder. */
  folder?: string
  /** In order. Missing or empty in a video that was not sorted by scene. */
  scenes?: SceneStart[]
  /** A copy of the video is on this computer and is the one to play. */
  local_video?: boolean
  /** A download asked for after the analysis: its state and progress. */
  video_download?: '' | 'running' | 'failed'
  video_progress?: number
  video_error?: string
}

export interface Video extends VideoMeta {
  segments?: Segment[]
  vocabulary?: VocabEntry[]
  grammar?: GrammarEntry[]
}

export interface ReadyVideo extends VideoMeta {
  segments: Segment[]
  vocabulary: VocabEntry[]
  grammar: GrammarEntry[]
}

export type Selection =
  | { kind: 'vocab'; id: string }
  | { kind: 'grammar'; id: string }
