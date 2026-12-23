export const SPEEDS = [0.5, 0.75, 1, 1.25] as const

const KEY = 'playback-speed'

export function loadSpeed(): number {
  try {
    const stored = Number(localStorage.getItem(KEY))
    return SPEEDS.find((speed) => speed === stored) ?? 1
  } catch {
    return 1
  }
}

export function saveSpeed(speed: number) {
  try {
    localStorage.setItem(KEY, String(speed))
  } catch {
    // Private browsing can refuse storage. The speed still changes.
  }
}
