import { jumpFrom, loadStudyView, saveStudyView } from './studyView'
import type { StudyView } from './studyView'

const VIEW: StudyView = {
  tab: 'grammar',
  levels: ['2級'],
  query: '가',
  sort: 'level',
  limit: 120,
  starsWanted: true,
  lookup: null,
  scroll: 800,
}

describe('study view', () => {
  beforeEach(() => sessionStorage.clear())

  it('keeps a view per video', () => {
    saveStudyView('a', VIEW)
    expect(loadStudyView('a')).toEqual(VIEW)
    expect(loadStudyView('b')).toEqual({})
  })

  it('ignores a damaged value', () => {
    sessionStorage.setItem('study-view:a', '{')
    expect(loadStudyView('a')).toEqual({})
  })
})

describe('jumpFrom', () => {
  it('returns to the study page that the link is on', () => {
    expect(jumpFrom('/v/a/study', { restore: true })).toEqual({
      from: '/v/a/study',
    })
  })

  it('keeps the study page over a second jump in watch mode', () => {
    expect(jumpFrom('/v/a/watch', { from: '/v/b/study' })).toEqual({
      from: '/v/b/study',
    })
  })

  it('offers no return from other pages', () => {
    expect(jumpFrom('/words', null)).toEqual({})
  })
})
