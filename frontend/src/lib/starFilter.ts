import type { VideoMeta } from '../types/video'
import { listFolders } from './folders'

/** `video:<id>`, `folder:<name>`, or '' for all videos. */
export type StarFilter = string

export interface FilterGroup {
  label: string
  options: { value: StarFilter; label: string }[]
}

/**
 * The folders and videos to choose from, those with the most stars first.
 * `stars` has the number of stars by video. The one that is chosen stays in
 * the list, also without a star.
 */
export function filterGroups(
  videos: VideoMeta[],
  stars: ReadonlyMap<string, number>,
  chosen: StarFilter = '',
): FilterGroup[] {
  const count = ({ id }: VideoMeta) => stars.get(id) ?? 0
  return [
    {
      label: '資料夾',
      options: listFolders(videos)
        .map(({ name }) => ({ value: `folder:${name}`, label: name }))
        .filter(
          ({ value, label }) =>
            value === chosen ||
            videos.some((video) => video.folder === label && count(video) > 0),
        ),
    },
    {
      label: '影片',
      options: videos
        .filter((video) => count(video) > 0 || chosen === `video:${video.id}`)
        .sort((a, b) => count(b) - count(a))
        .map((video) => ({
          value: `video:${video.id}`,
          label: `（${count(video)}）${video.title}`,
        })),
    },
  ].filter(({ options }) => options.length > 0)
}

/** The ids of the videos that `filter` lets through, or null for all. */
export function filteredVideos(
  videos: VideoMeta[],
  filter: StarFilter,
): ReadonlySet<string> | null {
  if (!filter) {
    return null
  }
  return new Set(
    videos
      .filter(
        ({ id, folder }) =>
          filter === `video:${id}` || (folder && filter === `folder:${folder}`),
      )
      .map(({ id }) => id),
  )
}
