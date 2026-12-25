import { changeSet, readSet, replaceSet, subscribe } from './storedSet'

beforeEach(() => {
  localStorage.clear()
  // The first subscriber drops what earlier tests left in the cache.
  subscribe(() => {})()
})

describe('stored set', () => {
  it('adds and removes an item', () => {
    changeSet('words', '고양이', true)
    expect([...readSet('words')]).toEqual(['고양이'])
    expect(localStorage.getItem('words')).toBe('["고양이"]')
    changeSet('words', '고양이', false)
    expect(readSet('words').size).toBe(0)
  })

  it('returns the same object until something changes', () => {
    const before = readSet('words')
    expect(readSet('words')).toBe(before)
    changeSet('words', '물', true)
    expect(readSet('words')).not.toBe(before)
  })

  it('keeps what another tab wrote', () => {
    changeSet('words', '물', true)
    localStorage.setItem('words', '["물","불"]')
    changeSet('words', '집', true)
    expect([...readSet('words')]).toEqual(['물', '불', '집'])
  })

  it('tells subscribers about changes here and in another tab', () => {
    const listener = vi.fn()
    const stop = subscribe(listener)
    changeSet('words', '물', true)
    localStorage.setItem('words', '["불"]')
    window.dispatchEvent(new StorageEvent('storage', { key: 'words' }))
    expect(listener).toHaveBeenCalledTimes(2)
    expect([...readSet('words')]).toEqual(['불'])
    stop()
    changeSet('words', '집', true)
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('replaces the order too, but not a set that is the same', () => {
    changeSet('words', '물', true)
    changeSet('words', '불', true)
    const before = readSet('words')
    replaceSet('words', ['물', '불'])
    expect(readSet('words')).toBe(before)
    replaceSet('words', ['불', '물'])
    expect([...readSet('words')]).toEqual(['불', '물'])
  })

  it('ignores a damaged value', () => {
    localStorage.setItem('words', '{oops')
    expect(readSet('words').size).toBe(0)
  })
})
