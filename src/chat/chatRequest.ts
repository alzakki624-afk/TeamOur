import type { ChatMessage, counts } from '../dattio.mjs'
import type { ChatFile } from './chatFiles'

export const chatEndpoint = 'https://teamour.baku-hisap-part94.chatgpt.site/api/chat'
type Payload = { messages: ChatMessage[]; attachments: ChatFile[]; stats?: ReturnType<typeof counts> }
type Answer = { model: string; text: string; action?: string }

export async function chatRequest(input: Payload, signal: AbortSignal): Promise<Answer> {
  const response = await fetch(chatEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-TeamOur': 'app' },
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
    body: JSON.stringify(input),
  })
  const result = await response.json().catch(() => null)
  if (
    !response.ok ||
    typeof result?.text !== 'string' ||
    !result.text.trim() ||
    typeof result?.model !== 'string'
  )
    throw Error(
      typeof result?.error === 'string'
        ? result.error
        : 'Layanan belum dapat menjawab. Coba lagi nanti.',
    )
  return result
}
