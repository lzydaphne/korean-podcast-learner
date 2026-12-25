import { useEffect, useState } from 'react'
import { getVideo } from '../lib/api'
import { grammarCard, sourceAt, vocabCard } from '../lib/haru'
import type { HaruCard } from '../lib/haru'
import type { CommonGrammar, CommonWord } from '../lib/words'
import { grammarKey } from '../lib/words'

/** Haru takes only text with a whole Korean syllable. */
const isKorean = (card: HaruCard) => /[가-힣]/.test(card.korean)

/**
 * The Haru cards of words and grammar, with the explanation and moment of
 * the first video that has each. Null until they are loaded: the button
 * must open Haru during the click, or the browser blocks it.
 */
export function useHaruCards(words?: CommonWord[], grammar?: CommonGrammar[]) {
  const [cards, setCards] = useState<HaruCard[] | null>(null)
  const [error, setError] = useState('')
  // The lists are new in each render, their ids are not.
  const key = JSON.stringify([
    words?.map(({ id, videos }) => [id, videos[0]]),
    grammar?.map(({ id, videos }) => [id, videos[0]]),
  ])

  useEffect(() => {
    type Item = [string, { id: string; start: number }]
    const [wanted, rules] = JSON.parse(key) as [Item[] | null, Item[] | null]
    if (!wanted || !rules) {
      return
    }
    let left = false
    const ids = new Set([...wanted, ...rules].map(([, place]) => place.id))
    Promise.all([...ids].map(getVideo))
      .then((loaded) => {
        const videos = new Map(loaded.map((video) => [video.id, video]))
        const found: HaruCard[] = []
        for (const [id, place] of wanted) {
          const video = videos.get(place.id)
          const entry = video?.vocabulary?.find((item) => item.id === id)
          if (video && entry) {
            found.push(vocabCard(entry, sourceAt(video.url, place.start)))
          }
        }
        for (const [id, place] of rules) {
          const video = videos.get(place.id)
          const entry = video?.grammar?.find((item) => grammarKey(item) === id)
          if (video && entry) {
            found.push(grammarCard(entry, sourceAt(video.url, place.start)))
          }
        }
        if (!left) {
          setCards(found.filter(isKorean))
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
  }, [key])

  return { cards, error }
}
