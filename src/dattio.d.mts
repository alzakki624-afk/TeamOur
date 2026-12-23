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
export type ChatAttachment = { name: string; size: number } & (
  { kind: 'image'; dataUrl: string } | { kind: 'text'; text: string }
)
export function validChatMessages(messages: unknown): messages is ChatMessage[]
export function validChatAttachments(files: unknown): files is ChatAttachment[] | undefined
export function requestChat(
  messages: readonly ChatMessage[],
  options: {
    legacy?: boolean
    name?: string
    token: string
    request?: typeof fetch
    beforeSend?: () => void
    stats?: ReturnType<typeof counts>
    attachments?: readonly ChatAttachment[]
  },
): Promise<{ model: string; text: string; action?: string }>
