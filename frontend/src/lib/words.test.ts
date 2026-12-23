import { collectWords } from './words'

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
const segments = [{ start: 0 }, { start: 4.5 }]

describe('collectWords', () => {
  const words = collectWords([
    {
      id: 'a',
      segments,
      vocabulary: [entry('물', 1, [1], '水'), entry('불', 9, [0])],
    },
    {
      id: 'b',
      segments,
      vocabulary: [entry('집', 5, [0]), entry('물', 2, [0], '水；開水')],
    },
    {
      id: 'c',
      segments,
      vocabulary: [entry('물', 1, [0]), entry('집', 1, [0])],
    },
  ])

  it('lists shared words, those of the most videos first', () => {
    expect(words.map(({ id }) => id)).toEqual(['물', '집'])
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
})
