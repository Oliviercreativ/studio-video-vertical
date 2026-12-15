/** Fil de calcul de la reconnaissance de la parole : la page reste fluide pendant la transcription. */
import type { Word } from './captions'
import { createTranscriber } from './whisperCore'

export type ToWorker = { type: 'run'; base: string; audio: Float32Array }
export type FromWorker =
  | { type: 'status'; ratio: number; label: string }
  | { type: 'loaded' }
  | { type: 'done'; words: Word[] }
  | { type: 'error'; message: string }

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null
  postMessage(message: FromWorker): void
}

scope.onmessage = async ({ data }) => {
  try {
    const transcribe = await createTranscriber(data.base, (ratio, label) => scope.postMessage({ type: 'status', ratio, label }))
    scope.postMessage({ type: 'loaded' })
    scope.postMessage({ type: 'done', words: await transcribe(data.audio) })
  } catch (error) {
    scope.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) })
  }
}
