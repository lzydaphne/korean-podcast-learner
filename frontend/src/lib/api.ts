import type { ReadyVideo, Video, VideoMeta } from '../types/video'
import type { InboxStatus } from './inbox'
import { READ_ONLY } from './site'
import type { SyncResult } from './sync'
import { collectCards } from './words'
import type { Cards } from './words'

/** An error answer of the backend. `code` names the kind of failure. */
export class ApiError extends Error {
  code: string

  constructor(message: string, code = 'error') {
    super(message)
    this.code = code
  }
}

/** The owner blocks the video on other sites; it can be downloaded. */
export function isNotEmbeddable(reason: unknown): boolean {
  return reason instanceof ApiError && reason.code === 'not_embeddable'
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    // GitHub Pages lets a browser reuse a file for ten minutes, which hides
    // a video that was just synced. This asks whether the file changed.
    response = await fetch(path, { cache: 'no-cache', ...init })
  } catch {
    throw new Error(
      READ_ONLY
        ? '無法載入，請確認網路連線後重新整理。'
        : '無法連線到後端服務，請確認已執行 make serve。',
    )
  }
  if (READ_ONLY && response.status === 404) {
    throw new ApiError('找不到這部影片。')
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    const detail = typeof body?.detail === 'string' ? body.detail : null
    throw new ApiError(
      detail ?? `伺服器發生錯誤（${response.status}）。`,
      typeof body?.code === 'string' ? body.code : undefined,
    )
  }
  if (response.status === 204) {
    return undefined as T
  }
  return response.json() as Promise<T>
}

/** A file of the hosted copy, written by `static-site.ts`. */
function dataUrl(path: string): string {
  return `${import.meta.env.BASE_URL}data/${path}`
}

export function listVideos(): Promise<VideoMeta[]> {
  return request(READ_ONLY ? dataUrl('videos.json') : '/api/videos')
}

export function getVideo(id: string): Promise<Video> {
  const name = encodeURIComponent(id)
  return request(
    READ_ONLY ? dataUrl(`videos/${name}.json`) : `/api/videos/${name}`,
  )
}

/** The cards of all videos together. The hosted copy has them ready. */
export async function listCards(videos: VideoMeta[]): Promise<Cards> {
  if (READ_ONLY) {
    return request(dataUrl('cards.json'))
  }
  const ready = videos.filter((video) => video.status === 'ready')
  const loaded = await Promise.all(ready.map((video) => getVideo(video.id)))
  return collectCards(
    loaded.filter(
      (video): video is ReadyVideo =>
        !!video.vocabulary && !!video.grammar && !!video.segments,
    ),
  )
}

/** `download` keeps a copy of the video on this computer and plays that. */
export function submitVideo(
  url: string,
  download = false,
): Promise<VideoMeta> {
  return request('/api/videos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, download }),
  })
}

/** Start downloading the video of a finished video. */
export function downloadVideo(id: string): Promise<VideoMeta> {
  return request(`/api/videos/${encodeURIComponent(id)}/download`, {
    method: 'POST',
  })
}

/** Replace the analysis with its version on GitHub. */
export function pullVideo(id: string): Promise<{ updated: boolean }> {
  return request(`/api/videos/${encodeURIComponent(id)}/pull`, {
    method: 'POST',
  })
}

export function videoFileUrl(id: string): string {
  return `/api/videos/${encodeURIComponent(id)}/file`
}

/** Put a video in a folder, or in none with an empty name. */
export function moveVideo(id: string, folder: string): Promise<VideoMeta> {
  return request(`/api/videos/${encodeURIComponent(id)}/folder`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folder }),
  })
}

/** Rename a folder. An empty name takes its videos out of it. */
export function renameFolder(
  folder: string,
  name: string,
): Promise<{ moved: number }> {
  return request('/api/folders/rename', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folder, name }),
  })
}

/** The YouTube playlist that this computer watches for new videos. */
export function getInbox(): Promise<InboxStatus> {
  return request('/api/inbox')
}

export function connectInbox(url: string): Promise<InboxStatus> {
  return request('/api/inbox', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  })
}

export function disconnectInbox(): Promise<InboxStatus> {
  return request('/api/inbox', { method: 'DELETE' })
}

/** Read the playlist now instead of at the next interval. */
export function checkInbox(): Promise<InboxStatus> {
  return request('/api/inbox/check', { method: 'POST' })
}

/** Why this copy could not pull the newest version, or an empty text. */
export function getUpdateError(): Promise<string> {
  return request<{ error: string }>('/api/update').then(({ error }) => error)
}

/** Exchange the finished videos with GitHub: commit, pull, and push. */
export function syncVideos(): Promise<SyncResult> {
  return request('/api/sync', { method: 'POST' })
}

export function deleteVideo(id: string): Promise<void> {
  return request(`/api/videos/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}
