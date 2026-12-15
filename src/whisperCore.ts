/**
 * Reconnaissance de la parole : Whisper « base » (OpenAI, licence MIT) via Transformers.js, dans le navigateur.
 * Le modèle est livré avec le Studio sous forme de petits fichiers JavaScript (dossier whisper-model/),
 * car un artefact ne sert pas les fichiers .onnx. Tout reste sur l'appareil.
 */
import { env, pipeline } from '@huggingface/transformers'
import type { Word } from './captions'

export type Report = (ratio: number, label: string) => void

interface Manifest {
  model: string
  files: { path: string; size: number; parts: string[] }[]
}

type Recognition = { text: string; chunks?: { text: string; timestamp: [number, number | null] }[] }

/** Préfixe fictif : transformers.js cherche les fichiers « en local », notre fetch les sert depuis la mémoire. */
const LOCAL = '/studio-whisper/'

function fromBase64(text: string): Uint8Array {
  const native = (Uint8Array as unknown as { fromBase64?: (s: string) => Uint8Array }).fromBase64
  if (native) return native(text)
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

async function loadFiles(base: string, report: Report): Promise<{ model: string; files: Map<string, Uint8Array> }> {
  const response = await fetch(new URL('whisper-model/manifest.json', base))
  if (!response.ok) throw new Error('Le modèle de reconnaissance de la parole est absent de cette version du Studio.')
  const manifest = (await response.json()) as Manifest
  const parts = manifest.files.reduce((n, f) => n + f.parts.length, 0)
  const files = new Map<string, Uint8Array>()
  let done = 0
  for (const file of manifest.files) {
    const bytes = new Uint8Array(file.size)
    let at = 0
    for (const part of file.parts) {
      const module = (await import(/* @vite-ignore */ new URL(`whisper-model/${part}`, base).href)) as { default: string }
      const chunk = fromBase64(module.default)
      bytes.set(chunk, at)
      at += chunk.length
      report(++done / parts, 'Chargement du modèle…')
    }
    if (at !== file.size) throw new Error(`Modèle incomplet (${file.path}).`)
    files.set(file.path, bytes)
  }
  return { model: manifest.model, files }
}

/** Charge le modèle et renvoie la fonction qui transcrit un son mono à 16 kHz en mots datés (en secondes). */
export async function createTranscriber(base: string, report: Report): Promise<(audio: Float32Array) => Promise<Word[]>> {
  const { model, files } = await loadFiles(base, report)

  const realFetch = env.fetch
  env.allowRemoteModels = false
  env.allowLocalModels = true
  env.localModelPath = LOCAL
  env.useBrowserCache = false
  // Pas d'isolation entre origines dans un artefact : un seul fil de calcul.
  const onnx = env.backends.onnx as { wasm: { wasmPaths: unknown; numThreads: number } }
  onnx.wasm.wasmPaths = new URL('ort/', base).href
  onnx.wasm.numThreads = 1
  env.fetch = (input, init) => {
    const url = String(input)
    const prefix = `${LOCAL}${model}/`
    const at = url.indexOf(prefix)
    if (at < 0) return realFetch(input, init)
    const bytes = files.get(url.slice(at + prefix.length))
    if (!bytes) return Promise.resolve(new Response(null, { status: 404 }))
    return Promise.resolve(new Response(bytes as BlobPart, { status: 200 }))
  }

  report(1, 'Démarrage de la reconnaissance…')
  const recognizer = await pipeline('automatic-speech-recognition', model, { dtype: 'q8', device: 'wasm' })
  files.clear()

  return async (audio) => {
    const result = (await recognizer(audio, {
      return_timestamps: 'word',
      language: 'french',
      task: 'transcribe',
      chunk_length_s: 30,
      stride_length_s: 5,
    })) as Recognition
    const length = audio.length / 16_000
    const chunks = result.chunks ?? []
    return chunks.map((chunk, i) => {
      const [start, end] = chunk.timestamp
      // Whisper ne date pas toujours la fin du dernier mot : on prend le début du mot suivant, ou la fin du son.
      return { text: chunk.text, start: start ?? 0, end: end ?? chunks[i + 1]?.timestamp[0] ?? length }
    })
  }
}
