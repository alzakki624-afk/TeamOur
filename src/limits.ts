export const localAttachmentLimit = 250 * 1024
export const privateAttachmentLimit = 2 * 1024 * 1024
export function encodedLimit(bytes: number) {
  return Math.ceil(bytes / 3) * 4 + 64
}
