export function teamAddress(raw: string, current: string) {
  const input = raw.trim()
  if (!/^https:\/\/[^/?#@\\%\s]+\/?$/i.test(input)) return ''
  try {
    const url = new URL(input)
    if (
      url.origin === current ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    )
      return ''
    return url.origin
  } catch {
    return ''
  }
}
