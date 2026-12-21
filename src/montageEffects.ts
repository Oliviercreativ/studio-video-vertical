/**
 * Moteur des effets du montage : types, aides de dessin (`f.kit`), registre et chargement des packs.
 *
 * Aucun effet n'est livré ici : tous les effets du Studio sont des packs (`src/packs/`), écrits pour ce projet.
 */

/** Identifiant d'un effet. Ceux d'un pack ont la forme `pack:effet`. */
export type EffectId = string

export interface MontageEffect {
  id: number
  fx: EffectId
  start: number
  end: number
  text: string
}

/** Position estimée de la tête, en pixels de l'image de sortie : centre et largeur. */
export interface Head {
  x: number
  y: number
  w: number
}

/** Ce qu'un effet reçoit pour dessiner une image. */
export interface FxFrame {
  ctx: CanvasRenderingContext2D
  w: number
  h: number
  head: Head
  /** Secondes écoulées depuis le début de l'effet, et durée de l'effet. */
  lt: number
  d: number
  text: string
  /** Dessine derrière la personne (elle reste devant). */
  behind: (paint: () => void) => void
  /** Dessine devant, mais sans jamais couvrir le visage. */
  offFace: (paint: () => void) => void
  /** Canvas de travail, pour les flous et les copies. */
  scratch: (width: number, height: number) => CanvasRenderingContext2D
  /** Boîte à outils : facilités, polices, couleurs et aides de dessin (la même pour les packs). */
  kit: EffectKit
  /** `n` images tirées des plans du montage (9:16), répétées s'il y en a moins ; des tuiles neutres s'il n'y a rien. */
  shots: (n: number) => CanvasImageSource[]
}

/** Groupe d'effets : `camera`, `derriere`, `texte`, `reseaux`, ou celui d'un pack (`pack:groupe`). */
export type EffectGroup = string

export interface EffectDef {
  id: EffectId
  /** Pack d'origine (absent pour les effets livrés avec le Studio). */
  pack?: string
  label: string
  group: EffectGroup
  /** Ordre de dessin : caméra, couleur, derrière la personne, devant. */
  layer: 0 | 1 | 2 | 3
  duration: number
  /** Détourage nécessaire (personne ou position de la tête). */
  person: boolean
  text?: { value: string; hint: string }
  /** Cadrage : zoom, hauteur de la tête dans l'image et, en option, décalage horizontal (part de la largeur). */
  camera?: (lt: number, d: number) => { zoom: number; headAt: number; dx?: number }
  /** L'image reste figée pendant l'effet (la vidéo continue d'avancer, pas l'image). */
  freeze?: boolean
  draw?: (f: FxFrame) => void
}

export const EFFECT_GROUPS: { id: EffectGroup; label: string }[] = [
  { id: 'camera', label: 'Caméra et couleurs' },
  { id: 'derriere', label: 'Derrière toi' },
  { id: 'texte', label: 'Textes' },
  { id: 'reseaux', label: 'Réseaux sociaux' },
]

// ---------- aides ----------

export const clamp = (x: number, a = 0, b = 1): number => Math.max(a, Math.min(b, x))
export const easeOut = (x: number): number => 1 - (1 - clamp(x)) ** 3
export const easeInOut = (x: number): number => {
  const v = clamp(x)
  return 3 * v * v - 2 * v * v * v
}
export const easeBack = (x: number): number => {
  const v = clamp(x) - 1
  return v * v * (2.7 * v + 1.7) + 1
}
const fadeOut = (f: FxFrame, t = 0.2): number => clamp((f.d - f.lt) / t)

const BOLD = 'MontageBold, Inter, sans-serif'
const MARKER = 'MontageMarker, cursive'
const SERIF = 'MontageSerif, Georgia, serif'
const UI = 'Inter, system-ui, sans-serif'
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
const CREAM = '#faf6e9'
const INK = '#17171b'

export function splitLines(text: string): string[] {
  return text
    .split(/\||\n/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Taille de police telle que la plus longue ligne tienne dans `max` pixels. */
function fitSize(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  family: string,
  max: number,
  start: number,
  weight = '',
): number {
  let size = start
  while (size > 10) {
    ctx.font = `${weight} ${size}px ${family}`
    if (Math.max(...lines.map((l) => ctx.measureText(l).width)) <= max) break
    size = Math.floor(size * 0.92)
  }
  return size
}

function box(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
): void {
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2))
  ctx.fill()
}

function shadow(ctx: CanvasRenderingContext2D, blur: number, dy = 0, color = 'rgba(0,0,0,.45)') {
  ctx.shadowColor = color
  ctx.shadowBlur = blur
  ctx.shadowOffsetY = dy
}

function noShadow(ctx: CanvasRenderingContext2D) {
  ctx.shadowColor = 'transparent'
  ctx.shadowBlur = 0
  ctx.shadowOffsetY = 0
}

/** Dessine autour de (cx, cy) avec échelle, rotation (degrés) et transparence. */
function place(
  f: FxFrame,
  cx: number,
  cy: number,
  scale: number,
  angle: number,
  alpha: number,
  paint: () => void,
): void {
  if (alpha <= 0 || scale <= 0.01) return
  const { ctx } = f
  ctx.save()
  ctx.globalAlpha = clamp(alpha)
  ctx.translate(cx, cy)
  ctx.rotate((angle * Math.PI) / 180)
  ctx.scale(scale, scale)
  paint()
  ctx.restore()
}

/** Flou par réduction puis agrandissement (fonctionne aussi sous Safari). */
function blurred(f: FxFrame, strength: number): CanvasImageSource {
  const factor = 1 + strength * 14
  const sw = Math.max(2, Math.round(f.w / factor))
  const sh = Math.max(2, Math.round(f.h / factor))
  const small = f.scratch(sw, sh)
  small.drawImage(f.ctx.canvas, 0, 0, sw, sh)
  return small.canvas
}

function vignette(f: FxFrame, strength: number): void {
  if (strength <= 0) return
  const { ctx, w, h } = f
  const g = ctx.createRadialGradient(w / 2, h / 2, w * 0.35, w / 2, h / 2, h * 0.65)
  g.addColorStop(0, 'rgba(0,0,0,0)')
  g.addColorStop(1, `rgba(0,0,0,${strength})`)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
}

/** Étalonnage par modes de fusion (compatibles avec tous les navigateurs récents). */
function grade(
  f: FxFrame,
  layers: [GlobalCompositeOperation, string, number][],
  k = clamp(f.lt / 0.35),
): void {
  const { ctx, w, h } = f
  for (const [mode, color, alpha] of layers) {
    ctx.save()
    ctx.globalCompositeOperation = mode
    ctx.globalAlpha = alpha * k
    ctx.fillStyle = color
    ctx.fillRect(0, 0, w, h)
    ctx.restore()
  }
}

// ---------- autres aides de dessin ----------

function heart(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string) {
  const s = size / 2
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(cx, cy + s * 0.85)
  ctx.bezierCurveTo(cx - s * 1.6, cy - s * 0.2, cx - s * 0.7, cy - s * 1.35, cx, cy - s * 0.45)
  ctx.bezierCurveTo(cx + s * 0.7, cy - s * 1.35, cx + s * 1.6, cy - s * 0.2, cx, cy + s * 0.85)
  ctx.fill()
}

const YELLOW = '#ffd60a'
const RED = '#ee2222'

/** Nombre pseudo-aléatoire stable (même résultat à chaque image). */
function rnd(i: number, seed: number): number {
  const x = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453
  return x - Math.floor(x)
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2))
}

/** Trace une partie d'un chemin (effet « feutre qui dessine »). */
function handPath(ctx: CanvasRenderingContext2D, pts: [number, number][], frac: number): void {
  if (frac <= 0) return
  const n = Math.max(2, Math.floor(pts.length * clamp(frac)))
  ctx.beginPath()
  pts.slice(0, n).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.stroke()
}

const GREEN = '#22c55e'
const PURPLE = '#7c5cff'
const ORANGE = '#d97757'

/** Coupe un texte en lignes qui tiennent dans `maxW` (la police doit déjà être réglée). */
function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = []
  let cur = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const test = cur ? `${cur} ${word}` : word
    if (cur && ctx.measureText(test).width > maxW) {
      out.push(cur)
      cur = word
    } else {
      cur = test
    }
  }
  if (cur) out.push(cur)
  return out
}

// ---------- registre, kit et packs ----------

/** Table de tous les effets connus : ceux des packs chargés. */
export const EFFECTS: Record<EffectId, EffectDef> = {}

/** Définition d'un effet, ou `undefined` si son pack n'est pas chargé. */
export const effectDef = (id: EffectId): EffectDef | undefined => EFFECTS[id]

/** Effets visibles à l'instant `t`, dans leur ordre de dessin. Les effets inconnus sont ignorés. */
export function activeEffects(effects: MontageEffect[], t: number): MontageEffect[] {
  return effects
    .filter((e) => t >= e.start && t < e.end && EFFECTS[e.fx])
    .sort((a, b) => (EFFECTS[a.fx]?.layer ?? 0) - (EFFECTS[b.fx]?.layer ?? 0) || a.start - b.start)
}

/** Les aides de dessin que reçoit chaque effet, par `f.kit`. Un pack n'a besoin d'importer rien d'autre. */
export interface EffectKit {
  clamp: typeof clamp
  easeOut: typeof easeOut
  easeInOut: typeof easeInOut
  easeBack: typeof easeBack
  /** 1 pendant l'effet, puis 0 sur les `t` dernières secondes (0,2 par défaut). */
  fadeOut: (f: FxFrame, t?: number) => number
  splitLines: typeof splitLines
  /** Taille de police telle que la plus longue ligne tienne dans `max` pixels. */
  fitSize: (ctx: CanvasRenderingContext2D, lines: string[], family: string, max: number, start: number, weight?: string) => number
  /** Coupe un texte en lignes de largeur `max` (la police doit déjà être réglée sur le contexte). */
  wrapLines: (ctx: CanvasRenderingContext2D, text: string, max: number) => string[]
  /** Rectangle arrondi plein. */
  box: (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) => void
  /** Trace (sans remplir) un rectangle arrondi. */
  rr: (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => void
  shadow: (ctx: CanvasRenderingContext2D, blur: number, dy?: number, color?: string) => void
  noShadow: (ctx: CanvasRenderingContext2D) => void
  /** Dessine autour de (cx, cy) avec échelle, rotation (degrés) et transparence. */
  place: (f: FxFrame, cx: number, cy: number, scale: number, angle: number, alpha: number, paint: () => void) => void
  /** L'image en cours, floutée (0 à 1). */
  blurred: (f: FxFrame, strength: number) => CanvasImageSource
  vignette: (f: FxFrame, strength: number) => void
  /** Étalonnage par modes de fusion : `[mode, couleur, opacité]`. */
  grade: (f: FxFrame, layers: [GlobalCompositeOperation, string, number][], k?: number) => void
  /** Nombre pseudo-aléatoire stable entre 0 et 1 : même résultat à chaque image. */
  rnd: (i: number, seed: number) => number
  heart: (ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string) => void
  handPath: (ctx: CanvasRenderingContext2D, pts: [number, number][], frac: number) => void
  /** Polices du Studio, à mettre telles quelles dans `ctx.font`. */
  fonts: { bold: string; marker: string; serif: string; ui: string; mono: string }
  colors: { cream: string; ink: string; yellow: string; red: string; green: string; purple: string; orange: string }
}

export const KIT: EffectKit = {
  clamp, easeOut, easeInOut, easeBack, fadeOut, splitLines, fitSize, wrapLines, box, rr, shadow, noShadow, place,
  blurred, vignette, grade, rnd, heart, handPath,
  fonts: { bold: BOLD, marker: MARKER, serif: SERIF, ui: UI, mono: MONO },
  colors: { cream: CREAM, ink: INK, yellow: YELLOW, red: RED, green: GREEN, purple: PURPLE, orange: ORANGE },
}

// ---------- images des plans (pour les effets qui montrent « tes vidéos ») ----------

let shotsSource: () => CanvasImageSource[] = () => []
const placeholders: HTMLCanvasElement[] = []
const TILE_COLORS = ['#d97757', '#7c5cff', '#0e7490', '#22c55e', '#ee2222', '#ffd60a', '#ec4899', '#3b82f6']

/** Le Studio indique où prendre les images des plans (une par plan, au format 9:16). */
export function setShotsSource(source: () => CanvasImageSource[]): void {
  shotsSource = source
}

function placeholder(i: number): HTMLCanvasElement {
  let tile = placeholders[i]
  if (!tile) {
    tile = document.createElement('canvas')
    tile.width = 270
    tile.height = 480
    const c = tile.getContext('2d')!
    c.fillStyle = TILE_COLORS[i % TILE_COLORS.length]!
    c.fillRect(0, 0, 270, 480)
    c.fillStyle = 'rgba(255,255,255,.9)'
    c.font = `150px ${BOLD}`
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(String(i + 1), 135, 240)
    placeholders[i] = tile
  }
  return tile
}

/** `n` images à montrer : les plans du montage, répétés si besoin, sinon des tuiles de couleur. */
export function shotTiles(n: number): CanvasImageSource[] {
  const own = shotsSource()
  return Array.from({ length: n }, (_, i) => (own.length ? own[i % own.length]! : placeholder(i)))
}

// ---------- packs d'effets ----------

/** Version du contrat des packs : un pack écrit pour une autre version est refusé avec un message clair. */
export const PACK_API = 1

export interface PackGroup {
  id: string
  label: string
}

/** Un effet de pack : comme `EffectDef`, avec un identifiant local (le Studio le préfixe par celui du pack). */
export type PackEffect = Omit<EffectDef, 'id' | 'pack' | 'group' | 'layer' | 'person'> & {
  id: string
  /** Groupe du pack (voir `groups`) ou groupe du Studio (`camera`, `derriere`, `texte`, `reseaux`). Par défaut : le groupe du pack. */
  group?: string
  /** Ordre de dessin : 0 caméra, 1 couleur, 2 derrière la personne, 3 devant. Par défaut 3. */
  layer?: 0 | 1 | 2 | 3
  /** Vrai si l'effet utilise `f.behind`, `f.offFace` ou `f.head` : le détourage se charge alors. Par défaut faux. */
  person?: boolean
}

export interface EffectPack {
  api: number
  id: string
  name: string
  version: string
  author?: string
  description?: string
  groups?: PackGroup[]
  effects: PackEffect[]
}

export interface PackReport {
  id: string
  name: string
  version: string
  /** Effets enregistrés. */
  count: number
  /** Effets refusés, avec la raison. */
  skipped: string[]
}

const BUILTIN_GROUPS = new Set(['camera', 'derriere', 'texte', 'reseaux'])
const LOCAL_ID = /^[a-z0-9][a-z0-9-]*$/

/** Messages d'erreur des effets dont le dessin a planté (pour les montrer sans arrêter le montage). */
export const effectErrors = new Map<EffectId, string>()

/** Retire un pack (et ses groupes). Sert aussi à le remplacer par une nouvelle version. */
export function unregisterPack(id: string): void {
  for (const key of Object.keys(EFFECTS)) if (EFFECTS[key]?.pack === id) delete EFFECTS[key]
  for (let i = EFFECT_GROUPS.length - 1; i >= 0; i--) if (EFFECT_GROUPS[i]!.id.startsWith(`${id}:`)) EFFECT_GROUPS.splice(i, 1)
  for (const key of [...effectErrors.keys()]) if (key.startsWith(`${id}:`)) effectErrors.delete(key)
}

/**
 * Enregistre un pack. Un pack de même identifiant est remplacé : c'est ainsi qu'on le met à jour.
 * Lève une erreur (en français) si le pack lui-même est inutilisable ; un effet invalide est seulement ignoré.
 */
export function registerPack(raw: unknown): PackReport {
  const pack = raw as Partial<EffectPack> | null
  if (!pack || typeof pack !== 'object') throw new Error('le fichier n’exporte pas de pack (export default { … }).')
  if (pack.api !== PACK_API) throw new Error(`ce pack demande la version ${String(pack.api)} du contrat, le Studio gère la version ${PACK_API}.`)
  if (typeof pack.id !== 'string' || !LOCAL_ID.test(pack.id)) throw new Error('l’identifiant du pack (id) doit être en minuscules, chiffres et tirets.')
  if (typeof pack.name !== 'string' || !pack.name.trim()) throw new Error('le pack n’a pas de nom (name).')
  if (!Array.isArray(pack.effects)) throw new Error('le pack n’a pas de liste d’effets (effects).')

  unregisterPack(pack.id)
  const groups = new Map<string, string>()
  for (const g of pack.groups ?? []) {
    if (g && typeof g.id === 'string' && LOCAL_ID.test(g.id) && typeof g.label === 'string') groups.set(g.id, `${pack.id}:${g.id}`)
  }
  const fallbackGroup = `${pack.id}:tous`
  const skipped: string[] = []
  let count = 0
  const used = new Set<string>()

  for (const e of pack.effects) {
    const name = typeof e?.id === 'string' ? e.id : '(sans identifiant)'
    const problem = (() => {
      if (typeof e?.id !== 'string' || !LOCAL_ID.test(e.id)) return 'identifiant invalide (minuscules, chiffres, tirets)'
      if (used.has(e.id)) return 'identifiant déjà pris dans ce pack'
      if (typeof e.label !== 'string' || !e.label.trim()) return 'pas de nom (label)'
      if (typeof e.duration !== 'number' || !(e.duration >= 0.3 && e.duration <= 30)) return 'durée (duration) hors de 0,3 à 30 secondes'
      if (typeof e.draw !== 'function' && typeof e.camera !== 'function') return 'ni draw ni camera'
      if (e.draw !== undefined && typeof e.draw !== 'function') return 'draw doit être une fonction'
      if (e.camera !== undefined && typeof e.camera !== 'function') return 'camera doit être une fonction'
      if (e.text !== undefined && (typeof e.text.value !== 'string' || typeof e.text.hint !== 'string')) return 'text doit être { value, hint }'
      if (e.layer !== undefined && ![0, 1, 2, 3].includes(e.layer)) return 'layer doit valoir 0, 1, 2 ou 3'
      return null
    })()
    if (problem) {
      skipped.push(`${name} : ${problem}`)
      continue
    }
    used.add(e.id)
    let group = fallbackGroup
    if (e.group !== undefined) group = BUILTIN_GROUPS.has(e.group) ? e.group : (groups.get(e.group) ?? fallbackGroup)
    const id = `${pack.id}:${e.id}`
    EFFECTS[id] = { layer: 3, person: false, ...e, id, pack: pack.id, group }
    count++
  }

  for (const [local, id] of groups) {
    const label = pack.groups!.find((g) => g.id === local)!.label
    if (Object.values(EFFECTS).some((d) => d.group === id)) EFFECT_GROUPS.push({ id, label })
  }
  if (Object.values(EFFECTS).some((d) => d.group === fallbackGroup)) EFFECT_GROUPS.push({ id: fallbackGroup, label: pack.name })
  return { id: pack.id, name: pack.name, version: String(pack.version ?? ''), count, skipped }
}
