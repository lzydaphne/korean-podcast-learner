import type { Segment } from '../types/video'

type Sentence = Pick<Segment, 'ko' | 'zh'>

/** The question about a sentence, for the user's own ChatGPT. */
export function sentenceQuestion({ ko, zh }: Sentence): string {
  return [
    '請用繁體中文解釋這句韓文：',
    ko,
    ...(zh ? [`（參考翻譯：${zh}）`] : []),
    '',
    '先寫出原句和自然的中文意思，再說明句子結構、單字、文法和語氣。',
  ].join('\n')
}

/**
 * A new ChatGPT chat with the question filled in but not sent. ChatGPT does
 * not document `prompt`. On an iPhone the link opens the ChatGPT app.
 */
export function askUrl(sentence: Sentence): string {
  const prompt = encodeURIComponent(sentenceQuestion(sentence))
  return `https://chatgpt.com/?prompt=${prompt}`
}
