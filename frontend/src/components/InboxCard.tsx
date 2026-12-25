import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import {
  checkInbox,
  connectInbox,
  disconnectInbox,
  getInbox,
  submitVideo,
} from '../lib/api'
import { inboxChecked, inboxMessage } from '../lib/inbox'
import type { InboxStatus } from '../lib/inbox'

const REFRESH_MS = 15000
const QUIET_BUTTON =
  'min-h-11 rounded-xl px-3 text-sm font-semibold text-accent hover:bg-accent-soft disabled:opacity-45'

/** The YouTube playlist that brings videos from the phone. */
export default function InboxCard({ onChange }: { onChange: () => void }) {
  const [status, setStatus] = useState<InboxStatus | null>(null)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    // The list of videos already reports a backend that does not answer.
    const load = () => getInbox().then(setStatus, () => undefined)
    void load()
    const timer = window.setInterval(load, REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [])

  async function run(action: () => Promise<InboxStatus>) {
    setBusy(true)
    setError('')
    try {
      setStatus(await action())
      setUrl('')
      onChange()
    } catch (reason) {
      setError((reason as Error).message)
    }
    setBusy(false)
  }

  function handleConnect(event: FormEvent) {
    event.preventDefault()
    void run(() => connectInbox(url))
  }

  if (!status) {
    return null
  }
  return (
    <details className="mt-3 rounded-2xl bg-card px-4">
      <summary className="flex min-h-12 cursor-pointer items-center gap-2 text-sm">
        <span className="shrink-0 font-semibold">從手機加影片</span>
        <span className="min-w-0 truncate text-muted">
          {status.playlist
            ? `${status.title}：${inboxMessage(status)}`
            : '尚未設定'}
        </span>
      </summary>
      <div className="pb-4 text-sm">
        {status.playlist ? (
          <>
            <p>
              在手機的 YouTube 把影片存到「{status.title}
              」，這台電腦開著時會自動分析。每 5 分鐘檢查一次，一天最多{' '}
              {status.limit} 部。
            </p>
            <p role="status" className="mt-2 text-muted">
              {inboxMessage(status)}
            </p>
            <p className="mt-1 text-muted">
              {inboxChecked(status)}數量不對的話，看看影片是不是
              <a
                href={`https://www.youtube.com/playlist?list=${status.playlist}`}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-accent"
              >
                存到這個清單
              </a>
              。
            </p>
            {status.missing.length > 0 && (
              <>
                <p className="mt-3 font-semibold">
                  以前處理過，但不在這台電腦的影片
                </p>
                <p className="text-muted">
                  可能刪除或取消過，所以不會自動再分析。如果是另一台電腦分析的，先按「同步」。
                </p>
                <ul className="mt-1">
                  {status.missing.map((video) => (
                    <li key={video.id} className="flex items-center gap-2">
                      <a
                        href={video.url}
                        target="_blank"
                        rel="noreferrer"
                        className="min-w-0 flex-1 font-semibold text-accent"
                      >
                        {video.title}
                      </a>
                      <button
                        type="button"
                        disabled={busy}
                        className={`shrink-0 ${QUIET_BUTTON}`}
                        onClick={() =>
                          void run(async () => {
                            await submitVideo(video.url)
                            return getInbox()
                          })
                        }
                      >
                        重新分析
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {status.skipped.length > 0 && (
              <>
                <p className="mt-3 font-semibold">沒有自動處理的影片</p>
                <ul className="mt-1 space-y-2">
                  {status.skipped.map((video) => (
                    <li key={video.id}>
                      <a
                        href={video.url}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-accent"
                      >
                        {video.title}
                      </a>
                      <p className="text-muted">{video.error}</p>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div className="mt-2 -ml-3">
              <button
                type="button"
                disabled={busy}
                className={QUIET_BUTTON}
                onClick={() => void run(checkInbox)}
              >
                {busy ? '檢查中…' : '立即檢查'}
              </button>
              <button
                type="button"
                disabled={busy}
                className={QUIET_BUTTON}
                onClick={() => void run(disconnectInbox)}
              >
                停止使用這個清單
              </button>
            </div>
          </>
        ) : (
          <>
            <ol className="list-decimal space-y-1 pl-5">
              <li>在 YouTube 建立一個播放清單，隱私設定選「不公開」。</li>
              <li>按清單的「分享」複製連結，貼在下面。</li>
              <li>之後在手機看到好影片，按「儲存」放進這個清單。</li>
            </ol>
            <p className="mt-2 text-muted">
              只在一台電腦設定，兩台會重複分析。清單裡現有的影片也會開始處理。
            </p>
            <form onSubmit={handleConnect} className="mt-3 flex gap-2">
              <input
                type="text"
                inputMode="url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="貼上播放清單的連結"
                aria-label="播放清單連結"
                className="min-h-11 min-w-0 flex-1 rounded-xl bg-accent-soft px-3 text-base"
              />
              <button
                type="submit"
                disabled={busy || !url.trim()}
                className="min-h-11 shrink-0 rounded-xl bg-fill px-4 font-semibold text-white disabled:opacity-45"
              >
                {busy ? '連接中…' : '連接'}
              </button>
            </form>
          </>
        )}
        {error && (
          <p role="alert" className="mt-2 font-semibold text-danger">
            {error}
          </p>
        )}
      </div>
    </details>
  )
}
