// Construit dist/ : le code (esbuild), les fichiers de public/ et le moteur de détourage MediaPipe.
import { build } from 'esbuild'
import { cp, mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))

await rm('dist', { recursive: true, force: true })

await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  format: 'esm',
  splitting: true,
  minify: true,
  target: 'es2022',
  outdir: 'dist',
  entryNames: 'app',
  chunkNames: 'chunks/[name]-[hash]',
  legalComments: 'none',
})

await cp('public', 'dist', { recursive: true })

// Le moteur WebAssembly est copié depuis le paquet : seuls ces deux fichiers sont demandés au chargement.
await mkdir('dist/mediapipe/wasm', { recursive: true })
for (const file of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
  await cp(`node_modules/@mediapipe/tasks-vision/wasm/${file}`, `dist/mediapipe/wasm/${file}`)
}

console.log('dist/ est prêt. Lancez « npm run serve » pour l’essayer.')
