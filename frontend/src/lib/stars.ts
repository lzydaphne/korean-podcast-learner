import type { Segment } from '../types/video'

/** Reports this close before a sentence count as having reached it. */
const EARLY = 1.5

/** Where the starred sentences of a video are stored. */
export const starsKey = (videoId: string) => `stars:${videoId}`

/**
 * A sentence is stored by its start time. Its id is only a position in the
 * list, which another analysis of the video can shift.
 */
export const starId = (segment: Segment) => String(segment.start)

/** The indices of the starred sentences, in the order of the video. */
export function starredIndices(
  segments: Segment[],
  stars: ReadonlySet<string>,
): number[] {
  return segments.flatMap((segment, index) =>
    stars.has(starId(segment)) ? [index] : [],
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
