// Emballe le modèle pour l'artefact : un artefact ne sert pas les fichiers .onnx, mais il sert le JavaScript.
// Chaque fichier devient une suite de petits modules `export default "<base64>"` (moins de 32 Mo chacun),
// décrits par whisper-model/manifest.json. Le Studio les relit au moment de transcrire (src/whisperCore.ts).
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { CACHE, FILES, MODEL } from './fetch-whisper.mjs'

/** Multiple de 3 : chaque morceau se décode seul en base64, sans reste. */
const PART_BYTES = 12 * 1024 * 1024

export async function packWhisper(outDir) {
  await mkdir(outDir, { recursive: true })
  const files = []
  let n = 0
  for (const path of Object.keys(FILES)) {
    const bytes = await readFile(join(CACHE, path))
    const parts = []
    for (let from = 0; from < bytes.length; from += PART_BYTES) {
      const name = `p${n++}.js`
      const text = bytes.subarray(from, from + PART_BYTES).toString('base64')
      await writeFile(join(outDir, name), `export default "${text}"\n`)
      parts.push(name)
    }
    files.push({ path, size: bytes.length, parts })
  }
  await writeFile(join(outDir, 'manifest.json'), JSON.stringify({ model: MODEL, files }, null, 1))
  return files.reduce((total, f) => total + f.parts.length, 0)
}
