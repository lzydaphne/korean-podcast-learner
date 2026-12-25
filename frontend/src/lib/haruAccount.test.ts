import type { HaruCard } from './haru'

const card: HaruCard = {
  korean: '포장', chinese: '外帶', notes: '', kind: 'vocabulary',
  source: 'https://www.youtube.com/watch?v=abcdefghijk&t=5s',
}
const connectHaru = vi.fn()
let key: string | null

async function load() {
  vi.resetModules()
  vi.doMock('./starSync', () => ({
    SYNC_URL: 'https://haru.example/stars',
    haruKey: () => key,
    connectHaru,
  }))
  return import('./haruAccount')
}

function answer(status: number, body: unknown = {}) {
  const fetch = vi.fn((url: string, init: RequestInit) => {
    void url
    void init
    return Promise.resolve(new Response(JSON.stringify(body), { status }))
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

beforeEach(() => {
  key = 'key'
  localStorage.clear()
  connectHaru.mockClear()
})
afterEach(() => vi.unstubAllGlobals())

describe('addToHaru', () => {
  it('saves with the key and stays on the page', async () => {
    const fetch = answer(200)
    const { addToHaru } = await load()
    expect(await addToHaru([card])).toBe(true)
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('https://haru.example/stars?mode=add')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer key' })
    expect(JSON.parse(String(init.body))).toEqual({ cards: [card] })
    expect(connectHaru).not.toHaveBeenCalled()
  })

  it('sends at most 100 cards at once', async () => {
    const fetch = answer(200)
    const { addToHaru } = await load()
    await addToHaru(Array(201).fill(card))
    expect(
      fetch.mock.calls.map(([, init]) =>
        JSON.parse(String(init.body)).cards.length),
    ).toEqual([100, 100, 1])
  })

  it('connects first without a key, then saves the card', async () => {
    key = null
    const fetch = answer(200)
    const { addToHaru, currentNotice, sendPending } = await load()
    expect(await addToHaru([card])).toBe(false)
    expect(connectHaru).toHaveBeenCalledWith('/')
    expect(fetch).not.toHaveBeenCalled()

    key = 'new'
    await sendPending()
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(currentNotice()).toMatchObject({ failed: false })
    await sendPending()
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('connects again when the key has ended, but not in a loop', async () => {
    answer(401)
    const { addToHaru, currentNotice, sendPending } = await load()
    expect(await addToHaru([card])).toBe(false)
    expect(connectHaru).toHaveBeenCalledTimes(1)
    await sendPending()
    expect(connectHaru).toHaveBeenCalledTimes(1)
    expect(currentNotice()).toMatchObject({ failed: true })
  })

  it('tells why a card was not saved', async () => {
    answer(429, { error: '太多了' })
    const { addToHaru } = await load()
    await expect(addToHaru([card])).rejects.toThrow('太多了')
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError())))
    await expect(addToHaru([card])).rejects.toThrow('請確認網路')
  })

  it('drops a card whose connection was given up long ago', async () => {
    key = null
    const fetch = answer(200)
    const { addToHaru, sendPending } = await load()
    await addToHaru([card])
    const { cards } = JSON.parse(localStorage.getItem('haru-pending-cards')!)
    localStorage.setItem(
      'haru-pending-cards', JSON.stringify({ at: 1, cards }))
    key = 'new'
    await sendPending()
    expect(fetch).not.toHaveBeenCalled()
  })
})
