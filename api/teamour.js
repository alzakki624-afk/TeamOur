import { waitUntil } from '@vercel/functions'
import { createCloudApp } from '../server/vercel-runtime.mjs'

export default { fetch: createCloudApp({ waitUntil }) }
