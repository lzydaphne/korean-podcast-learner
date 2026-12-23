export type Sky = 'dawn' | 'day' | 'dusk' | 'night'

/** The sky at an hour, with the same limits as Haru. */
export function skyOf(hour: number): Sky {
  if (hour < 5 || hour >= 19) {
    return 'night'
  }
  if (hour < 10) {
    return 'dawn'
  }
  return hour < 16 ? 'day' : 'dusk'
}
