/**
 * Chargement des packs d'effets : `effects/packs.json` liste des fichiers JavaScript, chacun exportant un pack
 * (`export default { api, id, name, version, effects }`, voir `EffectPack`). Ajouter ou mettre à jour un pack
 * ne demande donc que de publier son fichier et la liste, sans reconstruire le Studio.
 */

import { PACK_API, registerPack, type PackReport } from './montageEffects'

export interface PackFailure {
  file: string
  message: string
}

export interface PacksStatus {
  loaded: PackReport[]
  failed: PackFailure[]
}

export const packsStatus: PacksStatus = { loaded: [], failed: [] }

const FILE = /^[\w][\w.-]*\.js$/

/** Charge les packs listés dans `effects/packs.json` (à côté de la page). Ne lève jamais d'erreur. */
export async function loadPacks(base: string): Promise<PacksStatus> {
  const status: PacksStatus = { loaded: [], failed: [] }
  const list = await fetch(new URL('effects/packs.json', base))
    .then((r) => (r.ok ? (r.json() as Promise<unknown>) : null))
    .catch(() => null)
  const files = (list as { api?: number; packs?: unknown } | null)?.packs
  if (Array.isArray(files)) {
    // Les fichiers se chargent ensemble, mais s'enregistrent dans l'ordre de la liste : l'ordre des groupes est stable.
    const modules = await Promise.all(
      files.map(async (file): Promise<{ file: string; mod?: { default?: unknown }; error?: string }> => {
        if (typeof file !== 'string' || !FILE.test(file)) return { file: String(file), error: 'nom de fichier invalide.' }
        try {
          return { file, mod: (await import(/* @vite-ignore */ new URL(`effects/${file}`, base).href)) as { default?: unknown } }
        } catch (e) {
          return { file, error: `fichier illisible (${e instanceof Error ? e.message : String(e)}).` }
        }
      }),
    )
    for (const { file, mod, error } of modules) {
      if (error || !mod) {
        status.failed.push({ file, message: error ?? 'fichier vide.' })
        continue
      }
      try {
        status.loaded.push(registerPack(mod.default))
      } catch (e) {
        status.failed.push({ file, message: e instanceof Error ? e.message : String(e) })
      }
    }
  }
  packsStatus.loaded = status.loaded
  packsStatus.failed = status.failed
  if (status.failed.length) console.warn(`[effets] packs refusés (contrat v${PACK_API}) :`, status.failed)
  return status
}
