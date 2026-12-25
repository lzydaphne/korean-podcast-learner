import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import HaruNotice from './components/HaruNotice'
import HomePage from './pages/HomePage'
import StarsPage from './pages/StarsPage'
import StudyPage from './pages/StudyPage'
import VideoLayout from './pages/VideoLayout'
import WatchPage from './pages/WatchPage'
import WordsPage from './pages/WordsPage'

export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/words" element={<WordsPage />} />
        <Route path="/stars" element={<StarsPage />} />
        <Route path="/v/:id" element={<VideoLayout />}>
          <Route index element={<Navigate to="study" replace />} />
          <Route path="study" element={<StudyPage />} />
          <Route path="watch" element={<WatchPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <HaruNotice />
    </BrowserRouter>
  )
}
