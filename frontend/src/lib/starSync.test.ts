import { mergeTimes, noteChanges } from './starSync'

describe('mergeTimes', () => {
  it('keeps the latest change of each star', () => {
    expect(
      mergeTimes(
        { words: { 배: 100, 포장: -50 }, grammar: { a: 1 } },
        { words: { 배: -200, 포장: 20, 사과: 5 } },
      ),
    ).toEqual({ words: { 배: -200, 포장: -50, 사과: 5 }, grammar: { a: 1 } })
  })

  it('keeps a star that was added and removed at the same moment', () => {
    expect(mergeTimes({ w: { a: -5 } }, { w: { a: 5 } })).toEqual({ w: { a: 5 } })
    expect(mergeTimes({ w: { a: 5 } }, { w: { a: -5 } })).toEqual({ w: { a: 5 } })
  })
})

describe('noteChanges', () => {
  it('notes the stars that were added and removed, and nothing else', () => {
    const times = noteChanges({ 배: 10, 포장: 10, 꽃: -10 }, new Set(['배', '꽃']), 99)
    expect(times).toEqual({ 배: 10, 포장: -99, 꽃: 99 })
    expect(noteChanges(times, new Set(['배', '꽃']), 200)).toEqual(times)
  })

  it('counts a change on a device with a slow clock as the latest', () => {
    expect(noteChanges({ 배: 500 }, new Set(), 99)).toEqual({ 배: -501 })
  })
})
