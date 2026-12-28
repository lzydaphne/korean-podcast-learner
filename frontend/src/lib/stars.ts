import type { Segment } from '../types/video'
import { readSet, replaceSet } from './storedSet'
import type { StarSort } from './starSort'

/** Reports this close before a sentence count as having reached it. */
const EARLY = 1.5

/** The starred (hard) sentences of all videos, by `starId`. */
export const STARRED_SENTENCES = 'starred-sentences'

/** Each video had its own set of start times under this prefix. */
const OLD_KEY = 'stars:'
const BACKUP_KEY = 'stars-old:'

/**
 * A sentence is stored by its start time. Its id is only a position in the
 * list, which another analysis of the video can shift.
 */
export const starId = (videoId: string, segment: Segment) =>
  `${videoId}|${segment.start}`

function readList(key: string): string[] {
  try {
    const items: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(items)
      ? items.filter((item) => typeof item === 'string')
      : []
  } catch {
    return []
  }
}

/**
 * Move the sets of the single videos into the one of all videos. The old
 * sets stay as a backup under another name, so that a star that is removed
 * later does not return.
 */
export function importOldStars() {
  const keys = Object.keys(localStorage).filter((key) =>
    key.startsWith(OLD_KEY),
  )
  if (keys.length === 0) {
    return
  }
  const stars = new Set(readSet(STARRED_SENTENCES))
  for (const key of keys) {
    for (const start of readList(key)) {
      stars.add(`${key.slice(OLD_KEY.length)}|${start}`)
    }
  }
  // It throws when the storage is full, and then the old sets stay.
  replaceSet(STARRED_SENTENCES, stars)
  for (const key of keys) {
    const backup = BACKUP_KEY + key.slice(OLD_KEY.length)
    const starts = new Set([...readList(backup), ...readList(key)])
    localStorage.setItem(backup, JSON.stringify([...starts]))
    localStorage.removeItem(key)
  }
}

export interface StarredVideo {
  id: string
  /** Start times of its starred sentences, in the order of the video. */
  starts: number[]
}

/**
 * The starred sentences by video. The video with the latest star is first,
 * or the one with the earliest star when `sort` is 'oldest'.
 */
export function groupByVideo(
  stars: ReadonlySet<string>,
  sort: StarSort,
): StarredVideo[] {
  const videos = new Map<string, number[]>()
  const ids = [...stars]
  for (const id of sort === 'oldest' ? ids : ids.reverse()) {
    const [video, start] = id.split('|')
    if (video && start && Number.isFinite(Number(start))) {
      videos.set(video, [...(videos.get(video) ?? []), Number(start)])
    }
  }
  return [...videos].map(([id, starts]) => ({
    id,
    starts: starts.sort((a, b) => a - b),
  }))
}

/** The indices of the starred sentences, in the order of the video. */
export function starredIndices(
  videoId: string,
  segments: Segment[],
  stars: ReadonlySet<string>,
): number[] {
  return segments.flatMap((segment, index) =>
    stars.has(starId(videoId, segment)) ? [index] : [],
  )
}

/**
 * The starred sentence `offset` steps from `index`, going around at the
 * ends. An offset of 0 is the sentence itself, or the next starred one.
 */
export function stepStarred(
  starred: number[],
  index: number,
  offset: -1 | 0 | 1,
): number {
  if (offset < 0) {
    const before = starred.filter((item) => item < index)
    return (before.length > 0 ? before : starred).at(-1)!
  }
  const from = index + offset
  return starred.find((item) => item >= from) ?? starred[0]
}

/** A player lands on the nearest frame, which can be a little early. */
export function hasReached(segment: Segment, time: number): boolean {
  return time >= segment.start - EARLY && time < segment.end
}
