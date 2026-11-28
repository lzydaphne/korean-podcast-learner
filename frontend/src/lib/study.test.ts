import { countByLevel, filterGrammar, filterVocabulary } from './study'
import type { GrammarEntry, Level, VocabEntry } from '../types/video'

function vocab(
  word: string,
  reading: string,
  hanja: string,
  meaning: string,
  level: Level,
  count: number,
): VocabEntry {
  return {
    id: word,
    word,
    reading,
    hanja,
    meaning,
    level,
    count,
    pos: '名詞',
    usage: '',
    example: { ko: '', zh: '' },
    segments: [],
  }
}

const words = [
  vocab('먹다', '[먹따]', '', '吃', '1級', 2),
  vocab('애매하다', '[애매하다]', '曖昧', '模糊、含糊', '5級', 1),
  vocab('친구', '[친구]', '親舊', '朋友', '1級', 5),
]

const all = { levels: new Set<Level>(), query: '' }

describe('filterVocabulary', () => {
  it('shows every level when none is selected', () => {
    expect(filterVocabulary(words, all)).toHaveLength(3)
  })

  it('keeps only the selected levels', () => {
    const shown = filterVocabulary(words, { ...all, levels: new Set(['5級']) })
    expect(shown.map((entry) => entry.word)).toEqual(['애매하다'])
  })

  it('searches the word, the reading, the hanja, and the Chinese meaning', () => {
    const search = (query: string) =>
      filterVocabulary(words, { ...all, query }).map((entry) => entry.word)
    expect(search('친')).toEqual(['친구'])
    expect(search('親舊')).toEqual(['친구'])
    expect(search('먹따')).toEqual(['먹다'])
    expect(search('含糊')).toEqual(['애매하다'])
  })

  it('sorts by frequency or by difficulty without touching the input', () => {
    const byCount = filterVocabulary(words, all, 'count')
    expect(byCount.map((entry) => entry.word)).toEqual([
      '친구',
      '먹다',
      '애매하다',
    ])
    expect(filterVocabulary(words, all, 'level')[0].word).toBe('애매하다')
    expect(words[0].word).toBe('먹다')
  })
})

describe('filterGrammar', () => {
  const grammar = [
    { pattern: '-아/어 버리다', meaning: '不小心做了', level: '2級' },
    { pattern: '-(으)ㄴ/는 것은 아니다', meaning: '並不是', level: '4級' },
  ] as GrammarEntry[]

  it('filters by level and by pattern text', () => {
    expect(
      filterGrammar(grammar, { ...all, levels: new Set(['4級']) }),
    ).toHaveLength(1)
    expect(filterGrammar(grammar, { ...all, query: '버리다' })).toHaveLength(1)
  })
})

describe('countByLevel', () => {
  it('counts every level, including the empty ones', () => {
    expect(countByLevel(words)).toEqual({
      '1級': 2,
      '2級': 0,
      '3級': 0,
      '4級': 0,
      '5級': 1,
      '6級': 0,
    })
  })
})
