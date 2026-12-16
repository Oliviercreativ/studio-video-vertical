/**
 * Pellicule de la frise : des images prises dans chaque vidéo, dessinées à la suite à l'intérieur du plan.
 *
 * Les images sont décodées une seule fois par fichier (Mediabunny, comme l'export), en petit, puis partagées
 * par tous les morceaux d'une même vidéo. Tant qu'elles ne sont pas prêtes, le plan montre son image de
 * couverture ; si le décodage échoue, il la garde.
 */
import { clipDuration, type MontageClip } from './montage'

/** Hauteur de la pellicule en pixels CSS : la même que `#track` dans index.html. Les images sont en 9:16. */
export const STRIP_HEIGHT = 52
const THUMB_H = 2 * STRIP_HEIGHT
const THUMB_W = Math.round((THUMB_H * 9) / 16)
/** Une image toutes les 0,5 s, sans dépasser 60 images par vidéo. */
const MAX_FRAMES = 60
const FRAME_EVERY = 0.5

interface Strip {
  step: number
  frames: (HTMLCanvasElement | undefined)[]
}

const strips = new WeakMap<object, Strip>()
let listener: () => void = () => {}
let queued = 0

/** Appelle `fn` (au plus une fois par image affichée) quand de nouvelles images sont prêtes. */
export function onFrames(fn: () => void): void {
  listener = fn
}

function poke(): void {
  if (queued) return
  queued = requestAnimationFrame(() => {
    queued = 0
    listener()
  })
}

async function decode(clip: MontageClip, strip: Strip): Promise<void> {
  try {
    const mb = await import('mediabunny')
    const input = new mb.Input({ source: new mb.BlobSource(clip.file), formats: mb.ALL_FORMATS })
    const track = await input.getPrimaryVideoTrack()
    if (!track || !(await track.canDecode())) return
    const base = Math.max(0, await track.getFirstTimestamp())
    const sink = new mb.CanvasSink(track, { width: THUMB_W, height: THUMB_H, fit: 'cover', poolSize: 1 })
    const last = Math.max(0, clip.max - 0.05)
    const times = strip.frames.map((_, i) => base + Math.min(last, (i + 0.5) * strip.step))
    let i = 0
    for await (const picture of sink.canvasesAtTimestamps(times)) {
      const at = i++
      if (!picture) continue
      // Le canevas rendu par Mediabunny est réutilisé à l'image suivante : on le copie tout de suite.
      const copy = document.createElement('canvas')
      copy.width = THUMB_W
      copy.height = THUMB_H
      copy.getContext('2d')?.drawImage(picture.canvas as CanvasImageSource, 0, 0)
      strip.frames[at] = copy
      poke()
    }
  } catch (error) {
    console.warn('[frise] pellicule indisponible', error)
  }
}

/** La pellicule d'une vidéo : créée, et son décodage lancé, à la première demande. */
function stripOf(clip: MontageClip): Strip {
  let strip = strips.get(clip.media)
  if (!strip) {
    const count = Math.max(1, Math.min(MAX_FRAMES, Math.ceil(clip.max / FRAME_EVERY)))
    strip = { step: clip.max / count, frames: new Array<HTMLCanvasElement | undefined>(count).fill(undefined) }
    strips.set(clip.media, strip)
    void decode(clip, strip)
  }
  return strip
}

/** L'image décodée la plus proche de l'instant `t` de la vidéo d'origine. */
function frameAt(strip: Strip, t: number): HTMLCanvasElement | undefined {
  const last = strip.frames.length - 1
  const at = Math.min(last, Math.max(0, Math.floor(t / strip.step)))
  for (let d = 0; d <= last; d++) {
    const frame = strip.frames[at - d] ?? strip.frames[at + d]
    if (frame) return frame
  }
  return undefined
}

/** Dessine la pellicule d'un plan : sa largeur à l'écran est celle de son bloc dans la frise. */
export function paintStrip(canvas: HTMLCanvasElement, clip: MontageClip): void {
  const width = canvas.parentElement?.clientWidth ?? 0
  if (!width) return
  const ratio = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(STRIP_HEIGHT * ratio)
  canvas.style.height = `${STRIP_HEIGHT}px`
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const strip = clip.kind === 'video' ? stripOf(clip) : null
  const tile = (STRIP_HEIGHT * 9) / 16
  const length = clipDuration(clip)
  for (let i = 0; i * tile < width; i++) {
    const t = clip.from + Math.min(length, (((i + 0.5) * tile) / width) * length)
    const source = (strip ? frameAt(strip, t) : undefined) ?? clip.shot
    if (!source) continue
    const x = Math.round(i * tile * ratio)
    ctx.drawImage(source, x, 0, Math.round((i + 1) * tile * ratio) - x, canvas.height)
  }
}
