import { askUrl, sentenceQuestion } from './ask'

const SENTENCE = { ko: '100% 좋아 & 싫어?', zh: '百分之百喜歡＆討厭？' }

describe('askUrl', () => {
  it('carries the whole question, special characters included', () => {
    const url = new URL(askUrl(SENTENCE))
    expect(url.origin).toBe('https://chatgpt.com')
    expect(url.searchParams.get('prompt')).toBe(sentenceQuestion(SENTENCE))
  })
})

describe('sentenceQuestion', () => {
  it('has the sentence on its own line, and its translation', () => {
    const lines = sentenceQuestion(SENTENCE).split('\n')
    expect(lines).toContain(SENTENCE.ko)
    expect(lines).toContain(`（參考翻譯：${SENTENCE.zh}）`)
  })

  it('leaves out a missing translation', () => {
    expect(sentenceQuestion({ ko: '좋아', zh: '' })).not.toContain('參考翻譯')
  })
})
