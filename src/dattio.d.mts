export function counts(tasks: { status: string }[]): {
  total: number
  selesai: number
  terhambat: number
  ditinjau: number
  revisi: number
}
export function catalog(): Promise<{ models: { name: string; id: string | null }[] }>
export function requestAdvice(
  input: string,
  options: { name: string; token: string; request: typeof fetch },
): Promise<{ model: string; text: string }>
