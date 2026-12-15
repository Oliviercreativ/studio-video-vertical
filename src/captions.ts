/**
 * Sous-titres : découpage des mots reconnus (ou d'un texte collé) en phrases courtes, calées dans le temps.
 * Pas de dépendance au navigateur : ce module se teste seul.
 */
import type { MontageCaption } from './montage'

export interface Word {
  text: string
  start: number
  end: number
}

export type NewCaption = Omit<MontageCaption, 'id'>

/** Longueur visée : deux lignes courtes à l'écran. Au-delà de MAX_HARD, le texte déborderait sur trois lignes. */
const MAX_CHARS = 36
const MAX_HARD = 44
const MAX_SECONDS = 3.5
/** Un silence plus long que ça coupe la phrase. */
const PAUSE = 0.7
const MIN_SECONDS = 0.5

/** Phrases que Whisper invente quand il n'y a que de la musique ou du silence. */
const INVENTED = /sous-?titr|amara\.org|merci d[’']avoir (regard|suivi)|abonnez-vous/i

const tenth = (n: number): number => Math.round(n * 10) / 10

/** Whisper donne parfois « Aujourd » puis « 'hui », ou « peut » puis « -être » : on les recolle. */
const joinWords = (words: { text: string }[]): string =>
  words
    .map((w) => w.text)
    .join(' ')
    .replace(/\s+(['’])/g, '$1')
    .replace(/\s+-(?=\p{L})/gu, '-')
const endsSentence = (text: string): boolean => /[.!?…]$/.test(text)
const endsClause = (text: string): boolean => /[,;:]$/.test(text)
const length = (words: { text: string }[]): number => words.reduce((n, w) => n + w.text.length, 0) + Math.max(0, words.length - 1)

/**
 * Découpe une suite de mots en `parts` groupes de longueur voisine, de préférence juste après une virgule.
 * Aucun groupe ne dépasse MAX_HARD tant que c'est possible.
 */
function balance<T extends { text: string }>(words: T[], parts: number): T[][] {
  if (parts <= 1 || words.length < 2) return [words]
  const total = length(words)
  const groups: T[][] = []
  let from = 0
  for (let part = 1; part < parts; part++) {
    const ideal = (total * part) / parts
    let best = -1
    let bestScore = Infinity
    for (let cut = from + 1; cut < words.length; cut++) {
      const before = length(words.slice(0, cut))
      const score = Math.abs(before - ideal) - (endsClause(words[cut - 1]!.text) ? 15 : 0)
      const head = length(words.slice(from, cut))
      if (head > MAX_HARD && best >= 0) break
      if (score < bestScore) {
        bestScore = score
        best = cut
      }
    }
    if (best < 0) break
    groups.push(words.slice(from, best))
    from = best
  }
  groups.push(words.slice(from))
  return groups.filter((g) => g.length)
}

/** Une phrase (ou un souffle) tient-elle sur un seul sous-titre ? Sinon, en combien de parties la couper. */
const partsFor = (words: Word[]): number =>
  Math.max(
    Math.ceil(length(words) / MAX_CHARS),
    Math.ceil((words[words.length - 1]!.end - words[0]!.start) / MAX_SECONDS),
  )

/** Regroupe les mots en sous-titres : coupe sur la ponctuation et les silences, puis équilibre la longueur. */
export function captionsFromWords(words: Word[], total: number): NewCaption[] {
  const clean = words
    .map((w) => ({ text: w.text.trim(), start: w.start, end: w.end }))
    .filter((w) => w.text && Number.isFinite(w.start) && Number.isFinite(w.end))
    .sort((a, b) => a.start - b.start)

  const segments: Word[][] = []
  let current: Word[] = []
  for (const word of clean) {
    const last = current[current.length - 1]
    if (last && (endsSentence(last.text) || word.start - last.end > PAUSE)) {
      segments.push(current)
      current = []
    }
    current.push(word)
  }
  if (current.length) segments.push(current)

  const raw = segments
    .flatMap((segment) => balance(segment, partsFor(segment)))
    .map((g) => ({ text: joinWords(g), start: g[0]!.start, end: g[g.length - 1]!.end }))
    .filter((c) => !INVENTED.test(c.text))
  return tidy(raw, total)
}

/** Arrondit, borne dans la durée du montage, évite les chevauchements et laisse le texte un instant de plus. */
function tidy(items: NewCaption[], total: number): NewCaption[] {
  const out: NewCaption[] = []
  items.forEach((item, i) => {
    const start = Math.max(0, item.start)
    if (start >= total) return
    const next = items[i + 1]
    const limit = Math.min(total, next ? Math.max(next.start, start + MIN_SECONDS) : total)
    const end = Math.min(limit, Math.max(item.end + 0.25, start + MIN_SECONDS))
    out.push({ text: item.text, start: tenth(start), end: Math.max(tenth(end), tenth(start) + 0.1) })
  })
  // L'arrondi peut recoller deux sous-titres : le suivant ne commence jamais avant la fin du précédent.
  for (let i = 1; i < out.length; i++) {
    const before = out[i - 1]!
    if (out[i]!.start < before.end) before.end = Math.max(out[i]!.start, before.start + 0.1)
  }
  return out
}

/** Coupe un texte en morceaux de la taille d'un sous-titre, sans couper un mot. */
export function splitPhrases(text: string): string[] {
  const phrases: string[] = []
  for (const sentence of text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?…])\s+/)) {
    const words = sentence.split(' ').filter(Boolean).map((w) => ({ text: w }))
    if (!words.length) continue
    for (const group of balance(words, Math.ceil(length(words) / MAX_CHARS))) phrases.push(joinWords(group))
  }
  return phrases
}

/** Texte collé à la main : les phrases se partagent la durée, au prorata de leur longueur. */
export function captionsFromText(text: string, total: number): NewCaption[] {
  const phrases = splitPhrases(text)
  const weight = phrases.map((p) => p.length + 8)
  const sum = weight.reduce((a, b) => a + b, 0)
  if (!sum || total <= 0) return []
  let at = 0
  return phrases.map((p, i) => {
    const start = at
    at += (weight[i]! / sum) * total
    return { text: p, start: tenth(start), end: tenth(i === phrases.length - 1 ? total : at) }
  })
}
