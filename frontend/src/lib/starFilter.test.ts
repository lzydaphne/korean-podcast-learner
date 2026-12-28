import type { VideoMeta } from '../types/video'
import { filterGroups, filteredVideos } from './starFilter'

const video = (id: string, folder = '') =>
  ({ id, title: `T${id}`, folder }) as VideoMeta
const videos = [video('a', 'Vlog'), video('b'), video('c', 'Vlog')]

describe('filterGroups', () => {
  const values = (stars: [string, number][], chosen?: string) =>
    filterGroups(videos, new Map(stars), chosen).map(({ options }) =>
      options.map(({ value }) => value),
    )

  it('offers the folders and videos with a star, the most stars first', () => {
    expect(filterGroups(videos, new Map([['b', 2]]))).toEqual([
      { label: '影片', options: [{ value: 'video:b', label: '（2）Tb' }] },
    ])
    expect(
      values([
        ['a', 1],
        ['c', 3],
      ]),
    ).toEqual([['folder:Vlog'], ['video:c', 'video:a']])
  })

  it('keeps the chosen one, also without a star', () => {
    expect(values([['b', 1]], 'video:a')).toEqual([['video:b', 'video:a']])
    expect(values([['b', 1]], 'folder:Vlog')).toEqual([
      ['folder:Vlog'],
      ['video:b'],
    ])
  })
})

describe('filteredVideos', () => {
  it('finds the videos of a folder, one video, or all', () => {
    expect(filteredVideos(videos, 'folder:Vlog')).toEqual(new Set(['a', 'c']))
    expect(filteredVideos(videos, 'video:b')).toEqual(new Set(['b']))
    expect(filteredVideos(videos, '')).toBeNull()
  })
})
