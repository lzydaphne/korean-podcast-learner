import type { Level, Segment, VocabEntry } from '../types/video'

/** A word of one video belongs in that video's own list. */
const MIN_VIDEOS = 2

export interface CommonWord {
  id: string
  word: string
  reading: string
  hanja: string
  meaning: string
  level: Level
  /** Its uses in all videos together. */
  count: number
  /** Each video that uses it, and when it is first said there. */
  videos: { id: string; start: number }[]
}

interface Source {
  id: string
  segments: Pick<Segment, 'start'>[]
  vocabulary: Pick<
    VocabEntry,
    | 'id'
    | 'word'
    | 'reading'
    | 'hanja'
    | 'meaning'
    | 'level'
    | 'count'
    | 'segments'
  >[]
}

/**
 * The words that several videos share, those of the most videos first. The
 * explanation comes from the first video that has the word.
 */
export function collectWords(videos: Source[]): CommonWord[] {
  const words = new Map<string, CommonWord>()
  for (const video of videos) {
    for (const entry of video.vocabulary) {
      const use = {
        id: video.id,
        start: video.segments[entry.segments[0]]?.start ?? 0,
      }
      const known = words.get(entry.id)
      if (known) {
        known.count += entry.count
        known.videos.push(use)
      } else {
        const { id, word, reading, hanja, meaning, level, count } = entry
        words.set(id, {
          id,
          word,
          reading,
          hanja,
          meaning,
          level,
          count,
          videos: [use],
        })
      }
    }
  }
  return [...words.values()]
    .filter((word) => word.videos.length >= MIN_VIDEOS)
    .sort((a, b) => b.videos.length - a.videos.length || b.count - a.count)
}
