import { pickKoreanVoice } from './speech'

const voice = (name: string, lang = 'ko-KR') => ({
  name,
  lang,
  localService: true,
})
const pick = (...voices: ReturnType<typeof voice>[]) =>
  pickKoreanVoice(voices)?.name

describe('pickKoreanVoice', () => {
  it('picks a female voice over a male one, whatever the order', () => {
    expect(pick(voice('Minsu'), voice('Yuna'))).toBe('Yuna')
    expect(pick(voice('Yuna'), voice('Minsu'))).toBe('Yuna')
    expect(
      pick(voice('Microsoft InJoon Online'), voice('Microsoft SunHi Online')),
    ).toBe('Microsoft SunHi Online')
  })

  it('prefers the most natural female voice of macOS', () => {
    const picked = pick(
      voice('Eddy (한국어(대한민국))'),
      voice('Flo (한국어(대한민국))'),
      voice('Grandma (한국어(대한민국))'),
      voice('Yuna'),
      voice('Sandy (한국어(대한민국))'),
    )
    expect(picked).toBe('Yuna')
  })

  it('never picks a voice of another language', () => {
    expect(pick(voice('Samantha', 'en-US'), voice('Minsu'))).toBe('Minsu')
    expect(pick(voice('Mei-Jia', 'zh-TW'))).toBeUndefined()
    expect(pick()).toBeUndefined()
  })

  it('prefers an unknown voice to a known male one', () => {
    expect(pick(voice('Minsu'), voice('New Voice'))).toBe('New Voice')
  })

  it('accepts the language tag forms that browsers report', () => {
    expect(pick(voice('Yuna', 'ko_KR'))).toBe('Yuna')
    expect(pick(voice('Yuna', 'ko'))).toBe('Yuna')
  })
})
