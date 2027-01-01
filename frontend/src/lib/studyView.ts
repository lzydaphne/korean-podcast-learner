import type { Level } from '../types/video'
import type { VocabSort } from './study'

export type StudyTab = 'vocabulary' | 'grammar' | 'transcript'

/** What study mode showed when the viewer left it. */
export interface StudyView {
  tab: StudyTab
  levels: Level[]
  query: string
  sort: VocabSort
  limit: number
  starsWanted: boolean
  lookup: string | null
  scroll: number
}

/** The state of a link. Both survive a reload of the page. */
export interface JumpState {
  /** On a link into watch mode: the study page that it leaves. */
  from?: string
  /** On a link into study mode: open it as it was left. */
  restore?: boolean
}

const key = (videoId: string) => `study-view:${videoId}`

export function saveStudyView(videoId: string, view: StudyView) {
  try {
    sessionStorage.setItem(key(videoId), JSON.stringify(view))
  } catch {
    // Private browsing can refuse storage. Study mode then starts anew.
  }
}

export function loadStudyView(videoId: string): Partial<StudyView> {
  try {
    return JSON.parse(sessionStorage.getItem(key(videoId)) ?? '{}') ?? {}
  } catch {
    return {}
  }
}

/** The study page to return to after a link on this page is followed. */
export function jumpFrom(pathname: string, state: unknown): JumpState {
  const from = pathname.endsWith('/study')
    ? pathname
    : (state as JumpState | null)?.from
  return from ? { from } : {}
}
