/** Copy text. Throws when the browser refuses. */
export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    return
  } catch {
    // Over plain http, as on another device of the home network, browsers
    // have no clipboard API. Others refuse it without a permission.
  }
  const area = document.createElement('textarea')
  area.value = text
  area.readOnly = true
  area.style.cssText = 'position:fixed;top:0;opacity:0'
  const focused = document.activeElement
  document.body.append(area)
  area.select()
  const copied = document.execCommand('copy')
  area.remove()
  if (focused instanceof HTMLElement) {
    focused.focus({ preventScroll: true })
  }
  if (!copied) {
    throw new Error('The browser refused to copy.')
  }
}
