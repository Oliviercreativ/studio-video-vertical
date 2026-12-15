/**
 * Composition d'une image du montage : plan, détourage de la personne, caméra, effets, titres.
 * Le même code sert à l'aperçu et à l'export.
 */

import {
  drawCaptions,
  drawSource,
  drawTitles,
  type CaptionLook,
  type ClipFit,
  type MontageCaption,
  type MontageTitle,
} from './montage'
import {
  activeEffects,
  clamp,
  effectDef,
  effectErrors,
  KIT,
  shotTiles,
  type EffectId,
  type FxFrame,
  type Head,
  type MontageEffect,
} from './montageEffects'

/** Taille envoyée au détourage : petite, au format 9:16. */
/** Les fichiers de l'artefact se trouvent à côté de la page. */
const assetUrl = (path: string): string => new URL(path, document.baseURI).href

const MASK_WIDTH = 270
const MASK_HEIGHT = 480

export interface PersonMask {
  data: ArrayLike<number>
  width: number
  height: number
}

export type Segmenter = (canvas: HTMLCanvasElement) => PersonMask | null

export interface RenderInput {
  source: CanvasImageSource | null
  sourceWidth: number
  sourceHeight: number
  fit: ClipFit
  t: number
  effects: MontageEffect[]
  titles: MontageTitle[]
  captions: MontageCaption[]
  captionLook: CaptionLook
}

/** Position par défaut quand personne n'est détecté. */
export function fallbackHead(width: number, height: number): Head {
  return { x: width / 2, y: height * 0.33, w: width * 0.3 }
}

/** Estime la tête à partir du haut de la silhouette (coordonnées du masque). */
export function headFromMask(mask: ArrayLike<number>, width: number, height: number): Head | null {
  let top = -1
  for (let y = 0; y < height && top < 0; y++) {
    let count = 0
    for (let x = 0; x < width; x++) if ((mask[y * width + x] ?? 0) > 0.5) count++
    if (count > width * 0.01) top = y
  }
  if (top < 0) return null
  const bottom = Math.min(height, top + Math.max(4, Math.round(height * 0.06)))
  let min = width
  let max = -1
  for (let y = top; y < bottom; y++) {
    for (let x = 0; x < width; x++) {
      if ((mask[y * width + x] ?? 0) <= 0.5) continue
      if (x < min) min = x
      if (x > max) max = x
    }
  }
  const w = clamp((max - min) * 0.8, width * 0.12, width * 0.6)
  return { x: (min + max) / 2, y: top + w * 0.7, w }
}

/** Zone de l'image à agrandir pour zoomer sur la tête (zoom plafonné à 2x). */
export function cameraRect(zoom: number, headAt: number, head: Head, width: number, height: number, dx = 0) {
  const z = clamp(zoom, 1, 2)
  const w = width / z
  const h = height / z
  const centerY = head.y + h * (0.5 - headAt)
  return { x: clamp(head.x + dx * width - w / 2, 0, width - w), y: clamp(centerY - h / 2, 0, height - h), w, h, zoom: z }
}

export function smoothHead(previous: Head | null, next: Head, k = 0.25): Head {
  if (!previous) return next
  return {
    x: previous.x + (next.x - previous.x) * k,
    y: previous.y + (next.y - previous.y) * k,
    w: previous.w + (next.w - previous.w) * k,
  }
}

function canvas2d(width: number, height: number, options?: CanvasRenderingContext2DSettings) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', options)
  if (!ctx) throw new Error('Canvas 2D indisponible')
  return ctx
}

export function createRenderer(canvas: HTMLCanvasElement, getSegmenter: () => Segmenter | null) {
  const { width, height } = canvas
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('Canvas 2D indisponible')
  const ctx: CanvasRenderingContext2D = context

  const base = canvas2d(width, height, { alpha: false })
  const small = canvas2d(MASK_WIDTH, MASK_HEIGHT, { willReadFrequently: true })
  const maskCtx = canvas2d(MASK_WIDTH, MASK_HEIGHT)
  const cut = canvas2d(width, height)
  const scratchPool = new Map<string, CanvasRenderingContext2D>()

  let previousMask: Float32Array | null = null
  let previousHead: Head | null = null
  let previousT = -1
  // Image figée par un effet (« Pause et flèche ») : prise à son premier passage.
  const frozen = canvas2d(width, height)
  let frozenId = -1
  let frozenT = -1

  function scratch(w: number, h: number): CanvasRenderingContext2D {
    const key = `${w}x${h}`
    let found = scratchPool.get(key)
    if (!found) {
      // Le cache reste petit : les flous demandent beaucoup de tailles différentes.
      if (scratchPool.size > 24) scratchPool.clear()
      found = canvas2d(w, h)
      scratchPool.set(key, found)
    }
    found.clearRect(0, 0, w, h)
    return found
  }

  /** Met à jour le masque de la personne. Renvoie la tête estimée, ou null. */
  function detect(t: number): Head | null {
    const segmenter = getSegmenter()
    if (!segmenter) return null
    small.drawImage(base.canvas, 0, 0, MASK_WIDTH, MASK_HEIGHT)
    const person = segmenter(small.canvas)
    if (!person || person.width !== MASK_WIDTH || person.height !== MASK_HEIGHT) return null

    const continuous = previousMask !== null && Math.abs(t - previousT) < 0.1
    const alpha = new Float32Array(MASK_WIDTH * MASK_HEIGHT)
    const image = maskCtx.createImageData(MASK_WIDTH, MASK_HEIGHT)
    for (let i = 0; i < alpha.length; i++) {
      let value = clamp(((person.data[i] ?? 0) - 0.5) * 1.6 + 0.5)
      if (continuous) value = value * 0.65 + (previousMask![i] ?? 0) * 0.35
      alpha[i] = value
      image.data[i * 4 + 3] = Math.round(value * 255)
    }
    maskCtx.putImageData(image, 0, 0)
    previousMask = alpha

    const found = headFromMask(alpha, MASK_WIDTH, MASK_HEIGHT)
    if (!found) return null
    const scale = width / MASK_WIDTH
    const head = { x: found.x * scale, y: found.y * (height / MASK_HEIGHT), w: found.w * scale }
    return continuous ? smoothHead(previousHead, head) : head
  }

  function render(input: RenderInput): void {
    const { t, source } = input
    base.fillStyle = '#000'
    base.fillRect(0, 0, width, height)
    if (source) {
      drawSource(base, source, input.sourceWidth, input.sourceHeight, input.fit, width, height)
    }

    const effects = activeEffects(input.effects, t)
    const freezing = effects.find((e) => effectDef(e.fx)?.freeze)
    if (!freezing) {
      frozenId = -1
    } else if (frozenId !== freezing.id || t <= frozenT) {
      frozen.drawImage(base.canvas, 0, 0)
      frozenId = freezing.id
      frozenT = t
    } else {
      base.drawImage(frozen.canvas, 0, 0)
    }
    let found: Head | null = null
    let masked = false
    if (effects.some((e) => effectDef(e.fx)?.person) && getSegmenter()) {
      found = detect(t)
      masked = true
    }
    const rawHead = found ?? fallbackHead(width, height)
    previousHead = found
    previousT = t

    let zoom = 1
    let headAt = 0.4
    let dx = 0
    for (const effect of effects) {
      const def = effectDef(effect.fx)
      if (!def?.camera || effectErrors.has(effect.fx)) continue
      let camera: ReturnType<NonNullable<typeof def.camera>> | null = null
      try {
        camera = def.camera(t - effect.start, effect.end - effect.start)
      } catch (e) {
        failed(effect.fx, e)
      }
      if (camera && Number.isFinite(camera.zoom) && camera.zoom > zoom) ({ zoom, headAt, dx = 0 } = camera)
    }
    const view = cameraRect(zoom, headAt, rawHead, width, height, dx)
    ctx.drawImage(base.canvas, view.x, view.y, view.w, view.h, 0, 0, width, height)
    const head: Head = {
      x: (rawHead.x - view.x) * view.zoom,
      y: (rawHead.y - view.y) * view.zoom,
      w: rawHead.w * view.zoom,
    }

    /** Découpe la personne dans l'image en cours, avec le même cadrage que la caméra. */
    function cutPerson(): void {
      cut.globalCompositeOperation = 'source-over'
      cut.clearRect(0, 0, width, height)
      cut.drawImage(ctx.canvas, 0, 0)
      cut.globalCompositeOperation = 'destination-in'
      const sx = MASK_WIDTH / width
      const sy = MASK_HEIGHT / height
      cut.drawImage(maskCtx.canvas, view.x * sx, view.y * sy, view.w * sx, view.h * sy, 0, 0, width, height)
      cut.globalCompositeOperation = 'source-over'
    }

    function behind(paint: () => void): void {
      if (!masked) return paint()
      cutPerson()
      paint()
      ctx.drawImage(cut.canvas, 0, 0)
    }

    function offFace(paint: () => void): void {
      if (!masked) return paint()
      cutPerson()
      cut.globalCompositeOperation = 'destination-in'
      cut.beginPath()
      cut.ellipse(head.x, head.y, head.w * 0.8, head.w * 1.05, 0, 0, Math.PI * 2)
      cut.fill()
      cut.globalCompositeOperation = 'source-over'
      paint()
      ctx.drawImage(cut.canvas, 0, 0)
    }

    for (const effect of effects) {
      const draw = effectDef(effect.fx)?.draw
      if (!draw || effectErrors.has(effect.fx)) continue
      const frame: FxFrame = {
        ctx,
        w: width,
        h: height,
        head,
        lt: t - effect.start,
        d: effect.end - effect.start,
        text: effect.text,
        behind,
        offFace,
        scratch,
        kit: KIT,
        shots: shotTiles,
      }
      // Un effet qui plante (surtout ceux d'un pack) ne doit pas arrêter le montage : on le saute et on le signale.
      const transform = ctx.getTransform()
      ctx.save()
      try {
        draw(frame)
      } catch (e) {
        failed(effect.fx, e)
        ctx.setTransform(transform)
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'
        ctx.shadowColor = 'transparent'
        ctx.shadowBlur = 0
        ctx.filter = 'none'
      } finally {
        ctx.restore()
      }
    }

    drawTitles(ctx, input.titles, t, width, height)
    drawCaptions(ctx, input.captions, input.captionLook, t, width, height)
  }

  return { render }
}

function failed(fx: EffectId, e: unknown): void {
  const message = e instanceof Error ? e.message : String(e)
  effectErrors.set(fx, message)
  console.error(`[effets] « ${fx} » a planté et sera ignoré :`, e)
}

/** Charge le détourage (MediaPipe), servi par l'application elle-même. */
export async function loadSegmenter(): Promise<Segmenter> {
  const { FilesetResolver, ImageSegmenter } = await import('@mediapipe/tasks-vision')
  const files = await FilesetResolver.forVisionTasks(assetUrl('mediapipe/wasm'))
  const { default: base64 } = await import('./modelData')
  const model = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
  const create = (delegate: 'GPU' | 'CPU') =>
    ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetBuffer: model, delegate },
      runningMode: 'IMAGE',
      outputConfidenceMasks: true,
      outputCategoryMask: false,
    })
  const segmenter = await create('GPU').catch(() => create('CPU'))

  return (canvas) => {
    const result = segmenter.segment(canvas)
    const mask = result.confidenceMasks?.[result.confidenceMasks.length - 1]
    const person = mask
      ? { data: mask.getAsFloat32Array().slice(), width: mask.width, height: mask.height }
      : null
    result.close()
    return person
  }
}

/** Charge les polices des effets avant le premier dessin. */
export async function loadMontageFonts(): Promise<void> {
  const fonts: [string, string][] = [
    ['MontageBold', 'ArchivoBlack-Regular.ttf'],
    ['MontageMarker', 'PermanentMarker-Regular.ttf'],
    ['MontageSerif', 'InstrumentSerif-Italic.ttf'],
  ]
  await Promise.all(
    fonts.map(async ([family, file]) => {
      const face = new FontFace(family, `url(${assetUrl('fonts/' + file)})`)
      document.fonts.add(await face.load())
    }),
  )
}
