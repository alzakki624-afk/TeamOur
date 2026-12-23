export function counts(tasks: { status: string }[]): {
  total: number
  selesai: number
  terhambat: number
  ditinjau: number
  revisi: number
}
export function catalog(request?: typeof fetch): Promise<{
  models: { name: string; id: string | null }[]
}>
export function requestAdvice(
  input: string,
  options: { name: string; token: string; request: typeof fetch },
): Promise<{ model: string; text: string }>
export type ChatMessage = { role: 'user' | 'assistant'; content: string }
export function validChatMessages(messages: unknown): messages is ChatMessage[]
export function requestChat(
  messages: readonly ChatMessage[],
  options: {
    name: string
    token: string
    request?: typeof fetch
    beforeSend?: () => void
    stats?: ReturnType<typeof counts>
  },
): Promise<{ model: string; text: string; action?: string }>
