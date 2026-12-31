import { loadStarSort, saveStarSort, sortStarred } from './starSort'
import type { StarSort } from './starSort'
import type { Level } from '../types/video'

const card = (id: string, level: Level, count: number) => ({
  id,
  level,
  count,
})
const cards = [card('나무', '1級', 2), card('가방', '3級', 2), card('물', '2級', 9)]
const stars = new Set(['가방', '물', '없음', '나무'])
const ids = (sort: StarSort) =>
  sortStarred(cards, stars, sort).map(({ id }) => id)

describe('sortStarred', () => {
  it('goes by the time of the star, and drops cards that are gone', () => {
    expect(ids('newest')).toEqual(['나무', '물', '가방'])
    expect(ids('oldest')).toEqual(['가방', '물', '나무'])
  })

  it('puts the frequent or the hard on top', () => {
    expect(ids('count')).toEqual(['물', '나무', '가방'])
    expect(ids('level')).toEqual(['가방', '물', '나무'])
  })

  it('puts the words that were forgotten most on top', () => {
    const forgotten = new Map([['가방', 3], ['물', 1]])
    expect(
      sortStarred(cards, stars, 'forgotten', forgotten).map(({ id }) => id),
    ).toEqual(['가방', '물', '나무'])
  })

  it('leaves out cards without a star', () => {
    expect(sortStarred(cards, new Set(['물']), 'count')).toEqual([cards[2]])
  })
})

describe('the stored order', () => {
  beforeEach(() => localStorage.clear())

  it('survives a reload and ignores an unknown value', () => {
    expect(loadStarSort()).toBe('newest')
    saveStarSort('level')
    expect(loadStarSort()).toBe('level')
    localStorage.setItem('star-sort', 'oops')
    expect(loadStarSort()).toBe('newest')
  })
})
