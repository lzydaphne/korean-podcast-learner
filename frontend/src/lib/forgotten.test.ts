import {
  FORGOTTEN_GRAMMAR,
  FORGOTTEN_WORDS,
  countForgotten,
  noteForgotten,
} from './forgotten'
import { readSet } from './storedSet'

const count = (word: string) =>
  countForgotten(readSet(FORGOTTEN_WORDS)).get(word)

describe('noteForgotten', () => {
  it('counts every time, also two at the same moment', () => {
    noteForgotten(FORGOTTEN_WORDS, '배', 1000)
    noteForgotten(FORGOTTEN_WORDS, '배', 1000)
    noteForgotten(FORGOTTEN_WORDS, '포장', 1000)
    expect([count('배'), count('포장'), count('꽃')]).toEqual([2, 1, undefined])
  })

  it('takes back only the time it noted', () => {
    const undo = noteForgotten(FORGOTTEN_WORDS, '사과', 2000)
    noteForgotten(FORGOTTEN_WORDS, '사과', 3000)
    undo()
    undo()
    expect(count('사과')).toBe(1)
    expect(readSet(FORGOTTEN_WORDS)).toContain('사과|2bc')
  })

  it('keeps words and grammar apart', () => {
    noteForgotten(FORGOTTEN_GRAMMAR, '만', 1000)
    expect(count('만')).toBeUndefined()
    expect(countForgotten(readSet(FORGOTTEN_GRAMMAR)).get('만')).toBe(1)
  })
})
