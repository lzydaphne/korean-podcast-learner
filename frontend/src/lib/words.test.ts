import { collectCards, grammarKey, isShared } from './words'

const entry = (id: string, count: number, segments: number[], meaning = id) => ({
  id,
  word: id,
  reading: `[${id}]`,
  hanja: '',
  meaning,
  level: '1級' as const,
  count,
  segments,
})
const rule = (pattern: string, ...segments: number[]) => ({
  pattern,
  meaning: pattern,
  level: '2級' as const,
  occurrences: segments.map((segment) => ({ segment, text: '' })),
})
const segments = [{ start: 0 }, { start: 4.5 }]

describe('the scene of a word', () => {
  it('comes from the sentences of all videos', () => {
    const video = (id: string, scene: string, uses: number[]) => ({
      id,
      segments,
      scenes: [{ start: 0, scene }],
      vocabulary: [entry('물', uses.length, uses)],
      grammar: [],
    })
    const { words } = collectCards([
      video('a', '工作', [0]),
      video('b', '吃飯點餐', [0, 1]),
    ])
    expect(words[0].scene).toBe('吃飯點餐')
  })
})

describe('collectCards', () => {
  const { words, grammar } = collectCards([
    {
      id: 'a',
      segments,
      vocabulary: [entry('물', 1, [1], '水'), entry('불', 9, [0])],
      grammar: [rule('-고 싶다', 1), rule('-네', 0)],
    },
    {
      id: 'b',
      segments,
      vocabulary: [entry('집', 5, [0]), entry('물', 2, [0], '水；開水')],
      grammar: [rule('-고싶다', 1, 1), rule('-고 싶다', 0)],
    },
    {
      id: 'c',
      segments,
      vocabulary: [entry('물', 1, [0]), entry('집', 1, [0])],
      grammar: [],
    },
  ])

  it('lists the words of the most videos first', () => {
    expect(words.map(({ id }) => id)).toEqual(['물', '집', '불'])
    expect(words.filter(isShared).map(({ id }) => id)).toEqual(['물', '집'])
  })

  it('adds up the uses and links each video', () => {
    expect(words[0]).toMatchObject({
      meaning: '水',
      count: 4,
      videos: [
        { id: 'a', start: 4.5 },
        { id: 'b', start: 0 },
        { id: 'c', start: 0 },
      ],
    })
  })

  it('matches a pattern written with other spaces, once per video', () => {
    expect(grammar.map(({ id }) => id)).toEqual(['-고싶다', '-네'])
    expect(grammar[0]).toMatchObject({
      pattern: '-고 싶다',
      count: 4,
      videos: [
        { id: 'a', start: 4.5 },
        { id: 'b', start: 0 },
      ],
    })
  })

  it('names a pattern without its spaces', () => {
    expect(grammarKey({ pattern: '-(으)ㄹ 수 있다' })).toBe('-(으)ㄹ수있다')
  })
})
