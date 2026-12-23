import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { staticSite } from './static-site'

// The Python backend (FastAPI + uvicorn) listens on port 8000 in development.
// Requests to /api are proxied there so the frontend can use relative URLs.
const BACKEND_URL = process.env.BACKEND_URL ?? 'http://127.0.0.1:8000'

// `--mode static` builds the hosted copy: the app and the analyses as files.
const VIDEOS = fileURLToPath(new URL('../data/videos', import.meta.url))
const SITE_BASE = process.env.SITE_BASE ?? '/korean-podcast-learner/'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  base: mode === 'static' ? SITE_BASE : '/',
  plugins: [
    react(),
    tailwindcss(),
    ...(mode === 'static' ? [staticSite(VIDEOS)] : []),
  ],
  server: {
    host: '0.0.0.0',
    // Vite refuses a hostname that it does not know.
    allowedHosts: ['acliu-main-pc'],
    port: 5173,
    proxy: {
      '/api': {
        target: BACKEND_URL,
        changeOrigin: true,
      },
    },
  },
}))
