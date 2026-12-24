const cloudFlag = /\b__TEAMOUR_CLOUD__\s*=\s*true\b/

export function isCloudBuild(html, readAsset) {
  if (html.includes('name="teamour-cloud"') || cloudFlag.test(html)) return true
  // Earlier Vercel builds moved the inline flags into a hashed startup script.
  const scripts = /<script\b[^>]*\bsrc=["']\.?\/(assets\/start-[\w-]+\.js)["']/gi
  for (const [, file] of html.matchAll(scripts)) {
    if (cloudFlag.test(readAsset(file))) return true
  }
  return false
}
