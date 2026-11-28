import {
  exampleCard,
  grammarCard,
  MAX_EXAMPLES,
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
const VIDEO = {
  url: URL, segments: [], vocabulary: [UNUSED, WORD], grammar: [PATTERN],
}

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

  it('saves a grammar pattern with the video sentences to play', () => {
    const said = {
      id: 7, start: 95.4, end: 98, ko: '바빠서 못 갔어요', zh: '因為忙沒能去',
      tokens: [], grammar: ['g'],
    }
    const card = grammarCard(
      {
        ...PATTERN,
        occurrences: [{ segment: 7, text: '바빠서' }, { segment: 99, text: '' }],
        examples: [
          { ko: '피곤해서 잤어요', zh: '因為累就睡了' },
          { ko: '바빠서 못 갔어요', zh: '因為忙沒能去' },
        ],
      },
      { ...VIDEO, segments: [said] },
    )
    expect(card.kind).toBe('grammar')
    expect(card.notes).toContain('說明：表示原因')
    expect(card.examples).toEqual([
      { korean: '바빠서 못 갔어요', chinese: '因為忙沒能去', source: `${URL}&t=95s` },
      { korean: '피곤해서 잤어요', chinese: '因為累就睡了' },
    ])
  })

  it('keeps at most ten examples', () => {
    const segments = Array.from({ length: 12 }, (_, id) => ({
      id, start: id, end: id + 1, ko: `문장 ${id}`, zh: '', tokens: [],
      grammar: ['g'],
    }))
    const occurrences = segments.map((s) => ({ segment: s.id, text: '' }))
    const card = grammarCard({ ...PATTERN, occurrences }, { ...VIDEO, segments })
    expect(card.examples).toHaveLength(MAX_EXAMPLES)
    expect(card.examples?.[0].korean).toBe('문장 0')
  })
})
