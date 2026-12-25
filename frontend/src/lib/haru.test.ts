import {
  exampleCard,
  grammarCard,
  sentenceCard,
  sourceAt,
  vocabCard,
  haruLink,
  linkBatches,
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

const WORD = {
  id: '좋다', word: '좋다', reading: '[조타]', hanja: '', pos: '形容詞',
  level: '1級' as const, meaning: '好', usage: '常用', count: 1,
  segments: [], example: { ko: '날씨가 좋다', zh: '天氣很好' },
}
const PATTERN = {
  id: 'g', pattern: '-아/어서', level: '2級' as const, meaning: '因為',
  explanation: '表示原因', usage: '動詞', occurrences: [],
  examples: [{ ko: '피곤해서 잤어요', zh: '因為累就睡了' }],
}
const UNUSED = { ...WORD, id: '날씨', word: '날씨', meaning: '天氣' }
const VIDEO = { url: URL, vocabulary: [UNUSED, WORD], grammar: [PATTERN] }

describe('cards', () => {
  it('saves a sentence with its translation and moment', () => {
    const segment = {
      id: 1, start: 12, end: 14, ko: '안녕하세요', zh: '你好',
      tokens: [], grammar: [],
    }
    expect(sentenceCard(segment, VIDEO)).toEqual({
      korean: '안녕하세요', chinese: '你好', notes: '',
      kind: 'sentence', source: `${URL}&t=12s`,
    })
  })

  it('adds the explanations of the words and grammar of a sentence', () => {
    const segment = {
      id: 2, start: 3, end: 5, ko: '피곤해서 좋다', zh: '累了很好',
      tokens: [
        { s: '좋다', v: '좋다' }, { s: ' ' }, { s: '날씨', v: '날씨' },
        { s: '좋다', v: '좋다' },
      ],
      grammar: ['g'],
    }
    expect(sentenceCard(segment, VIDEO).notes).toBe(
      '單字\n좋다 [조타]：好\n  用法：常用\n날씨 [조타]：天氣\n  用法：常用\n\n'
      + '文法\n-아/어서：因為\n  接續：動詞\n  說明：表示原因',
    )
  })

  it('saves a word as a 單字 card that Haru can quiz on', () => {
    const card = vocabCard(WORD, URL)
    expect(card.kind).toBe('vocabulary')
    expect(card.korean).toBe('좋다')
    expect(card.chinese).toBe('好')
    expect(card.notes).toBe('[조타] · 1級')
    expect(card.vocabulary).toEqual({
      original: '좋다', partOfSpeech: '形容詞', collocation: '常用',
      exampleKorean: '날씨가 좋다', exampleChinese: '天氣很好',
      cloze: '날씨가 ___', answer: '좋다',
    })
  })

  it('leaves out the cloze when the example conjugates the word', () => {
    const example = { ko: '날씨가 좋아요', zh: '天氣很好' }
    const card = vocabCard({ ...WORD, example }, URL)
    expect(card.vocabulary?.cloze).toBe('')
    expect(card.vocabulary?.answer).toBe('')
    expect(card.vocabulary?.exampleKorean).toBe('날씨가 좋아요')
  })


  it('notes which word or pattern an example sentence shows', () => {
    const card = exampleCard({ ko: '날씨가 좋다', zh: '天氣很好' }, '좋다', URL)
    expect(card).toEqual({
      korean: '날씨가 좋다', chinese: '天氣很好', notes: '例句：좋다',
      kind: 'sentence', source: URL,
    })
  })

  it('links to Haru with the whole card after the #', () => {
    const card = exampleCard({ ko: '50% #할인 & 더', zh: '折扣' }, '할인', URL)
    const link = new globalThis.URL(haruLink(card))
    expect(link.search).toBe('')
    expect(link.hash.startsWith('#add=')).toBe(true)
    expect(JSON.parse(decodeURIComponent(link.hash.slice(5)))).toEqual(card)
  })

  it('puts at most 100 cards in one link', () => {
    const card = exampleCard({ ko: '안녕', zh: '你好' }, '안녕', URL)
    const sizes = (count: number) =>
      linkBatches(Array(count).fill(card)).map((batch) => batch.length)
    expect(sizes(0)).toEqual([])
    expect(sizes(100)).toEqual([100])
    expect(sizes(201)).toEqual([100, 100, 1])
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
