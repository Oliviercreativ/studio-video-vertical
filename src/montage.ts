/**
 * Montage vidéo vertical : types, calculs de la ligne de temps et dessin de base.
 * Aucune dépendance au DOM en dehors des fonctions qui reçoivent un contexte canvas.
 */

export const MONTAGE_WIDTH = 1080
export const MONTAGE_HEIGHT = 1920
export const MONTAGE_FPS = 30
export const MONTAGE_MAX_SECONDS = 180

export type ClipFit = 'cover' | 'contain'

export interface MontageClip {
  id: number
  kind: 'video' | 'image'
  name: string
  file: File
  media: HTMLVideoElement | ImageBitmap
  /** Durée maximale disponible, en secondes. */
  max: number
  from: number
  to: number
  fit: ClipFit
  thumb: string
  /** Image 9:16 du plan (270×480), pour les effets qui montrent les vidéos du montage. */
  shot?: CanvasImageSource
}

/** Une voix ou un son ajouté par-dessus le montage. Il ne rallonge pas la vidéo : ce qui dépasse est coupé. */
export interface MontageSound {
  id: number
  name: string
  file: File
  /** Lecteur de l'aperçu. */
  media: HTMLAudioElement
  /** Durée du fichier, en secondes. */
  max: number
  /** Portion du fichier gardée. */
  from: number
  to: number
  /** Début sur la ligne de temps. */
  start: number
  /** 1 = niveau d'origine, 2 = deux fois plus fort. */
  volume: number
}

export type TitlePosition = 'haut' | 'milieu' | 'bas'
export type TitleStyle = 'bandeau' | 'etiquette' | 'contour'

export interface MontageTitle {
  id: number
  text: string
  start: number
  end: number
  position: TitlePosition
  style: TitleStyle
}

/** Un sous-titre : une courte phrase affichée entre deux instants de la ligne de temps. */
export interface MontageCaption {
  id: number
  text: string
  start: number
  end: number
}

/** Apparence commune à tous les sous-titres. */
export interface CaptionLook {
  position: TitlePosition
  style: TitleStyle
}

export const DEFAULT_CAPTION_LOOK: CaptionLook = { position: 'bas', style: 'contour' }

type Timed = { from: number; to: number }

export function clipDuration(clip: Timed): number {
  return clip.to - clip.from
}

export function timelineDuration(clips: Timed[]): number {
  return clips.reduce((sum, clip) => sum + clipDuration(clip), 0)
}

/** Plan affiché à l'instant `t` et son début sur la ligne de temps. */
export function clipAt<T extends Timed>(clips: T[], t: number): { clip: T; start: number } | null {
  let start = 0
  for (const clip of clips) {
    if (t < start + clipDuration(clip)) return { clip, start }
    start += clipDuration(clip)
  }
  const last = clips[clips.length - 1]
  return last ? { clip: last, start: start - clipDuration(last) } : null
}

export function clipStart<T extends Timed & { id: number }>(clips: T[], id: number): number {
  const index = clips.findIndex((clip) => clip.id === id)
  return index < 0 ? 0 : timelineDuration(clips.slice(0, index))
}

/** `0:07,5` */
export function formatTimecode(seconds: number): string {
  const tenths = Math.max(0, Math.round(seconds * 10))
  const minutes = Math.floor(tenths / 600)
  const secs = String(Math.floor(tenths / 10) % 60).padStart(2, '0')
  return `${minutes}:${secs},${tenths % 10}`
}

/** Débit vidéo qui garde l'export sous la limite d'envoi (100 Mo), plafonné à 8 Mbit/s. */
export function exportBitrate(seconds: number): number {
  const budgetBits = 90 * 1024 * 1024 * 8
  return Math.round(Math.min(8_000_000, budgetBits / Math.max(1, seconds)))
}

export function wrapText(measure: (text: string) => number, text: string, max: number): string[] {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word
      if (line && measure(next) > max) {
        lines.push(line)
        line = word
      } else {
        line = next
      }
    }
    if (line) lines.push(line)
  }
  return lines
}

/** Dessine une image ou une vidéo dans le cadre, recadrée (`cover`) ou entière (`contain`). */
export function drawSource(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  fit: ClipFit,
  width: number,
  height: number,
): void {
  const scale = (fit === 'cover' ? Math.max : Math.min)(width / sourceWidth, height / sourceHeight)
  const w = sourceWidth * scale
  const h = sourceHeight * scale
  ctx.drawImage(source, (width - w) / 2, (height - h) / 2, w, h)
}

export function drawTitles(
  ctx: CanvasRenderingContext2D,
  titles: Pick<MontageTitle, 'text' | 'start' | 'end' | 'position' | 'style'>[],
  t: number,
  width: number,
  height: number,
  /** Corps du texte et largeur maximale, en part de la largeur de l'image. */
  scale = { size: 0.072, max: 0.68 },
): void {
  const size = Math.round(width * scale.size)
  const max = width * scale.max
  const lineHeight = size * 1.34
  ctx.save()
  ctx.font = `${size}px MontageBold, Inter, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const title of titles) {
    if (t < title.start || t >= title.end) continue
    const lines = wrapText((s) => ctx.measureText(s).width, title.text, max)
    const block = lines.length * lineHeight
    let y =
      title.position === 'haut'
        ? height * 0.16
        : title.position === 'milieu'
          ? (height - block) / 2
          : height * 0.76 - block
    for (const line of lines) {
      const cy = y + lineHeight / 2
      if (title.style === 'contour') {
        ctx.lineJoin = 'round'
        ctx.lineWidth = size * 0.2
        ctx.strokeStyle = '#000'
        ctx.strokeText(line, width / 2, cy, max)
        ctx.fillStyle = '#fff'
      } else {
        const boxWidth = Math.min(ctx.measureText(line).width, max) + size * 0.7
        ctx.fillStyle = title.style === 'bandeau' ? '#0e7490' : '#fff'
        ctx.fillRect((width - boxWidth) / 2, y, boxWidth, lineHeight + 1)
        ctx.fillStyle = title.style === 'bandeau' ? '#fff' : '#101416'
      }
      ctx.fillText(line, width / 2, cy, max)
      y += lineHeight
    }
  }
  ctx.restore()
}

/** Les sous-titres : même dessin que les titres, en plus petit et plus large. */
export function drawCaptions(
  ctx: CanvasRenderingContext2D,
  captions: MontageCaption[],
  look: CaptionLook,
  t: number,
  width: number,
  height: number,
): void {
  const visible = captions.filter((c) => t >= c.start && t < c.end).map((c) => ({ ...c, ...look }))
  if (visible.length) drawTitles(ctx, visible, t, width, height, { size: 0.058, max: 0.84 })
}
