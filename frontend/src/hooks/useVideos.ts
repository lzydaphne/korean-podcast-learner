import { useEffect, useRef, useState } from 'react'
import { getVideo } from '../lib/api'
import type { ReadyVideo, Video } from '../types/video'

const isReady = (video: Video): video is ReadyVideo =>
  !!video.segments && !!video.vocabulary && !!video.grammar

/** Load the videos with these ids, each once. Each shows as it arrives. */
export function useVideos(ids: string[]) {
  const [loaded, setLoaded] = useState<ReadonlyMap<string, ReadyVideo>>(
    new Map(),
  )
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set())
  const asked = useRef(new Set<string>())
  // The list is new in each render, its ids are not.
  const key = JSON.stringify(ids)

  useEffect(() => {
    for (const id of JSON.parse(key) as string[]) {
      if (asked.current.has(id)) {
        continue
      }
      asked.current.add(id)
      getVideo(id)
        .then((video) => {
          if (!isReady(video)) {
            throw new Error('not ready')
          }
          setLoaded((videos) => new Map(videos).set(id, video))
        })
        .catch(() => setFailed((videos) => new Set(videos).add(id)))
    }
  }, [key])

  return { loaded, failed }
}
