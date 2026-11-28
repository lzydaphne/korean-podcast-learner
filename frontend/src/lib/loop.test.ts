import { LOOP_JUMP, LOOP_TAIL, loopAction } from './loop'

const segment = {
  id: 0, start: 10, end: 14, ko: '안녕', zh: '你好', tokens: [], grammar: [],
}

describe('loopAction', () => {
  it('keeps playing inside the sentence', () => {
    expect(loopAction(segment, 10)).toBe('stay')
    expect(loopAction(segment, 14 + LOOP_TAIL - 0.01)).toBe('stay')
  })

  it('goes back once the sentence and its tail are over', () => {
    expect(loopAction(segment, 14 + LOOP_TAIL)).toBe('restart')
    expect(loopAction(segment, 14 + LOOP_TAIL + 1)).toBe('restart')
  })

  it('stops before the next sentence when it starts right away', () => {
    expect(loopAction(segment, 14.1, 14.1)).toBe('restart')
    expect(loopAction(segment, 14.05, 14.1)).toBe('stay')
    expect(loopAction(segment, 14, 13.8)).toBe('restart')
  })

  it('lets the viewer jump to another part of the video', () => {
    expect(loopAction(segment, 10 - LOOP_JUMP - 0.1)).toBe('leave')
    expect(loopAction(segment, 14 + LOOP_TAIL + LOOP_JUMP)).toBe('leave')
    expect(loopAction(segment, 9)).toBe('stay')
  })
})
