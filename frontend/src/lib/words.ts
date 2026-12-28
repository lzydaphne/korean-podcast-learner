import type {
  GrammarEntry,
  Level,
  SceneStart,
  Segment,
  VocabEntry,
} from '../types/video'
import { mainScene, sceneAt } from './scenes'

/** A word of one video belongs in that video's own list. */
const MIN_VIDEOS = 2

/** A video that uses a card, and when it is first said there. */
export interface Place {
  id: string
  start: number
}

export interface CommonWord {
  id: string
  word: string
  reading: string
  hanja: string
  meaning: string
  level: Level
  /** Its uses in all videos together. */
  count: number
  videos: Place[]
  /** The scene it is used in most, or '' when no video has scenes. */
  scene: string
}

export interface CommonGrammar {
  id: string
  pattern: string
  meaning: string
  level: Level
  count: number
  videos: Place[]
}

/** The words and grammar of all videos, each once. */
export interface Cards {
  words: CommonWord[]
  grammar: CommonGrammar[]
}

export interface Source {
  id: string
  scenes?: SceneStart[]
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
  grammar: Pick<
    GrammarEntry,
    'pattern' | 'meaning' | 'level' | 'occurrences'
  >[]
}

/**
 * Names a grammar pattern in every video. The `id` of an entry counts from
 * g1 in each video, so it cannot.
 */
export function grammarKey({ pattern }: Pick<GrammarEntry, 'pattern'>) {
  return pattern.replace(/\s+/g, '')
}

interface Card {
  id: string
  count: number
  videos: Place[]
}

function add<T extends Card>(cards: Map<string, T>, card: T) {
  const known = cards.get(card.id)
  if (!known) {
    cards.set(card.id, card)
    return
  }
  known.count += card.count
  // One video can explain the same pattern twice.
  const [place] = card.videos
  const same = known.videos.find(({ id }) => id === place.id)
  if (same) {
    same.start = Math.min(same.start, place.start)
  } else {
    known.videos.push(place)
  }
}

const byVideos = (a: Card, b: Card) =>
  b.videos.length - a.videos.length || b.count - a.count

/**
 * The cards of all videos, those of the most videos first. The explanation
 * comes from the first video that has the card.
 */
export function collectCards(videos: Source[]): Cards {
  const words = new Map<string, CommonWord>()
  const grammar = new Map<string, CommonGrammar>()
  // How many sentences each scene has, and how many of them use a word.
  const sizes = new Map<string, number>()
  const uses = new Map<string, Map<string, number>>()
  const addOne = (counts: Map<string, number>, scene: string) =>
    counts.set(scene, (counts.get(scene) ?? 0) + 1)
  for (const video of videos) {
    const place = (segment: number | undefined) => ({
      id: video.id,
      start: video.segments[segment ?? 0]?.start ?? 0,
    })
    const scenes = video.segments.map(({ start }) =>
      sceneAt(video.scenes, start),
    )
    for (const scene of scenes) {
      addOne(sizes, scene)
    }
    for (const entry of video.vocabulary) {
      const { id, word, reading, hanja, meaning, level, count } = entry
      add(words, {
        id,
        word,
        reading,
        hanja,
        meaning,
        level,
        count,
        videos: [place(entry.segments[0])],
        scene: '',
      })
      const used = uses.get(id) ?? new Map<string, number>()
      uses.set(id, used)
      for (const segment of entry.segments) {
        addOne(used, scenes[segment] ?? '')
      }
    }
    for (const entry of video.grammar) {
      const { pattern, meaning, level, occurrences } = entry
      add(grammar, {
        id: grammarKey(entry),
        pattern,
        meaning,
        level,
        count: occurrences.length,
        videos: [place(occurrences[0]?.segment)],
      })
    }
  }
  for (const word of words.values()) {
    word.scene = mainScene(uses.get(word.id)!, sizes)
  }
  return {
    words: [...words.values()].sort(byVideos),
    grammar: [...grammar.values()].sort(byVideos),
  }
}

/** Whether several videos share the card. */
export const isShared = (card: Pick<Card, 'videos'>) =>
  card.videos.length >= MIN_VIDEOS
