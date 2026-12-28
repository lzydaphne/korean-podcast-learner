import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { listCards, listVideos } from '../lib/api'
import type { Cards, Place } from '../lib/words'
import type { VideoMeta } from '../types/video'

export interface CardIndex {
  cards: Cards
  /** Video titles by id. */
  titles: ReadonlyMap<string, string>
  videos: VideoMeta[]
}

/** Load the cards of all videos. */
export function useCards(wanted = true) {
  const [index, setIndex] = useState<CardIndex | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!wanted) {
      return
    }
    let left = false
    listVideos()
      .then(async (videos) => {
        const cards = await listCards(videos)
        if (!left) {
          setIndex({
            cards,
            titles: new Map(videos.map(({ id, title }) => [id, title])),
            videos,
          })
        }
      })
      .catch((reason: Error) => {
        if (!left) {
          setError(reason.message)
        }
      })
    return () => {
      left = true
    }
  }, [wanted])

  return { index, error }
}

export interface Elsewhere {
  /** The places of a card outside the open video. */
  words: ReadonlyMap<string, Place[]>
  grammar: ReadonlyMap<string, Place[]>
  titles: ReadonlyMap<string, string>
}

/** Set while a video is open and the other videos are loaded. */
export const ElsewhereContext = createContext<Elsewhere | null>(null)

export const useElsewhere = () => useContext(ElsewhereContext)

/** Where the cards of one video appear in the others. */
export function useOtherVideos(videoId: string, wanted: boolean) {
  const { index } = useCards(wanted)
  return useMemo(() => {
    if (!index) {
      return null
    }
    const others = (cards: { id: string; videos: Place[] }[]) =>
      new Map(
        cards.map((card) => [
          card.id,
          card.videos.filter(({ id }) => id !== videoId),
        ]),
      )
    return {
      words: others(index.cards.words),
      grammar: others(index.cards.grammar),
      titles: index.titles,
    }
  }, [index, videoId])
}
