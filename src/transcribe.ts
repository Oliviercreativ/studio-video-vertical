/**
 * Côté page : lance la reconnaissance de la parole dans un Worker (la page reste fluide).
 * Si le navigateur refuse le Worker, on la fait dans la page (elle se fige alors un moment).
 * Les sous-titres automatiques n'existent que si le Studio est construit avec `--sous-titres`.
 */
import type { Word } from './captions'
import type { FromWorker } from './whisperWorker'

export type Report = (ratio: number, label: string) => void

/** Part de la barre de progression réservée au chargement du modèle. */
const LOAD_SHARE = 0.5
/** Vitesse mesurée : Whisper « base » transcrit environ 0,75 s de son par seconde de calcul. */
const SECONDS_PER_AUDIO_SECOND = 0.9

class WorkerUnavailable extends Error {}

function viaWorker(audio: Float32Array, signal: AbortSignal, report: Report): Promise<Word[]> {
  // À lire avant l'envoi : le transfert vide `audio` ici.
  const seconds = audio.length / 16_000
  return new Promise((resolve, reject) => {
    let worker: Worker
    try {
      worker = new Worker(new URL('whisper-worker.js', document.baseURI), { type: 'module' })
    } catch (e) {
      reject(new WorkerUnavailable(String(e)))
      return
    }
    let loaded = false
    let timer = 0
    const finish = (end: () => void): void => {
      clearInterval(timer)
      signal.removeEventListener('abort', onAbort)
      worker.terminate() // libère aussi la mémoire du modèle
      end()
    }
    const onAbort = (): void => finish(() => reject(signal.reason))
    signal.addEventListener('abort', onAbort)

    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (data.type === 'status') report(data.ratio * LOAD_SHARE, data.label)
      else if (data.type === 'loaded') {
        loaded = true
        const startedAt = performance.now()
        const estimate = seconds * SECONDS_PER_AUDIO_SECOND + 2
        timer = window.setInterval(() => {
          const elapsed = (performance.now() - startedAt) / 1000
          report(LOAD_SHARE + (1 - LOAD_SHARE) * Math.min(0.95, elapsed / estimate), `Transcription… ${Math.round(elapsed)} s`)
        }, 500)
      } else if (data.type === 'done') finish(() => resolve(data.words))
      else if (data.type === 'error') finish(() => reject(new Error(data.message)))
    }
    worker.onerror = (event) => {
      event.preventDefault()
      finish(() => reject(loaded ? new Error(event.message || 'La reconnaissance de la parole a planté.') : new WorkerUnavailable(event.message)))
    }
    // Le son est transféré (pas copié) : il n'est plus utilisable ici après l'envoi.
    worker.postMessage({ type: 'run', base: document.baseURI, audio }, [audio.buffer])
  })
}

async function inPage(audio: Float32Array, report: Report): Promise<Word[]> {
  const { createTranscriber } = await import('./whisperCore')
  const transcribe = await createTranscriber(document.baseURI, (ratio, label) => report(ratio * LOAD_SHARE, label))
  report(LOAD_SHARE, 'Transcription… la page peut se figer un moment.')
  await new Promise((resume) => setTimeout(resume, 50))
  return transcribe(audio)
}

/** Transcrit un son mono à 16 kHz en mots datés. `audio` est consommé. */
export async function transcribeWords(audio: Float32Array, signal: AbortSignal, report: Report): Promise<Word[]> {
  signal.throwIfAborted()
  const copy = audio.slice() // le Worker prend l'original ; la copie sert au repli
  try {
    return await viaWorker(audio, signal, report)
  } catch (e) {
    if (!(e instanceof WorkerUnavailable)) throw e
    console.warn('[sous-titres] Worker indisponible, repli dans la page :', e.message)
    return inPage(copy, report)
  }
}
