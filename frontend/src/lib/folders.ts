import type { VideoMeta } from '../types/video'

/** The videos to show: all, those in no folder (''), or one folder. */
export type FolderFilter = string | null

/** The folders in use with their number of videos, by name. */
export function listFolders(videos: VideoMeta[]) {
  const counts = new Map<string, number>()
  for (const { folder } of videos) {
    if (folder) {
      counts.set(folder, (counts.get(folder) ?? 0) + 1)
    }
  }
  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'))
}

export function inFolder(videos: VideoMeta[], filter: FolderFilter) {
  return filter === null
    ? videos
    : videos.filter((video) => (video.folder ?? '') === filter)
}

/**
 * The videos that can move to a folder: `first`, then those in no folder.
 */
export function candidates(
  videos: VideoMeta[],
  folder: string,
  first?: string,
) {
  const others = videos.filter((video) => !folder || video.folder !== folder)
  const rank = (video: VideoMeta) =>
    video.id === first ? 0 : video.folder ? 2 : 1
  return others.sort((a, b) => rank(a) - rank(b))
}
