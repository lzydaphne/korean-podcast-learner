import { describe, expect, it } from 'vitest'
import type { VideoMeta } from '../types/video'
import { candidates, inFolder, listFolders } from './folders'

const video = (id: string, folder?: string) => ({ id, folder }) as VideoMeta

const VIDEOS = [
  video('a', '旅遊'),
  video('b'),
  video('c', '旅遊'),
  video('d', ''),
  video('e', 'Vlog'),
]

describe('folders', () => {
  it('counts the videos of each folder', () => {
    expect(listFolders(VIDEOS)).toHaveLength(2)
    expect(listFolders(VIDEOS)).toContainEqual({ name: '旅遊', count: 2 })
    expect(listFolders(VIDEOS)).toContainEqual({ name: 'Vlog', count: 1 })
  })

  it('treats a video from before folders as unfiled', () => {
    const ids = (filter: string | null) =>
      inFolder(VIDEOS, filter).map(({ id }) => id)
    expect(ids(null)).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(ids('')).toEqual(['b', 'd'])
    expect(ids('旅遊')).toEqual(['a', 'c'])
  })
})

describe('candidates', () => {
  const list = [
    { id: 'a', folder: 'x' },
    { id: 'b', folder: '' },
    { id: 'c', folder: 'y' },
  ] as VideoMeta[]
  const ids = (folder: string) => candidates(list, folder).map(({ id }) => id)

  it('puts the videos without a folder first', () => {
    expect(ids('')).toEqual(['b', 'a', 'c'])
  })

  it('starts with the video that was dropped', () => {
    expect(candidates(list, '', 'c').map(({ id }) => id)).toEqual([
      'c', 'b', 'a',
    ])
  })

  it('leaves out what the folder already has', () => {
    expect(ids('x')).toEqual(['b', 'c'])
  })
})
