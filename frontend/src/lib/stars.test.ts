import {
  STARRED_SENTENCES,
  groupByVideo,
  hasReached,
  importOldStars,
  starId,
  starredIndices,
  stepStarred,
} from './stars'
import { changeSet, readSet, subscribe } from './storedSet'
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
    const stars = new Set([
      starId('a', segments[2]),
      starId('a', segments[0]),
      starId('b', segments[1]),
      'a|99',
    ])
    expect(starredIndices('a', segments, stars)).toEqual([0, 2])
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

describe('importOldStars', () => {
  beforeEach(() => {
    localStorage.clear()
    // Forgets what the last test read.
    subscribe(() => {})()
  })

  it('adds the stars of each video to those of all videos', () => {
    localStorage.setItem(STARRED_SENTENCES, '["c|1"]')
    localStorage.setItem('stars:a', '["0","3.5"]')
    localStorage.setItem('stars:b', '["3.5"]')
    importOldStars()
    expect([...readSet(STARRED_SENTENCES)].sort()).toEqual([
      'a|0',
      'a|3.5',
      'b|3.5',
      'c|1',
    ])
    expect(localStorage.getItem('stars-old:a')).toBe('["0","3.5"]')
  })

  it('does not bring back a star that was removed later', () => {
    localStorage.setItem('stars:a', '["0","3.5"]')
    importOldStars()
    changeSet(STARRED_SENTENCES, 'a|0', false)
    importOldStars()
    expect([...readSet(STARRED_SENTENCES)]).toEqual(['a|3.5'])
  })

  it('keeps the old stars when the storage is full', () => {
    localStorage.setItem('stars:a', '["0"]')
    const full = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('full')
      })
    expect(importOldStars).toThrow('full')
    full.mockRestore()
    expect(localStorage.getItem('stars:a')).toBe('["0"]')
  })
})

describe('groupByVideo', () => {
  const stars = new Set(['a|7', 'b|1', 'a|3.5', 'oops'])

  it('puts the video with the latest star first, its sentences in order', () => {
    expect(groupByVideo(stars, 'newest')).toEqual([
      { id: 'a', starts: [3.5, 7] },
      { id: 'b', starts: [1] },
    ])
  })

  it('can start with the earliest star', () => {
    const later = new Set(['b|1', 'a|7'])
    expect(groupByVideo(later, 'oldest').map(({ id }) => id)).toEqual([
      'b',
      'a',
    ])
  })
})
