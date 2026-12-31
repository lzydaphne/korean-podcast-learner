import { FORGOTTEN_WORDS, countForgotten, noteForgotten } from './forgotten'
import { readSet } from './storedSet'

const count = (word: string) =>
  countForgotten(readSet(FORGOTTEN_WORDS)).get(word)

describe('noteForgotten', () => {
  it('counts every time, also two at the same moment', () => {
    noteForgotten('배', 1000)
    noteForgotten('배', 1000)
    noteForgotten('포장', 1000)
    expect([count('배'), count('포장'), count('꽃')]).toEqual([2, 1, undefined])
  })

  it('takes back only the time it noted', () => {
    const undo = noteForgotten('사과', 2000)
    noteForgotten('사과', 3000)
    undo()
    undo()
    expect(count('사과')).toBe(1)
    expect(readSet(FORGOTTEN_WORDS)).toContain('사과|2bc')
  })
})
