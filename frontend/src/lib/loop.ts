import type { Segment } from '../types/video'

/** Let the last syllable finish before going back. */
export const LOOP_TAIL = 0.3
/** A position this far outside the sentence means the viewer moved away. */
export const LOOP_JUMP = 1.5

export type LoopAction = 'stay' | 'restart' | 'leave'

/**
 * What a sentence loop does when the player reports `time`. The tail stops
 * where the next sentence starts, so none of it is heard.
 */
export function loopAction(
  segment: Segment,
  time: number,
  nextStart = Infinity,
): LoopAction {
  const end = Math.min(
    segment.end + LOOP_TAIL,
    Math.max(segment.end, nextStart),
  )
  if (time < segment.start - LOOP_JUMP || time >= end + LOOP_JUMP) {
    return 'leave'
  }
  return time >= end ? 'restart' : 'stay'
}
