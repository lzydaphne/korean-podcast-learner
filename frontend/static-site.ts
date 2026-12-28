import { copyFileSync, existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { collectCards } from './src/lib/words'

/** Read the finished videos, newest first, as the backend returns them. */
export function readVideos(root: string) {
  return readdirSync(root)
    .map((id) => join(root, id))
    .filter(
      (dir) =>
        existsSync(join(dir, 'meta.json')) &&
        existsSync(join(dir, 'content.json')),
    )
    .map((dir) => ({
      meta: {
        ...JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8')),
        scenes: existsSync(join(dir, 'scenes.json'))
          ? JSON.parse(readFileSync(join(dir, 'scenes.json'), 'utf8'))
          : [],
        // Only this computer has the downloaded video file.
        local_video: false,
        video_download: '',
      },
      content: JSON.parse(readFileSync(join(dir, 'content.json'), 'utf8')),
    }))
    .filter(({ meta }) => meta.status === 'ready')
    .sort((a, b) => (b.meta.created_at ?? 0) - (a.meta.created_at ?? 0))
}

/** Put the analyses next to the app, in place of the backend. */
export function staticSite(root: string): Plugin {
  let outDir = ''
  return {
    name: 'static-site',
    configResolved(config) {
      outDir = join(config.root, config.build.outDir)
    },
    generateBundle() {
      const videos = readVideos(root)
      const emit = (fileName: string, value: unknown) =>
        this.emitFile({
          type: 'asset',
          fileName,
          source: JSON.stringify(value),
        })
      emit('data/videos.json', videos.map(({ meta }) => meta))
      emit(
        'data/cards.json',
        collectCards(
          videos.map(({ meta, content }) => ({
            ...content,
            id: meta.id,
            scenes: meta.scenes,
          })),
        ),
      )
      for (const { meta, content } of videos) {
        emit(`data/videos/${meta.id}.json`, { ...meta, ...content })
      }
    },
    closeBundle() {
      // GitHub Pages serves 404.html for a path such as /v/<id>/study.
      copyFileSync(join(outDir, 'index.html'), join(outDir, '404.html'))
    },
  }
}
