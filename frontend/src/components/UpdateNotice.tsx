import { useEffect, useState } from 'react'
import { getUpdateError } from '../lib/api'

const REFRESH_MS = 60_000

/** Says why the app does not update itself. Nothing when it does. */
export default function UpdateNotice() {
  const [error, setError] = useState('')

  useEffect(() => {
    const refresh = () =>
      getUpdateError()
        .then(setError)
        // The page itself reports a backend that does not answer.
        .catch(() => undefined)
    void refresh()
    const timer = window.setInterval(refresh, REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [])

  return error ? (
    <p className="mt-3 text-sm break-words whitespace-pre-line text-muted">
      <span className="font-semibold">自動更新：</span>
      {error}
    </p>
  ) : null
}
