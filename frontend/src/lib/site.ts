/**
 * Whether this is the hosted copy (`vite build --mode static`): files only,
 * without the backend, so nothing can be analyzed or changed.
 */
export const READ_ONLY = import.meta.env.MODE === 'static'

/** The flashcard site. Its navigation links back to the hosted copy. */
export const HARU_URL = 'https://haruharukorean.netlify.app/'
