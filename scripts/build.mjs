// Construit dist/ : le code (esbuild), les fichiers de public/ et le moteur de détourage MediaPipe.
import { build } from 'esbuild'
import { appendFile, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { fetchWhisper } from './fetch-whisper.mjs'
import { packWhisper } from './pack-whisper.mjs'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))

// Option : « npm run build -- --sous-titres » ajoute les sous-titres automatiques (Whisper), environ 130 Mo de plus.
const captions = process.argv.includes('--sous-titres')
const common = { bundle: true, format: 'esm', minify: true, target: 'es2022', legalComments: 'none', define: { __SOUS_TITRES__: String(captions) } }

await rm('dist', { recursive: true, force: true })

await build({
  ...common,
  entryPoints: ['src/main.ts'],
  splitting: true,
  outdir: 'dist',
  entryNames: 'app',
  chunkNames: 'chunks/[name]-[hash]',
})

await cp('public', 'dist', { recursive: true })

// Le moteur WebAssembly est copié depuis le paquet : seuls ces deux fichiers sont demandés au chargement.
await mkdir('dist/mediapipe/wasm', { recursive: true })
for (const file of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
  await cp(`node_modules/@mediapipe/tasks-vision/wasm/${file}`, `dist/mediapipe/wasm/${file}`)
}

if (captions) {
  // Le Worker de reconnaissance de la parole, son moteur ONNX (WebAssembly) et le modèle emballé en JavaScript.
  await build({ ...common, entryPoints: ['src/whisperWorker.ts'], outfile: 'dist/whisper-worker.js' })
  await mkdir('dist/ort', { recursive: true })
  for (const file of ['ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm']) {
    await cp(`node_modules/onnxruntime-web/dist/${file}`, `dist/ort/${file}`)
  }
  await fetchWhisper()
  const parts = await packWhisper('dist/whisper-model')
  // Les licences du module s'ajoutent à LICENSES.txt et au bloc « Crédits et licences » de la page.
  const licences = await readFile('scripts/licences-sous-titres.txt', 'utf8')
  await appendFile('dist/LICENSES.txt', licences)
  const escaped = licences.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const page = await readFile('dist/index.html', 'utf8')
  if (!page.includes('</pre></details>')) throw new Error('index.html : bloc des licences introuvable.')
  await writeFile('dist/index.html', page.replace('</pre></details>', `${escaped}</pre></details>`))
  console.log(`Sous-titres automatiques inclus (${parts} fichiers de modèle).`)
}

console.log('dist/ est prêt. Lancez « npm run serve » pour l’essayer.')
