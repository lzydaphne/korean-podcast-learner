import { Link } from 'react-router-dom'
import { loadLastVideo, loadPosition } from '../lib/position'
import { skyOf } from '../lib/sky'
import { formatTime } from '../lib/subtitles'
import type { VideoMeta } from '../types/video'

/** The sky card on top of the library: the video to go on with. */
export default function ContinueCard({ videos }: { videos: VideoMeta[] }) {
  const lastId = loadLastVideo()
  const last = videos.find(
    (video) => video.id === lastId && video.status === 'ready',
  )
  const position = last ? loadPosition(last.id, last.duration) : 0

  return (
    <section
      data-sky={skyOf(new Date().getHours())}
      className="sky mt-5 rounded-3xl p-6 sm:p-8"
    >
      {last ? (
        <>
          <p className="text-sm font-semibold opacity-90">接續上次</p>
          <h2
            lang="ko"
            className="mt-1 line-clamp-2 max-w-2xl text-xl leading-snug font-bold sm:text-2xl"
          >
            {last.title}
          </h2>
          <div className="mt-4 flex max-w-md items-center gap-3 text-sm tabular-nums">
            <span>{formatTime(position)}</span>
            <span className="relative h-1 flex-1 rounded-full bg-white/35">
              <span
                className="absolute top-1/2 h-4 w-4 -translate-1/2 rounded-full bg-[#ffd9a0]"
                style={{ left: `${progressOf(last, position)}%` }}
              />
            </span>
            <span>{formatTime(last.duration)}</span>
          </div>
          <Link
            to={`/v/${last.id}/watch`}
            className="mt-5 inline-flex min-h-12 items-center rounded-xl bg-white px-6 font-semibold text-[#1a2042]"
          >
            繼續看 →
          </Link>
        </>
      ) : (
        <>
          <h2 className="text-2xl font-bold text-balance">
            今天想聽哪一集？
          </h2>
          <p className="mt-1 opacity-90">
            挑一部影片，先看單字，或直接邊看邊學。
          </p>
        </>
      )}
    </section>
  )
}

function progressOf(video: VideoMeta, position: number) {
  return video.duration > 0
    ? Math.min(100, (position / video.duration) * 100)
    : 0
}
