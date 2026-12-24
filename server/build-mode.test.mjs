import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isCloudBuild } from './build-mode.mjs'

test('Server mandiri menolak penanda Vercel serta skrip awal lama', () => {
  const flag = 'window.__TEAMOUR_SHARED__=true;window.__TEAMOUR_CLOUD__=true;'
  assert.equal(isCloudBuild('<meta name="teamour-cloud" content="true">'), true)
  assert.equal(isCloudBuild('<script>' + flag + '</script>'), true)
  const html =
    '<script src="/assets/start-abc.js"></script><script src="./assets/start-def.js"></script>'
  assert.equal(
    isCloudBuild(html, (file) => (file === 'assets/start-def.js' ? flag : '')),
    true,
  )
  assert.equal(
    isCloudBuild(html, () => 'window.__TEAMOUR_SHARED__=true;'),
    false,
  )
  assert.equal(isCloudBuild('<script type="module" src="./assets/index-123.js"></script>'), false)
})
