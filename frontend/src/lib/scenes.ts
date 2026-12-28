import type { SceneStart } from '../types/video'

/** A word that is used everywhere belongs to no scene. */
export const ANY_SCENE = '通用'
/** A word in this many scenes needs a clear favorite to belong to one. */
const MANY_SCENES = 4
const MIN_USES = 3
const MIN_SHARE = 0.25
const MIN_LIFT = 2.5

/** The scene of a moment in a video, or '' when the video has none. */
export function sceneAt(scenes: SceneStart[] | undefined, time: number) {
  let found = ''
  for (const { start, scene } of scenes ?? []) {
    if (start > time) {
      break
    }
    found = scene
  }
  return found
}

/**
 * The scene that a word belongs to. `uses` has the number of its sentences
 * by scene, `sizes` the number of all sentences by scene. The size counts,
 * or most words would belong to the longest scene.
 */
export function mainScene(
  uses: ReadonlyMap<string, number>,
  sizes: ReadonlyMap<string, number>,
): string {
  const sum = (counts: Iterable<number>) =>
    [...counts].reduce((total, count) => total + count, 0)
  const all = sum(sizes.values())
  const known = [...uses].filter(([scene]) => scene)
  const total = sum(known.map(([, count]) => count))
  if (total === 0) {
    return ''
  }
  const size = (scene: string) => sizes.get(scene) ?? 1
  const candidates =
    known.length < MANY_SCENES
      ? known
      : known.filter(
          ([scene, count]) =>
            count >= MIN_USES &&
            count / total >= MIN_SHARE &&
            count / total / (size(scene) / all) >= MIN_LIFT,
        )
  const score = ([scene, count]: [string, number]) =>
    count / Math.sqrt(size(scene))
  candidates.sort((a, b) => score(b) - score(a))
  return candidates[0]?.[0] ?? ANY_SCENE
}

/** The scenes in `scenes` with their counts, the most frequent first. */
export function countScenes(scenes: string[]): [string, number][] {
  const counts = new Map<string, number>()
  for (const scene of scenes) {
    if (scene) {
      counts.set(scene, (counts.get(scene) ?? 0) + 1)
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1])
}
