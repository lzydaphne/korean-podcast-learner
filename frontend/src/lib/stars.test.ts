import { hasReached, starId, starredIndices, stepStarred } from './stars'
import type { Segment } from '../types/video'

const segment = (id: number, start: number): Segment => ({
  id,
  start,
  end: start + 2,
  ko: '',
  zh: '',
  tokens: [],
  grammar: [],
})
const segments = [segment(0, 0), segment(1, 3.5), segment(2, 7)]

describe('starredIndices', () => {
  it('follows the order of the video', () => {
    const stars = new Set([starId(segments[2]), starId(segments[0]), '99'])
    expect(starredIndices(segments, stars)).toEqual([0, 2])
  })
})

describe('stepStarred', () => {
  it('moves between starred sentences and around the ends', () => {
    expect(stepStarred([1, 4, 6], 4, 1)).toBe(6)
    expect(stepStarred([1, 4, 6], 6, 1)).toBe(1)
    expect(stepStarred([1, 4, 6], 4, -1)).toBe(1)
    expect(stepStarred([1, 4, 6], 1, -1)).toBe(6)
  })

  it('goes to the next one from a sentence without a star', () => {
    expect(stepStarred([1, 4], 2, 0)).toBe(4)
    expect(stepStarred([1, 4], 4, 0)).toBe(4)
    expect(stepStarred([1, 4], 5, 0)).toBe(1)
  })
})

describe('hasReached', () => {
  it('accepts a player that lands a little early', () => {
    expect(hasReached(segments[1], 3.2)).toBe(true)
    expect(hasReached(segments[1], 1)).toBe(false)
    expect(hasReached(segments[1], 6)).toBe(false)
  })
})
