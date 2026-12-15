// Télécharge le modèle de reconnaissance de la parole (Whisper « base », ONNX quantifié, ~79 Mo)
// dans .cache/whisper-base/. Chaque fichier est vérifié (empreinte SHA-256) ; un fichier déjà bon n'est pas retéléchargé.
// Usage : node scripts/fetch-whisper.mjs     (le build avec --sous-titres l'appelle tout seul)
import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const MODEL = 'Xenova/whisper-base'
const REVISION = '64da57285918e20ea79ea5c88eed7197933abaa8'

/** Les 7 fichiers que Transformers.js lit, avec leur empreinte. */
export const FILES = {
  'config.json': 'd1d347fdb422e6347c2f843a90d375aa67ea3f4b3e20d2c3075f9a9f6243685b',
  'generation_config.json': '3bba359e33fdd6dc1c10f71846a477d339b0242f462f70ea1dd73274caa38d05',
  'preprocessor_config.json': 'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d',
  'tokenizer.json': '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566',
  'tokenizer_config.json': '2a4c4281cf9f51ac6ccc406fdc711a087afe6530f671fa7b80953edc498275ce',
  'onnx/encoder_model_quantized.onnx': '3e345e977b55620a37c0c2b2af0644e019afdfad562dcf71eb929bb7274285f9',
  'onnx/decoder_model_merged_quantized.onnx': 'a6beb6baabb66f00b6a686d828c95ffca6146d51900cbad0266cad38f64cf861',
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
export const CACHE = join(root, '.cache', 'whisper-base')
// WHISPER_MIRROR permet de pointer vers une copie locale (ou interne) du dépôt du modèle.
const BASE = (process.env.WHISPER_MIRROR ?? `https://huggingface.co/${MODEL}/resolve/${REVISION}`).replace(/\/$/, '')

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

export async function fetchWhisper() {
  for (const [path, hash] of Object.entries(FILES)) {
    const file = join(CACHE, path)
    const have = await readFile(file).catch(() => null)
    if (have && sha256(have) === hash) continue
    console.log(`Téléchargement de ${path}…`)
    const response = await fetch(`${BASE}/${path}`)
    if (!response.ok) throw new Error(`${path} : réponse ${response.status} de ${BASE}`)
    const bytes = Buffer.from(await response.arrayBuffer())
    if (sha256(bytes) !== hash) throw new Error(`${path} : empreinte inattendue, fichier refusé.`)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(`${file}.part`, bytes)
    await rename(`${file}.part`, file)
  }
  return CACHE
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await fetchWhisper()
  console.log(`Modèle prêt dans ${CACHE}`)
}
