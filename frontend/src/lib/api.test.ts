const answer = (body: unknown, status = 200) =>
  vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status })))

// A cached list would hide a video that was just synced.
const fresh = { cache: 'no-cache' }

async function load(mode: string) {
  vi.resetModules()
  vi.stubEnv('MODE', mode)
  vi.stubEnv('BASE_URL', '/site/')
  return import('./api')
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('reading videos', () => {
  it('asks the backend on this computer', async () => {
    const fetch = answer([])
    vi.stubGlobal('fetch', fetch)
    const api = await load('development')
    await api.listVideos()
    await api.getVideo('abc')
    expect(fetch).toHaveBeenNthCalledWith(1, '/api/videos', fresh)
    expect(fetch).toHaveBeenNthCalledWith(2, '/api/videos/abc', fresh)
  })

  it('reads the files of the hosted copy, under its base path', async () => {
    const fetch = answer([])
    vi.stubGlobal('fetch', fetch)
    const api = await load('static')
    await api.listVideos()
    await api.getVideo('abc')
    expect(fetch).toHaveBeenNthCalledWith(
      1, '/site/data/videos.json', fresh,
    )
    expect(fetch).toHaveBeenNthCalledWith(
      2, '/site/data/videos/abc.json', fresh,
    )
  })

  it('names a video that the hosted copy does not have', async () => {
    vi.stubGlobal('fetch', answer(null, 404))
    const api = await load('static')
    await expect(api.getVideo('gone')).rejects.toThrow('找不到這部影片。')
  })
})
