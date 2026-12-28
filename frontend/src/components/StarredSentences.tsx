import { Link } from 'react-router-dom'
import { STARRED_SENTENCES, useStoredSet } from '../hooks/useStoredSet'
import { useVideos } from '../hooks/useVideos'
import { sentenceCard, sourceAt } from '../lib/haru'
import type { StarredVideo } from '../lib/stars'
import { formatTime } from '../lib/subtitles'
import HaruButton from './HaruButton'
import SceneBadge from './SceneBadge'
import StarButton from './StarButton'

interface Props {
  videos: StarredVideo[]
  /** Titles of the videos that this copy of the app has, by id. */
  titles: ReadonlyMap<string, string>
  /** The scene of a sentence, or ''. */
  sceneOf: (id: string, start: number) => string
}

const TIME_CLASS =
  'inline-flex min-h-9 shrink-0 items-center text-xs font-semibold text-accent tabular-nums hover:underline'

/** The hard sentences of all videos, by video. */
export default function StarredSentences({ videos, titles, sceneOf }: Props) {
  const [stars, setStar] = useStoredSet(STARRED_SENTENCES)
  const { loaded, failed } = useVideos(
    videos.map(({ id }) => id).filter((id) => titles.has(id)),
  )

  /** Why the text of a sentence is not there. */
  function missing(id: string) {
    if (!titles.has(id)) {
      return '這裡沒有這部影片，所以看不到句子。'
    }
    if (failed.has(id)) {
      return '無法載入這部影片，請重新整理。'
    }
    return loaded.has(id)
      ? '影片重新分析過，對不到原本的句子。'
      : '載入中…'
  }

  return (
    <>
      {videos.map(({ id, starts }) => {
        const video = loaded.get(id)
        return (
          <section key={id} className="mt-2 rounded-2xl bg-card px-3.5 py-3">
            <h2 className="truncate text-sm font-semibold text-muted">
              {titles.get(id) ?? '其他影片'}
            </h2>
            <ul className="divide-y divide-line">
              {starts.map((start) => {
                const star = `${id}|${start}`
                const segment = video?.segments.find(
                  (item) => item.start === start,
                )
                const time = `▶ ${formatTime(start)}`
                const scene = sceneOf(id, start)
                return (
                  <li key={star} className="flex items-start gap-2 py-2">
                    {titles.has(id) ? (
                      <Link
                        to={`/v/${id}/watch?t=${start}`}
                        title="從這一句開始播放"
                        className={TIME_CLASS}
                      >
                        {time}
                      </Link>
                    ) : (
                      <a
                        href={sourceAt(
                          `https://www.youtube.com/watch?v=${id}`,
                          start,
                        )}
                        target="_blank"
                        rel="noreferrer"
                        title="在 YouTube 播放"
                        className={TIME_CLASS}
                      >
                        {time}
                      </a>
                    )}
                    <div className="min-w-0 flex-1 pt-1">
                      {segment ? (
                        <>
                          <p lang="ko" className="font-semibold">
                            {segment.ko}
                          </p>
                          <p className="text-sm text-muted">
                            {segment.zh}
                            {scene && ' '}
                            {scene && <SceneBadge scene={scene} />}
                          </p>
                        </>
                      ) : (
                        <p className="text-sm text-muted">{missing(id)}</p>
                      )}
                    </div>
                    {video && segment && (
                      <HaruButton
                        label="收藏句子到 Haru"
                        text={segment.ko}
                        card={() => sentenceCard(segment, video)}
                      />
                    )}
                    <StarButton
                      starred={stars.has(star)}
                      onChange={(on) => setStar(star, on)}
                    />
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </>
  )
}
