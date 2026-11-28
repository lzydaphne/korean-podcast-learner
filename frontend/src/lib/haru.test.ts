import {
  exampleCard,
  grammarCard,
  sentenceCard,
  sourceAt,
  vocabCard,
} from './haru'

const URL = 'https://www.youtube.com/watch?v=abcdefghijk'

describe('sourceAt', () => {
  it('links to the second the sentence starts', () => {
    expect(sourceAt(URL, 75.8)).toBe(`${URL}&t=75s`)
  })

  it('keeps a link it cannot parse, or one without a time', () => {
    expect(sourceAt('not a link', 3)).toBe('not a link')
    expect(sourceAt(URL)).toBe(URL)
  })
})

describe('cards', () => {
  it('saves a sentence with its translation and moment', () => {
    const segment = {
      id: 1, start: 12, end: 14, ko: '안녕하세요', zh: '你好',
      tokens: [], grammar: [],
    }
    expect(sentenceCard(segment, URL)).toEqual({
      korean: '안녕하세요', chinese: '你好', notes: '',
      kind: 'sentence', source: `${URL}&t=12s`,
    })
  })

  it('puts the reading, usage, and example of a word in the notes', () => {
    const card = vocabCard({
      id: '좋다', word: '좋다', reading: '[조타]', hanja: '', pos: '形容詞',
      level: '1級', meaning: '好', usage: '常用', count: 1, segments: [],
      example: { ko: '날씨가 좋다', zh: '天氣很好' },
    }, URL)
    expect(card.korean).toBe('좋다')
    expect(card.kind).toBe('sentence')
    expect(card.notes).toBe(
      '[조타] · 形容詞 · 1級\n用法：常用\n例句：날씨가 좋다\n天氣很好',
    )
  })

  it('notes which word or pattern an example sentence shows', () => {
    const card = exampleCard({ ko: '날씨가 좋다', zh: '天氣很好' }, '좋다', URL)
    expect(card).toEqual({
      korean: '날씨가 좋다', chinese: '天氣很好', notes: '例句：좋다',
      kind: 'sentence', source: URL,
    })
  })

  it('saves a grammar pattern as a grammar card', () => {
    const card = grammarCard({
      id: 'g', pattern: '-아/어서', level: '2級', meaning: '因為',
      explanation: '表示原因', usage: '動詞', occurrences: [],
      examples: [{ ko: '피곤해서 잤어요', zh: '因為累就睡了' }],
    }, URL)
    expect(card.kind).toBe('grammar')
    expect(card.notes).toContain('說明：表示原因')
    expect(card.notes).toContain('피곤해서 잤어요\n因為累就睡了')
  })
})
