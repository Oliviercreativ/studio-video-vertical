// Prépare la publication d'une version : deux archives prêtes à installer (sans Node.js chez l'utilisateur).
//
//   npm run release
//
// Écrit dans release/ :
//   studio-video-vertical-<version>.zip                 le Studio, environ 17 Mo
//   studio-video-vertical-<version>-sous-titres.zip     le Studio avec l'écoute automatique, environ 150 Mo
//   studio-video-vertical-skills-<version>.zip          les deux skills (studio-video-vertical, studio-effets)
//   manifest-standard.json, manifest-sous-titres.json   liste des fichiers (taille, empreinte SHA-256) et des envois à faire
//   plan.py                                             l'aide du skill (vérifier, calculer les envois)
//   SHA256SUMS                                          empreintes de tout ce qui précède
//
// Chaque archive du Studio contient MANIFEST.json, plan.py et le dossier files/ (le contenu de dist/). Le skill
// « studio-video-vertical » télécharge l'archive, vérifie les empreintes, puis publie files/ comme artefact par envois.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { copyFile, cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
process.chdir(root)

const MiB = 1024 * 1024
// Limites des artefacts : 32 Mio par fichier, 64 Mio par envoi. On garde une marge.
const MAX_FILE = 32 * MiB
const MAX_BATCH = 60 * MiB

const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const variants = [
  { name: 'standard', args: [], zip: `studio-video-vertical-${version}.zip` },
  { name: 'sous-titres', args: ['--sous-titres'], zip: `studio-video-vertical-${version}-sous-titres.zip` },
]

const run = (cmd, args, cwd = root) => {
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit' })
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} a échoué`)
}

const sha256 = (file) =>
  new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    createReadStream(file).on('data', (d) => hash.update(d)).on('end', () => resolve(hash.digest('hex'))).on('error', reject)
  })

async function walk(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...(await walk(path)))
    else if (entry.name !== '.DS_Store') out.push(path)
  }
  return out
}

/** Répartit les fichiers en envois de 60 Mio au plus ; index.html part dans le premier (obligatoire pour créer un artefact). */
function batches(files) {
  const rest = files.filter((f) => f.path !== 'index.html').sort((a, b) => b.size - a.size || a.path.localeCompare(b.path))
  const first = files.find((f) => f.path === 'index.html')
  if (!first) throw new Error('index.html manque dans dist/')
  const all = [{ size: first.size, paths: [first.path] }]
  for (const f of rest) {
    if (f.size > MAX_FILE) throw new Error(`${f.path} dépasse 32 Mio (${f.size} octets)`)
    const home = all.find((b) => b.size + f.size <= MAX_BATCH)
    if (home) {
      home.size += f.size
      home.paths.push(f.path)
    } else all.push({ size: f.size, paths: [f.path] })
  }
  return all.map((b) => b.paths)
}

await rm('release', { recursive: true, force: true })
await mkdir('release', { recursive: true })
const sums = []

for (const v of variants) {
  console.log(`\n== Construction « ${v.name} » ==`)
  run(process.execPath, ['scripts/build.mjs', ...v.args])

  const staging = join('release', `_${v.name}`)
  await cp('dist', join(staging, 'files'), { recursive: true })
  await copyFile('skills/studio-video-vertical/plan.py', join(staging, 'plan.py'))
  const filesDir = join(staging, 'files')
  const files = []
  for (const path of (await walk(filesDir)).sort()) {
    files.push({ path: relative(filesDir, path).split('\\').join('/'), size: (await stat(path)).size, sha256: await sha256(path) })
  }
  const manifest = {
    name: 'studio-video-vertical',
    version,
    variant: v.name,
    zip: v.zip,
    totalBytes: files.reduce((n, f) => n + f.size, 0),
    files,
    // Ordre d'envoi pour une première installation (chaque ligne = un envoi, index.html dans le premier).
    batches: batches(files),
  }
  await writeFile(join(staging, 'MANIFEST.json'), JSON.stringify(manifest, null, 2) + '\n')
  await writeFile(join('release', `manifest-${v.name}.json`), JSON.stringify(manifest, null, 2) + '\n')

  // -X : pas de dates ni d'attributs propres à la machine ; -r : récursif.
  run('zip', ['-qrX', join(root, 'release', v.zip), 'MANIFEST.json', 'plan.py', 'files'], join(root, staging))
  await rm(staging, { recursive: true, force: true })
  console.log(`${v.zip} : ${files.length} fichiers, ${(manifest.totalBytes / MiB).toFixed(1)} Mo, ${manifest.batches.length} envoi(s)`)
}

// Les skills (installation et effets sur mesure) et l'aide, à part : le skill les télécharge séparément.
await copyFile('skills/studio-video-vertical/plan.py', 'release/plan.py')
const skillDirs = (await readdir('skills', { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name).sort()
run('zip', ['-qrX', join(root, 'release', `studio-video-vertical-skills-${version}.zip`), ...skillDirs, '-x', '*.DS_Store'], join(root, 'skills'))

for (const name of (await readdir('release')).sort()) {
  sums.push(`${await sha256(join('release', name))}  ${name}`)
}
await writeFile('release/SHA256SUMS', sums.join('\n') + '\n')
console.log('\nrelease/ est prêt :\n' + sums.join('\n'))
