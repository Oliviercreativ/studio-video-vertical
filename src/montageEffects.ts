/**
 * Effets vidéo du montage : portage en canvas d'une sélection du skill « effects »
 * (https://github.com/Vibha-Ramprakash/claude-video-effects).
 *
 * MIT License — Copyright (c) 2026 Vibha Ramprakash
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software
 * and associated documentation files (the "Software"), to deal in the Software without
 * restriction, including without limitation the rights to use, copy, modify, merge, publish,
 * distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
 * Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or
 * substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
 * BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */

import { wrapText } from './montage'

/** Les effets livrés avec le Studio. Les packs peuvent en ajouter d'autres : voir `EffectId`. */
export type BuiltinEffectId =
  | 'lean-in'
  | 'slow-push'
  | 'locked-on'
  | 'moody'
  | 'bw'
  | 'warm'
  | 'pop'
  | 'backdrop-word'
  | 'huge-strike'
  | 'spotlight'
  | 'countdown-flip'
  | 'todo'
  | 'headline-box'
  | 'tape-label'
  | 'reject-stamp'
  | 'comment-box'
  | 'tap'
  | 'messages'
  | 'swipe'
  | 'timeline'
  | 'cover-star'
  | 'scribble'
  | 'red-collage'
  | 'led-sign'
  | 'apple-toggles'
  | 'checklist'
  | 'crayon-write'
  | 'select-resize'
  | 'the-bill'
  | 'shortcut-rain'
  | 'lineup'
  | 'pause-point'
  | 'split-headline'
  | 'pastel-word'
  | 'tier-list'
  | 'headline-wall'
  | 'glass-widgets'
  | 'liquid-glass-graph'
  | 'match-cut'
  | 'over-the-shoulder-zoom'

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

// ---------- effets ----------

function drawBackdropWord(f: FxFrame) {
  const { ctx, w, h, head } = f
  const word = (f.text || 'PROMO').toUpperCase()
  const size = fitSize(ctx, [word], BOLD, w * 0.94, w * 0.4)
  const end = Math.max(h * 0.1 + size / 2, head.y - head.w * 1.05)
  const y = -size + (end + size) * easeBack(f.lt / 0.42)
  f.behind(() => {
    ctx.save()
    ctx.globalAlpha = fadeOut(f)
    ctx.font = `${size}px ${BOLD}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    shadow(ctx, w * 0.012, w * 0.006)
    ctx.fillStyle = CREAM
    ctx.fillText(word, (w / 2) * 0.6 + head.x * 0.4, y)
    ctx.restore()
  })
}

function drawHugeStrike(f: FxFrame) {
  const { ctx, w, h, head } = f
  const word = f.text || 'impossible'
  const size = fitSize(ctx, [word], SERIF, w * 0.9, w * 0.5)
  const y = Math.max(h * 0.1 + size / 2, head.y - head.w * 1.1)
  f.behind(() => {
    ctx.save()
    ctx.globalAlpha = fadeOut(f)
    ctx.font = `${size}px ${SERIF}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const width = ctx.measureText(word).width
    ctx.save()
    ctx.beginPath()
    ctx.rect((w - width) / 2 - size * 0.2, 0, (width + size * 0.4) * easeOut(f.lt / 0.35), h)
    ctx.clip()
    shadow(ctx, w * 0.012, w * 0.006)
    ctx.fillStyle = CREAM
    ctx.fillText(word, w / 2, y)
    ctx.restore()
    const k = easeOut((f.lt - 0.6) / 0.25)
    if (k > 0) {
      ctx.strokeStyle = '#ee2222'
      ctx.lineWidth = size * 0.09
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo((w - width) / 2, y + size * 0.12)
      ctx.lineTo((w - width) / 2 + width * k, y + size * 0.12 - size * 0.14 * k)
      ctx.stroke()
    }
    ctx.restore()
  })
}

function drawSpotlight(f: FxFrame) {
  const { ctx, w, h, head } = f
  const k = clamp(f.lt / 0.3) * clamp((f.d - f.lt) / 0.25)
  f.behind(() => {
    ctx.save()
    ctx.translate(head.x, head.y + h * 0.2)
    ctx.scale(1, (h * 0.46) / (w * 0.5))
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.5)
    g.addColorStop(0, `rgba(0,0,0,${0.35 * k})`)
    g.addColorStop(1, `rgba(0,0,0,${0.8 * k})`)
    ctx.fillStyle = g
    ctx.fillRect(-w * 2, -h * 2, w * 4, h * 4)
    ctx.restore()
    if (!f.text) return
    const size = fitSize(ctx, [f.text], SERIF, w * 0.88, w * 0.3)
    ctx.save()
    ctx.globalAlpha = k
    ctx.font = `${size}px ${SERIF}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    shadow(ctx, w * 0.04, 0, '#ffc896')
    ctx.fillStyle = '#ffc896'
    ctx.fillText(f.text, w / 2, Math.max(h * 0.1 + size / 2, head.y - head.w * 1.1))
    ctx.restore()
  })
}

function drawSlowPush(f: FxFrame) {
  const p = easeInOut(f.lt / f.d)
  if (p > 0.05) {
    f.behind(() => f.ctx.drawImage(blurred(f, p * 0.5), 0, 0, f.w, f.h))
  }
  vignette(f, 0.3 * p)
}

function drawLockedOn(f: FxFrame) {
  const { ctx, w, head } = f
  const k = easeOut(f.lt / 0.35)
  const bw = head.w * 1.6 * (1.4 - 0.4 * k)
  const bh = head.w * 2 * (1.4 - 0.4 * k)
  const arm = head.w * 0.35
  ctx.save()
  ctx.globalAlpha = k * fadeOut(f)
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = w * 0.009
  ctx.lineCap = 'round'
  shadow(ctx, w * 0.01)
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const x = head.x + (sx * bw) / 2
    const y = head.y + (sy * bh) / 2
    ctx.beginPath()
    ctx.moveTo(x - sx * arm, y)
    ctx.lineTo(x, y)
    ctx.lineTo(x, y - sy * arm)
    ctx.stroke()
  }
  if (f.text) {
    const size = w * 0.038
    ctx.font = `${size}px ${BOLD}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const tw = ctx.measureText(f.text).width + size
    const y = head.y - bh / 2 - size * 1.3
    box(ctx, head.x - tw / 2, y - size * 0.8, tw, size * 1.6, size * 0.25, '#fff')
    noShadow(ctx)
    ctx.fillStyle = INK
    ctx.fillText(f.text, head.x, y)
  }
  ctx.restore()
}

function drawCountdown(f: FxFrame) {
  const { ctx, w, h, head } = f
  const from = 3
  const step = f.d / from
  const i = Math.min(from - 1, Math.floor(f.lt / step))
  const tw = w * 0.3
  const th = w * 0.38
  const y = Math.max(th / 2 + h * 0.05, head.y - head.w * 2.3)
  const flip = clamp((f.lt - i * step) / 0.25)
  f.behind(() => {
    place(f, (w / 2) * 0.6 + head.x * 0.4, y, 0.7 + 0.3 * easeBack(f.lt / 0.3), 0, fadeOut(f), () => {
      shadow(ctx, w * 0.03, w * 0.015)
      box(ctx, -tw / 2, -th / 2, tw, th, tw * 0.1, '#1e1e22')
      noShadow(ctx)
      ctx.save()
      ctx.scale(1, i > 0 ? Math.max(0.05, Math.abs(flip * 2 - 1)) : 1)
      ctx.font = `${th * 0.62}px ${BOLD}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = CREAM
      ctx.fillText(String(from - i + (i > 0 && flip < 0.5 ? 1 : 0)), 0, th * 0.02)
      ctx.restore()
      ctx.fillStyle = '#000'
      ctx.fillRect(-tw / 2, -w * 0.002, tw, w * 0.004)
    })
  })
}

function drawTodo(f: FxFrame) {
  const { ctx, w, h, head } = f
  const items = splitLines(f.text || 'Passe en boutique|Essaie la nouveauté|Laisse un avis').slice(0, 5)
  const cw = w * 0.5
  const lh = cw * 0.13
  const pad = cw * 0.07
  const ch = pad * 2 + lh * (items.length + 1)
  const x = head.x > w / 2 ? w * 0.05 + cw / 2 : w * 0.95 - cw / 2
  const y = Math.max(ch / 2 + h * 0.06, head.y - head.w * 1.4)
  const ticks = items.map((_, i) => (f.d * (i + 1)) / (items.length + 1))
  const done = ticks.filter((t) => f.lt >= t).length
  const pop = 0.8 + 0.2 * easeBack(f.lt / 0.3)
  f.behind(() => {
    place(f, x, y, pop, 0, clamp(f.lt / 0.12) * fadeOut(f), () => {
      const left = -cw / 2
      const top = -ch / 2
      shadow(ctx, w * 0.02, w * 0.008, 'rgba(0,0,0,.3)')
      box(ctx, left, top, cw, ch, cw * 0.07, 'rgba(250,248,242,.95)')
      noShadow(ctx)
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      ctx.font = `700 ${lh * 0.42}px ${UI}`
      ctx.fillStyle = '#c88c14'
      ctx.fillText('À FAIRE', left + pad, top + pad + lh * 0.3)
      ctx.textAlign = 'right'
      ctx.font = `600 ${lh * 0.36}px ${UI}`
      ctx.fillStyle = '#787878'
      ctx.fillText(`${done} / ${items.length}`, left + cw - pad, top + pad + lh * 0.3)
      ctx.textAlign = 'left'
      items.forEach((item, i) => {
        const iy = top + pad + lh * (i + 1) + lh / 2
        const b = lh * 0.46
        const checked = f.lt >= (ticks[i] ?? 0)
        box(ctx, left + pad, iy - b / 2, b, b, b * 0.2, checked ? '#34c759' : '#dcdcd6')
        if (checked) {
          ctx.strokeStyle = '#fff'
          ctx.lineWidth = b * 0.12
          ctx.beginPath()
          ctx.moveTo(left + pad + b * 0.22, iy)
          ctx.lineTo(left + pad + b * 0.42, iy + b * 0.22)
          ctx.lineTo(left + pad + b * 0.8, iy - b * 0.22)
          ctx.stroke()
        }
        ctx.font = `600 ${lh * 0.4}px ${UI}`
        ctx.fillStyle = INK
        const max = cw - pad * 2 - b * 1.5
        ctx.fillText(item, left + pad + b * 1.5, iy, max)
        if (checked) {
          const tw = Math.min(ctx.measureText(item).width, max) * easeOut((f.lt - (ticks[i] ?? 0)) / 0.25)
          ctx.fillRect(left + pad + b * 1.5, iy, tw, lh * 0.05)
        }
      })
    })
  })
}

function drawHeadlineBox(f: FxFrame) {
  const { ctx, w, h, head } = f
  const lines = splitLines(f.text || 'Nouveau à Conflans|Passe nous voir').slice(0, 3)
  const size = fitSize(ctx, lines, BOLD, w * 0.84, w * 0.085)
  let y = Math.max(h * 0.08, head.y - head.w * 1.3 - size * 1.3 * lines.length)
  const alpha = fadeOut(f)
  f.offFace(() => {
    ctx.save()
    ctx.font = `${size}px ${BOLD}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    lines.forEach((line, i) => {
      const k = clamp((f.lt - 0.1 - 0.12 * i) / 0.18)
      const cy = y + size * 0.62
      y += size * 1.3
      if (k <= 0) return
      const boxed = i === lines.length - 1
      ctx.globalAlpha = alpha
      if (boxed) {
        const bw = ctx.measureText(line).width + size * 0.5
        noShadow(ctx)
        box(ctx, w / 2 - bw / 2, cy - size * 0.66, bw * easeOut(k), size * 1.24, size * 0.08, '#fff')
      } else {
        shadow(ctx, size * 0.18, size * 0.06, 'rgba(0,0,0,.7)')
      }
      ctx.globalAlpha = alpha * k
      ctx.fillStyle = boxed ? INK : '#fff'
      ctx.fillText(line, w / 2, cy)
    })
    ctx.restore()
  })
}

function drawTapeLabel(f: FxFrame) {
  const { ctx, w, h, head } = f
  const k = (f.lt > 0.05 ? easeBack((f.lt - 0.05) / 0.25) : 0) * fadeOut(f)
  if (k <= 0) return
  const text = f.text || 'fait maison'
  const size = fitSize(ctx, [text], MARKER, w * 0.78, w * 0.064)
  const y = clamp(head.y + head.w * 1.6, h * 0.45, h * 0.68)
  f.offFace(() => {
    place(f, w / 2, y, 0.85 + 0.15 * k, -1.5, clamp(k * 1.5), () => {
      ctx.font = `${size}px ${MARKER}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const bw = ctx.measureText(text).width + size * 0.9
      const bh = size * 1.6
      const o = w * 0.007
      ctx.fillStyle = '#111'
      ctx.fillRect(-bw / 2 + o, -bh / 2 + o, bw, bh)
      ctx.fillStyle = '#ffe14d'
      ctx.fillRect(-bw / 2, -bh / 2, bw, bh)
      ctx.fillStyle = INK
      ctx.fillText(text, 0, 0)
    })
  })
}

function drawRejectStamp(f: FxFrame) {
  const { ctx, w, h, head } = f
  const word = (f.text || 'COMPLET').toUpperCase()
  const size = fitSize(ctx, [word], BOLD, w * 0.62, w * 0.18)
  const k = clamp(f.lt / 0.16)
  if (f.lt > 0.16 && f.lt < 0.45) {
    // Secousse de l'image au moment de l'impact.
    const a = ((0.45 - f.lt) / 0.29) * w * 0.012
    const copy = f.scratch(f.w, f.h)
    copy.drawImage(ctx.canvas, 0, 0)
    ctx.drawImage(copy.canvas, Math.sin(f.lt * 190) * a, Math.cos(f.lt * 150) * a)
  }
  const y = clamp(head.y + head.w * 2.2, 0, h * 0.74)
  f.offFace(() => {
    place(f, w / 2, y, 2.3 - 1.3 * k * k, -12, k * fadeOut(f), () => {
      ctx.font = `${size}px ${BOLD}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const bw = ctx.measureText(word).width + size * 0.6
      const bh = size * 1.4
      ctx.strokeStyle = '#d62828'
      ctx.lineWidth = size * 0.1
      ctx.beginPath()
      ctx.roundRect(-bw / 2, -bh / 2, bw, bh, size * 0.12)
      ctx.stroke()
      ctx.fillStyle = '#d62828'
      ctx.fillText(word, 0, size * 0.04)
    })
  })
}

function drawCommentBox(f: FxFrame) {
  const { ctx, w, h } = f
  const word = (f.text || 'OUI').slice(0, 18)
  const bw = w * 0.9
  const bh = w * 0.11
  const typeAt = 0.35
  const postAt = 0.35 + 0.08 * word.length + 0.25
  const typed =
    f.lt < postAt
      ? word.slice(0, Math.floor(clamp((f.lt - typeAt) / (0.08 * word.length)) * word.length + 0.001))
      : ''
  const y = h * 0.74 + (1 - easeOut(f.lt / 0.3)) * h * 0.25
  const alpha = fadeOut(f)
  place(f, w / 2, y, 1, 0, alpha, () => {
    shadow(ctx, w * 0.02, w * 0.006)
    box(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2, '#fff')
    noShadow(ctx)
    ctx.fillStyle = '#d62976'
    ctx.beginPath()
    ctx.arc(-bw / 2 + bh * 0.52, 0, bh * 0.32, 0, Math.PI * 2)
    ctx.fill()
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    ctx.font = `500 ${bh * 0.3}px ${UI}`
    if (typed) {
      ctx.fillStyle = INK
      ctx.fillText(typed + (Math.floor(f.lt * 4) % 2 ? '|' : ''), -bw / 2 + bh * 0.95, 0)
    } else if (f.lt < postAt) {
      ctx.fillStyle = '#969696'
      ctx.fillText('Ajouter un commentaire…', -bw / 2 + bh * 0.95, 0)
    }
    ctx.textAlign = 'right'
    ctx.fillStyle = typed ? '#0095f6' : '#b4d2f0'
    ctx.fillText('Publier', bw / 2 - bh * 0.4, 0)
  })
  if (f.lt < postAt) return
  const k = easeBack((f.lt - postAt) / 0.3)
  const rw = w * 0.52
  const rh = bh * 0.85
  place(f, w * 0.07 + rw / 2, y - bh * 1.05, 0.7 + 0.3 * k, 0, alpha * clamp((f.lt - postAt) / 0.1), () => {
    shadow(ctx, w * 0.018, w * 0.005, 'rgba(0,0,0,.35)')
    box(ctx, -rw / 2, -rh / 2, rw, rh, bh * 0.3, '#fff')
    noShadow(ctx)
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    ctx.fillStyle = '#787878'
    ctx.font = `500 ${bh * 0.2}px ${UI}`
    ctx.fillText('toi', -rw / 2 + bh * 0.3, -rh * 0.18)
    ctx.fillStyle = INK
    ctx.font = `600 ${bh * 0.3}px ${UI}`
    ctx.fillText(word, -rw / 2 + bh * 0.3, rh * 0.16, rw - bh * 1.1)
    const hk = easeBack((f.lt - postAt - 0.3) / 0.3)
    if (hk > 0) heart(ctx, rw / 2 - bh * 0.5, 0, bh * 0.4 * hk, '#ff3040')
  })
}

function heart(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string) {
  const s = size / 2
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(cx, cy + s * 0.85)
  ctx.bezierCurveTo(cx - s * 1.6, cy - s * 0.2, cx - s * 0.7, cy - s * 1.35, cx, cy - s * 0.45)
  ctx.bezierCurveTo(cx + s * 0.7, cy - s * 1.35, cx + s * 1.6, cy - s * 0.2, cx, cy + s * 0.85)
  ctx.fill()
}

function drawTap(f: FxFrame) {
  const { ctx, w, h, head } = f
  const at = f.d * 0.45
  const bw = w * 0.3
  const bh = w * 0.09
  const x = clamp(head.x + head.w * 1.4, bw / 2 + w * 0.03, w - bw / 2 - w * 0.03)
  const y = clamp(head.y + head.w * 1.6, bh + 30, h * 0.74)
  const on = f.lt >= at
  const q = (f.lt - at) / 0.3
  const squash = on && q < 1 ? 1 - 0.12 * Math.sin(Math.PI * clamp(q)) : 1
  const scale = (0.6 + 0.4 * easeBack(f.lt / 0.3)) * squash
  f.offFace(() => {
    place(f, x, y, scale, 0, clamp(f.lt / 0.1) * fadeOut(f), () => {
      shadow(ctx, w * 0.02, w * 0.008)
      box(ctx, -bw / 2, -bh / 2, bw, bh, bh * 0.28, on ? '#7c5cff' : '#0095f6')
      noShadow(ctx)
      ctx.font = `600 ${bh * 0.4}px ${UI}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#fff'
      ctx.fillText(on ? f.text || 'Suivi' : '+ Suivre', 0, 0, bw * 0.9)
    })
    if (on && f.lt - at < 0.4) {
      const p = (f.lt - at) / 0.4
      ctx.save()
      ctx.strokeStyle = `rgba(255,255,255,${0.85 * (1 - p)})`
      ctx.lineWidth = w * 0.005
      ctx.beginPath()
      ctx.arc(x, y, bh * (0.3 + 0.9 * p), 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }
  })
}

function drawMessages(f: FxFrame) {
  const { ctx, w, h } = f
  const messages = splitLines(
    f.text || 'Vous ouvrez dimanche ?|Trop bon, on revient !|Je réserve pour samedi',
  ).slice(0, 4)
  const u = w / 2160
  const gap = Math.min(0.4, (f.d * 0.75) / Math.max(1, messages.length))
  const pops = messages.map((_, i) => 0.13 + i * gap)
  // Bas de la zone lisible : la pile reste sous le visage.
  const bottom = h * 0.79
  const out = fadeOut(f)
  const bw = 1880 * u
  const bh = 330 * u
  f.offFace(() => {
    messages.forEach((message, i) => {
      const at = pops[i] ?? 0
      if (f.lt < at) return
      const newer = pops
        .slice(i + 1)
        .reduce((sum, p) => sum + (f.lt >= p ? easeOut((f.lt - p) / 0.17) : 0), 0)
      const y = bottom - 165 * u - newer * 365 * u
      const a = clamp((f.lt - at) / 0.17) * out
      place(f, w / 2, y, 0.82 + 0.18 * easeBack((f.lt - at) / 0.17), 0, a, () => {
        shadow(ctx, 70 * u, 14 * u, 'rgba(0,0,0,.28)')
        box(ctx, -bw / 2, -bh / 2, bw, bh, 100 * u, 'rgba(253,250,242,.95)')
        noShadow(ctx)
        const ix = -bw / 2 + 60 * u
        box(ctx, ix, -105 * u, 210 * u, 210 * u, 52 * u, '#34c759')
        ctx.fillStyle = '#fff'
        ctx.beginPath()
        ctx.ellipse(ix + 105 * u, -8 * u, 68 * u, 56 * u, 0, 0, Math.PI * 2)
        ctx.moveTo(ix + 60 * u, 22 * u)
        ctx.lineTo(ix + 48 * u, 64 * u)
        ctx.lineTo(ix + 100 * u, 44 * u)
        ctx.fill()
        const tx = ix + 270 * u
        const max = bw / 2 - tx - 60 * u
        ctx.textAlign = 'left'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = INK
        ctx.font = `700 ${78 * u}px ${UI}`
        ctx.fillText('Messages', tx, -55 * u)
        ctx.font = `400 ${82 * u}px ${UI}`
        const [first = '', second] = wrapText((s) => ctx.measureText(s).width, message, max)
        ctx.fillText(second ? `${first}…` : first, tx, 58 * u, max)
      })
    })
  })
}

// ---------- deuxième lot d'effets ----------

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

function arrowPts(x0: number, y0: number, x1: number, y1: number, bend = 0.25): [number, number][] {
  const mx = (x0 + x1) / 2 - (y1 - y0) * bend
  const my = (y0 + y1) / 2 + (x1 - x0) * bend
  const out: [number, number][] = []
  for (let i = 0; i < 40; i++) {
    const t = i / 39
    out.push([
      (1 - t) ** 2 * x0 + 2 * (1 - t) * t * mx + t * t * x1,
      (1 - t) ** 2 * y0 + 2 * (1 - t) * t * my + t * t * y1,
    ])
  }
  return out
}

function arrowHead(ctx: CanvasRenderingContext2D, pts: [number, number][], size: number): void {
  const a = pts[pts.length - 4]
  const b = pts[pts.length - 1]
  if (!a || !b) return
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0])
  for (const s of [2.6, -2.6]) {
    ctx.beginPath()
    ctx.moveTo(b[0], b[1])
    ctx.lineTo(b[0] + size * Math.cos(angle + s), b[1] + size * Math.sin(angle + s))
    ctx.stroke()
  }
}

function tickMark(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, width: number): void {
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = width
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(x, y + s * 0.5)
  ctx.lineTo(x + s * 0.36, y + s * 0.85)
  ctx.lineTo(x + s, y + s * 0.1)
  ctx.stroke()
}

/** Avant / après : un curseur balaie l'image, le côté droit reçoit l'ambiance cinéma. */
function drawSwipe(f: FxFrame) {
  const { ctx, w, h } = f
  const p = f.lt / f.d
  const sp = p < 0.5 ? 1.05 - 0.95 * easeInOut(p / 0.5) : 0.1 + 0.4 * easeInOut((p - 0.5) / 0.4)
  const lineAt = (y: number) => sp * w + 0.22 * (y - h / 2)
  const out = fadeOut(f, 0.25)
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(lineAt(0), 0)
  ctx.lineTo(w * 3, 0)
  ctx.lineTo(w * 3, h)
  ctx.lineTo(lineAt(h), h)
  ctx.closePath()
  ctx.clip()
  grade(f, [['saturation', '#808080', 0.4], ['multiply', '#c3ccd2', 0.8], ['soft-light', '#0f7c86', 0.45]], out)
  ctx.restore()
  ctx.save()
  ctx.globalAlpha = out
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = w * 0.004
  shadow(ctx, w * 0.01, 0, 'rgba(0,0,0,.5)')
  ctx.beginPath()
  ctx.moveTo(lineAt(0), 0)
  ctx.lineTo(lineAt(h), h)
  ctx.stroke()
  const hy = h * 0.62
  const hx = lineAt(hy)
  const r = w * 0.035
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.arc(hx, hy, r, 0, Math.PI * 2)
  ctx.fill()
  noShadow(ctx)
  ctx.fillStyle = INK
  ctx.font = `700 ${r * 0.7}px ${MONO}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('< >', hx, hy)
  ctx.font = `${w * 0.032}px ${SERIF}`
  for (const [label, x] of [['avant', 0.14], ['après', 0.86]] as const) {
    const pw = ctx.measureText(label).width + w * 0.04
    const ph = w * 0.05
    box(ctx, w * x - pw / 2, h * 0.88 - ph / 2, pw, ph, ph / 2, 'rgba(255,255,255,.88)')
    ctx.fillStyle = INK
    ctx.fillText(label, w * x, h * 0.88 + w * 0.002)
  }
  ctx.restore()
}

/** Teinte rouge de salle de montage, minuteur REC et frise de montage. */
function drawTimeline(f: FxFrame) {
  const { ctx, w, h } = f
  const al = fadeOut(f, 0.25)
  const k = clamp(f.lt / 0.2) * al
  grade(f, [['saturation', '#808080', 0.85], ['multiply', '#ff6a58', 0.9]], k)
  f.behind(() => {
    ctx.fillStyle = `rgba(40,0,0,${0.35 * k})`
    ctx.fillRect(0, 0, w, h)
  })
  vignette(f, 0.5 * k)
  const [title = 'MONTAGE AUTO', sub = 'monté avec Claude'] = splitLines(f.text || 'MONTAGE AUTO|monté avec Claude')
  const red = '#ff342c'
  const slide = (1 - easeOut(f.lt / 0.35)) * w * 0.08
  const tb = clamp(f.lt / 0.15) * al
  f.offFace(() => {
    ctx.save()
    ctx.globalAlpha = tb
    ctx.textBaseline = 'top'
    ctx.textAlign = 'left'
    const recSize = w * 0.032
    const x = w * 0.065 - slide
    let y = h * 0.075
    const secs = 21 + Math.floor(f.lt * 3)
    ctx.fillStyle = red
    if (Math.floor(f.lt * 2.5) % 2 === 0) {
      ctx.beginPath()
      ctx.arc(x + recSize * 0.2, y + recSize * 0.6, recSize * 0.2, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.font = `600 ${recSize}px ${MONO}`
    ctx.fillText(`REC 00:${String(secs).padStart(2, '0')}`, x + recSize * 0.7, y)
    y += recSize * 1.25
    const size = fitSize(ctx, [title], BOLD, w * 0.88, w * 0.13)
    ctx.font = `${size}px ${BOLD}`
    shadow(ctx, size * 0.12, size * 0.04, 'rgba(0,0,0,.6)')
    ctx.fillStyle = '#fff'
    ctx.fillText(title, w * 0.055 - slide, y)
    noShadow(ctx)
    y += size * 1.12
    const subSize = fitSize(ctx, [sub], UI, w * 0.88, w * 0.037, '600')
    ctx.font = `600 ${subSize}px ${UI}`
    ctx.fillStyle = red
    ctx.fillText(sub, x, y)
    ctx.restore()

    // Frise de montage en bas.
    const pw = w * 0.9
    const ph = h * 0.19
    const py = h * 0.755 + (1 - easeOut((f.lt - 0.1) / 0.35)) * h * 0.3
    ctx.save()
    ctx.translate((w - pw) / 2, py)
    ctx.globalAlpha = al
    rr(ctx, 0, 0, pw, ph, w * 0.03)
    ctx.fillStyle = 'rgba(14,10,10,.84)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,70,60,.35)'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.fillStyle = 'rgba(170,170,175,1)'
    ctx.font = `${w * 0.022}px ${MONO}`
    ctx.textBaseline = 'middle'
    for (let j = 0; j < 4; j++) ctx.fillText(`00:0${j}`, pw * (0.05 + 0.3 * j), ph * 0.12)
    const rows: [number, number][][] = [
      [[0.04, 0.24], [0.26, 0.5], [0.53, 0.76], [0.79, 0.96]],
      [[0.04, 0.3], [0.33, 0.45], [0.48, 0.7]],
      [[0.04, 0.55], [0.6, 0.96]],
    ]
    const head = 0.04 + 0.92 * clamp(f.lt / (f.d * 0.95))
    const phx = pw * head
    rows.forEach((row, r) => {
      const cy = ph * (0.27 + 0.235 * r)
      for (const [a, b] of row) {
        const on = pw * a < phx
        rr(ctx, pw * a, cy, pw * (b - a), ph * 0.17, ph * 0.04)
        ctx.fillStyle = on ? red : '#781e1c'
        ctx.fill()
      }
    })
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = Math.max(3, w / 300)
    shadow(ctx, w * 0.02, 0, red)
    ctx.beginPath()
    ctx.moveTo(phx, ph * 0.2)
    ctx.lineTo(phx, ph * 0.97)
    ctx.stroke()
    ctx.restore()
  })
}

/** Couverture de magazine : le titre passe derrière toi, des accroches à gauche. */
function drawCoverStar(f: FxFrame) {
  const { ctx, w, h } = f
  const [mast = 'VITRINE', ...rest] = splitLines(f.text || 'VITRINE|Nouveau|à Conflans|ouvert 7j/7')
  const k = easeOut(f.lt / 0.35)
  const al = fadeOut(f, 0.2)
  grade(f, [['saturation', '#ff0000', 0.22], ['soft-light', '#ffffff', 0.12]], 0.6 * k * al)
  const size = Math.min(fitSize(ctx, [mast.toUpperCase()], BOLD, w * 0.92, w * 0.4), h * 0.2)
  const top = h * 0.05 + size * 0.5 - (1 - k) * size
  f.behind(() => {
    ctx.save()
    ctx.globalAlpha = al * k
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `${size}px ${BOLD}`
    ctx.fillStyle = '#e82434'
    ctx.fillText(mast.toUpperCase(), w / 2, top)
    ctx.font = `600 ${w * 0.025}px ${MONO}`
    shadow(ctx, w * 0.006, 0, 'rgba(0,0,0,.6)')
    ctx.fillStyle = '#fff'
    ctx.fillText('LE MAGAZINE DE CONFLANS', w / 2, h * 0.026)
    ctx.restore()
  })
  f.offFace(() => {
    ctx.save()
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    let y = h * 0.5
    rest.slice(0, 4).forEach((line, j) => {
      const big = j === 0
      const s = big
        ? fitSize(ctx, [line], SERIF, w * 0.55, w * 0.12)
        : fitSize(ctx, [line], BOLD, w * 0.5, w * 0.05)
      const kj = easeOut((f.lt - 0.15 - 0.08 * j) / 0.3)
      ctx.globalAlpha = al * kj
      ctx.font = `${s}px ${big ? SERIF : BOLD}`
      shadow(ctx, s * 0.12, s * 0.04, 'rgba(0,0,0,.75)')
      ctx.fillStyle = big ? YELLOW : '#fff'
      ctx.fillText(line, w * 0.05 - (1 - kj) * 60, y)
      y += s * 1.05
    })
    noShadow(ctx)
    // Code-barres.
    const bw = w * 0.16
    const bh = w * 0.09
    const bx = w * 0.95 - bw
    const by = h * 0.93 - bh
    ctx.globalAlpha = al * k
    ctx.fillStyle = '#fff'
    ctx.fillRect(bx, by, bw, bh)
    ctx.fillStyle = '#000'
    let x = bx + 8
    for (let i = 0; x < bx + bw - 8; i++) {
      const bar = [2, 2, 3, 5][Math.floor(rnd(i, 1) * 4)] ?? 2
      ctx.fillRect(x, by + 6, bar, bh - 24)
      x += bar + [2, 3, 4][Math.floor(rnd(i, 2) * 3)]!
    }
    ctx.restore()
  })
}

/** Un feutre jaune entoure ta tête, tire une flèche vers un mot et sème des petites croix. */
function drawScribble(f: FxFrame) {
  const { ctx, w, h, head } = f
  const label = f.text || "c'est moi !"
  const al = fadeOut(f)
  const rx = head.w
  const ry = head.w * 1.3
  const size = fitSize(ctx, [label], MARKER, w * 0.42, w * 0.075)
  ctx.font = `${size}px ${MARKER}`
  const labW = ctx.measureText(label).width
  const lx = clamp(head.x + head.w * 2.3, labW / 2 + w * 0.05, w - labW / 2 - w * 0.05)
  const ly = Math.max(h * 0.08 + size, head.y - head.w * 2.4)
  f.offFace(() => {
    ctx.save()
    ctx.globalAlpha = al
    ctx.strokeStyle = YELLOW
    ctx.fillStyle = YELLOW
    ctx.lineWidth = Math.max(6, w / 130)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const ring: [number, number][] = []
    for (let i = 0; i < 70; i++) {
      const a = -1.9 + (i / 69) * Math.PI * 2 * 1.08
      ring.push([
        head.x + rx * (1 + 0.04 * Math.sin(3 * a)) * Math.cos(a),
        head.y + ry * (1 + 0.04 * Math.cos(2 * a)) * Math.sin(a),
      ])
    }
    handPath(ctx, ring, easeInOut(f.lt / 0.5))
    const pts = arrowPts(lx - head.w * 0.3, ly + head.w * 0.5, head.x + rx * 0.85, head.y - ry * 0.75, -0.3)
    const k2 = easeOut((f.lt - 0.45) / 0.35)
    handPath(ctx, pts, k2)
    if (k2 >= 0.99) arrowHead(ctx, pts, w * 0.035)
    ;[
      [head.x - head.w * 1.9, head.y - head.w * 1.2],
      [head.x - head.w * 1.5, head.y + head.w * 0.6],
      [head.x + head.w * 1.6, head.y + head.w * 0.3],
    ].forEach(([sx = 0, sy = 0], j) => {
      const ks = easeBack((f.lt - 0.8 - 0.1 * j) / 0.25) * head.w * 0.28
      if (ks <= 0) return
      ctx.beginPath()
      ctx.moveTo(sx - ks, sy)
      ctx.lineTo(sx + ks, sy)
      ctx.moveTo(sx, sy - ks)
      ctx.lineTo(sx, sy + ks)
      ctx.stroke()
    })
    ctx.restore()
    if (f.lt > 0.7) {
      place(f, lx, ly, 0.7 + 0.3 * easeBack((f.lt - 0.7) / 0.3), -8, al, () => {
        ctx.font = `${size}px ${MARKER}`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        shadow(ctx, size * 0.15, size * 0.05, 'rgba(0,0,0,.6)')
        ctx.fillStyle = YELLOW
        ctx.fillText(label, 0, 0)
      })
    }
  })
}

/** Noir et blanc, un mot rouge géant derrière toi, trois lignes qui claquent. */
function drawRedCollage(f: FxFrame) {
  const { ctx, w, h, head } = f
  const [word = 'PROMO', ...rest] = splitLines(f.text || 'PROMO|UNE VIDÉO.|DES EFFETS.|ZÉRO APPLI.')
  const lines = rest.slice(0, 3)
  const al = fadeOut(f)
  const k = clamp(f.lt / 0.15) * al
  grade(f, [['saturation', '#808080', 1]], k)
  f.behind(() => {
    ctx.fillStyle = `rgba(0,0,0,${0.38 * k})`
    ctx.fillRect(0, 0, w, h)
    const size = fitSize(ctx, [word.toUpperCase()], BOLD, w * 0.98, w * 0.6)
    const y = Math.max(size * 0.42, head.y - head.w * 1.05)
    place(f, w / 2, y, 1.12 - 0.12 * easeOut(f.lt / 0.4), 0, clamp(f.lt / 0.12) * al, () => {
      ctx.font = `${size}px ${BOLD}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      shadow(ctx, w * 0.03, 0, 'rgba(238,34,34,.65)')
      ctx.fillStyle = RED
      ctx.fillText(word.toUpperCase(), 0, 0)
    })
  })
  vignette(f, 0.45 * k)
  f.offFace(() => {
    const size = fitSize(ctx, lines, BOLD, w * 0.8, w * 0.14)
    const y0 = Math.min(Math.max(h * 0.5, head.y + head.w * 1.55), h * 0.9 - size * lines.length)
    ctx.save()
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    lines.forEach((line, j) => {
      ctx.font = `${size}px ${BOLD}`
      const tw = ctx.measureText(line).width
      const kk = clamp((f.lt - 0.18 - 0.13 * j) / 0.16)
      if (kk <= 0) return
      place(f, w * 0.05 + tw / 2, y0 + size * (j + 0.5), 1.4 - 0.4 * easeOut(kk), 0, kk * al, () => {
        ctx.font = `${size}px ${BOLD}`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        shadow(ctx, size * 0.1, size * 0.04, 'rgba(0,0,0,.7)')
        ctx.fillStyle = j === 1 ? RED : '#fff'
        ctx.fillText(line, 0, 0)
      })
    })
    ctx.restore()
    ctx.save()
    ctx.globalAlpha = al * k
    const tag = w * 0.027
    ctx.font = `600 ${tag}px ${MONO}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = RED
    if (Math.floor(f.lt * 2.5) % 2 === 0) {
      ctx.beginPath()
      ctx.arc(w * 0.07, h * 0.93, tag * 0.2, 0, Math.PI * 2)
      ctx.fill()
    } else {
      ctx.globalAlpha = al * k * 0.35
      ctx.beginPath()
      ctx.arc(w * 0.07, h * 0.93, tag * 0.2, 0, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = al * k
    }
    ctx.fillText('REC · CONFLANS', w * 0.07 + tag * 0.7, h * 0.93)
    ctx.restore()
  })
}

// --- Panneau LED : le texte est converti en grille de points (11 rangées par ligne). ---

interface LedMatrix {
  cols: number
  rows: number
  lit: Uint8Array
  noise: Float32Array
}

const ledCache = new Map<string, LedMatrix>()
let ledPanel: CanvasRenderingContext2D | null = null
let ledGlow: CanvasRenderingContext2D | null = null

function sizedContext(
  current: CanvasRenderingContext2D | null,
  width: number,
  height: number,
): CanvasRenderingContext2D {
  const ctx = current ?? document.createElement('canvas').getContext('2d')
  if (!ctx) throw new Error('Canvas 2D indisponible')
  if (ctx.canvas.width !== width || ctx.canvas.height !== height) {
    ctx.canvas.width = width
    ctx.canvas.height = height
  } else {
    ctx.clearRect(0, 0, width, height)
  }
  return ctx
}

function ledMatrix(lines: string[]): LedMatrix {
  const key = lines.join('|')
  const hit = ledCache.get(key)
  if (hit) return hit
  const fontReady = document.fonts?.check('40px MontageBold') ?? true
  const glyphs = lines.map((line) => {
    const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    if (!probe) throw new Error('Canvas 2D indisponible')
    probe.font = `40px ${BOLD}`
    const width = Math.ceil(probe.measureText(line).width) + 8
    probe.canvas.width = width
    probe.canvas.height = 56
    probe.font = `40px ${BOLD}`
    probe.textBaseline = 'middle'
    probe.fillStyle = '#fff'
    probe.fillText(line, 4, 29)
    const { data } = probe.getImageData(0, 0, width, 56)
    let x0 = width
    let x1 = -1
    let y0 = 56
    let y1 = -1
    for (let y = 0; y < 56; y++) {
      for (let x = 0; x < width; x++) {
        if ((data[(y * width + x) * 4 + 3] ?? 0) > 20) {
          x0 = Math.min(x0, x)
          x1 = Math.max(x1, x)
          y0 = Math.min(y0, y)
          y1 = Math.max(y1, y)
        }
      }
    }
    if (x1 < x0) return { cols: 1, bits: new Uint8Array(11) }
    const bw = x1 - x0 + 1
    const bh = y1 - y0 + 1
    const rows = 11
    const cols = Math.max(1, Math.round((bw / bh) * rows))
    const small = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    if (!small) throw new Error('Canvas 2D indisponible')
    small.canvas.width = cols
    small.canvas.height = rows
    small.imageSmoothingQuality = 'high'
    small.drawImage(probe.canvas, x0, y0, bw, bh, 0, 0, cols, rows)
    const px = small.getImageData(0, 0, cols, rows).data
    const bits = new Uint8Array(cols * rows)
    for (let i = 0; i < bits.length; i++) bits[i] = (px[i * 4 + 3] ?? 0) / 255 > 0.42 ? 1 : 0
    return { cols, bits }
  })
  const cols = Math.max(...glyphs.map((g) => g.cols)) + 2
  const rows = lines.length * 12 - 1
  const lit = new Uint8Array(cols * rows)
  glyphs.forEach((g, i) => {
    const offset = Math.floor((cols - g.cols) / 2)
    for (let r = 0; r < 11; r++) {
      for (let c = 0; c < g.cols; c++) lit[(i * 12 + r) * cols + offset + c] = g.bits[r * g.cols + c] ?? 0
    }
  })
  const noise = new Float32Array(cols * rows)
  for (let i = 0; i < noise.length; i++) noise[i] = rnd(i, 3)
  const matrix = { cols, rows, lit, noise }
  if (fontReady) ledCache.set(key, matrix)
  return matrix
}

/** Les lumières baissent, un panneau LED orange s'écrit derrière toi. */
function drawLedSign(f: FxFrame) {
  const { ctx, w, h, head } = f
  const lines = splitLines((f.text || 'OUVERT|7J/7').toUpperCase()).slice(0, 3)
  if (!lines.length) return
  const m = ledMatrix(lines)
  const k = clamp(f.lt / 0.2) * fadeOut(f, 0.2)
  const cell = Math.max(2, Math.floor(Math.min((w * 0.96) / m.cols, (h * 0.3) / (lines.length * 12))))
  const pw = m.cols * cell
  const ph = m.rows * cell
  const x0 = Math.round(w / 2 - pw / 2)
  const y0 = Math.round(Math.max(h * 0.03, head.y - head.w * 0.75 - ph))
  const sweep = clamp((f.lt - 0.15) / 0.75) * (m.cols + 4)
  f.behind(() => {
    // Pièce plongée dans le noir, un peu moins autour de toi.
    ctx.save()
    ctx.translate(head.x, head.y + h * 0.25)
    ctx.scale(1, (h * 0.55) / (w * 0.6))
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.6)
    g.addColorStop(0, `rgba(0,0,0,${0.54 * k})`)
    g.addColorStop(1, `rgba(0,0,0,${0.84 * k})`)
    ctx.fillStyle = g
    ctx.fillRect(-w * 3, -h * 3, w * 6, h * 6)
    ctx.restore()
    // Points du panneau.
    ledPanel = sizedContext(ledPanel, pw, ph)
    const p = ledPanel
    p.fillStyle = '#ff9230'
    for (let r = 0; r < m.rows; r++) {
      for (let c = 0; c < m.cols; c++) {
        const i = r * m.cols + c
        const on = (m.lit[i] ?? 0) * clamp((sweep - c) / 3)
        const flick = 0.82 + 0.18 * Math.sin((m.noise[i] ?? 0) * 50 + f.lt * 30)
        p.globalAlpha = Math.max(on * flick, 0.09)
        p.beginPath()
        p.arc(c * cell + cell / 2, r * cell + cell / 2, cell * 0.36, 0, Math.PI * 2)
        p.fill()
      }
    }
    p.globalAlpha = 1
    const gw = Math.max(2, Math.ceil(pw / 6))
    const gh = Math.max(2, Math.ceil(ph / 6))
    ledGlow = sizedContext(ledGlow, gw, gh)
    ledGlow.drawImage(p.canvas, 0, 0, gw, gh)
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = k
    ctx.drawImage(p.canvas, x0, y0)
    ctx.globalAlpha = k * 0.9
    ctx.drawImage(ledGlow.canvas, x0 - cell, y0 - cell, pw + cell * 2, ph + cell * 2)
    ctx.drawImage(ledGlow.canvas, x0 - cell * 3, y0 - cell * 3, pw + cell * 6, ph + cell * 6)
    ctx.restore()
  })
}

/** Carte « réglages » façon iPhone dont les interrupteurs passent au vert, derrière ta tête. */
function drawAppleToggles(f: FxFrame) {
  const { ctx, w, h, head } = f
  const rows = splitLines(f.text || 'Une seule vidéo|Des effets en un clic|Zéro appli de montage').slice(0, 5)
  const cw = w * 0.72
  const rh = w * 0.125
  const ch = rh * rows.length
  const tw = w * 0.135
  const th = w * 0.08
  const q = easeBack(f.lt / 0.38)
  const al = fadeOut(f) * clamp(f.lt / 0.1)
  const cy = Math.max(h * 0.08 + ch / 2, head.y - head.w * 0.87 - ch / 2)
  f.behind(() => {
    place(f, w / 2, cy + (1 - q) * w * 0.04, 0.6 + 0.4 * q, 0, al, () => {
      shadow(ctx, w * 0.03, w * 0.012, 'rgba(0,0,0,.4)')
      box(ctx, -cw / 2, -ch / 2, cw, ch, w * 0.055, 'rgba(255,255,255,.98)')
      noShadow(ctx)
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      const textMax = cw - w * 0.1 - tw - w * 0.03
      rows.forEach((row, i) => {
        const top = -ch / 2 + i * rh
        const mid = top + rh / 2
        if (i) {
          ctx.fillStyle = '#dedee2'
          ctx.fillRect(-cw / 2 + w * 0.05, top, cw - w * 0.05, Math.max(2, w / 900))
        }
        ctx.font = `400 ${w * 0.05}px ${UI}`
        ctx.fillStyle = INK
        ctx.fillText(row, -cw / 2 + w * 0.05, mid, textMax)
        const u = easeOut((f.lt - (0.45 + 0.34 * i)) / 0.2)
        const x = cw / 2 - w * 0.05 - tw
        const track = `rgb(${Math.round(233 - 181 * u)},${Math.round(233 - 34 * u)},${Math.round(235 - 146 * u)})`
        box(ctx, x, mid - th / 2, tw, th, th / 2, track)
        const kr = th / 2 - w * 0.006
        const kx = x + th / 2 + (tw - th) * u
        ctx.fillStyle = 'rgba(0,0,0,.16)'
        ctx.beginPath()
        ctx.arc(kx, mid + w * 0.003, kr, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#fff'
        ctx.beginPath()
        ctx.arc(kx, mid, kr, 0, Math.PI * 2)
        ctx.fill()
      })
    })
  })
}

/** Liste de tâches de verre sous le menton : chaque étape tourne puis passe au vert. */
function drawChecklist(f: FxFrame) {
  const { ctx, w, h, head } = f
  const rows = splitLines(
    f.text ||
      'Visage trouvé::chaque image|Détourage::IA|Texte derrière toi::profondeur|Couleurs réglées::chaud|Export prêt::1080p',
  )
    .slice(0, 6)
    .map((line) => {
      const [name = '', meta = ''] = line.split('::')
      return { name: name.trim(), meta: meta.trim() }
    })
  const n = rows.length
  const u = w / 1080
  const cw = w * 0.9
  const rh = 104 * u
  const hh = 120 * u
  const chh = hh + rh * n + 26 * u
  const y0 = Math.min(Math.max(head.y + head.w * 1.35, h * 0.42), h * 0.93 - chh)
  const cy = y0 + chh / 2 + (1 - easeOut(f.lt / 0.35)) * h * 0.12
  const span = Math.max(0.4, f.d - 0.55)
  const doneAt = rows.map((_, i) => 0.3 + (span * (i + 1)) / n)
  const al = fadeOut(f) * clamp(f.lt / 0.12)
  const orange = '#d97757'
  f.offFace(() => {
    // Verre dépoli : l'image floutée visible à travers la carte.
    ctx.save()
    ctx.globalAlpha = al
    rr(ctx, w / 2 - cw / 2, cy - chh / 2, cw, chh, 40 * u)
    ctx.clip()
    ctx.drawImage(blurred(f, 0.35), 0, 0, w, h)
    ctx.restore()
    place(f, w / 2, cy, 1, 0, al, () => {
      const left = -cw / 2
      const top = -chh / 2
      ctx.save()
      shadow(ctx, 40 * u, 16 * u, 'rgba(0,0,0,.45)')
      box(ctx, left, top, cw, chh, 40 * u, 'rgba(14,13,16,.55)')
      noShadow(ctx)
      ctx.restore()
      rr(ctx, left, top, cw, chh, 40 * u)
      ctx.strokeStyle = 'rgba(255,255,255,.12)'
      ctx.lineWidth = 2 * u
      ctx.stroke()
      // Étincelle Claude.
      const sx = left + 44 * u
      const sy = top + hh / 2
      ctx.strokeStyle = orange
      ctx.lineCap = 'round'
      for (let a = 0; a < 4; a++) {
        const ang = (a * Math.PI) / 2 + Math.PI / 4
        for (const [spin, lw] of [[0, 7], [Math.PI / 4, 5]] as const) {
          ctx.lineWidth = lw * u
          ctx.beginPath()
          ctx.moveTo(sx, sy)
          ctx.lineTo(sx + 18 * u * Math.cos(ang + spin), sy + 18 * u * Math.sin(ang + spin))
          ctx.stroke()
        }
      }
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      ctx.fillStyle = '#fff'
      ctx.font = `700 ${42 * u}px ${UI}`
      ctx.fillText('Claude monte ta vidéo', left + 80 * u, top + hh / 2, cw - 260 * u)
      const nd = doneAt.filter((t) => f.lt >= t).length
      ctx.textAlign = 'right'
      ctx.fillStyle = '#aaaab0'
      ctx.font = `500 ${28 * u}px ${UI}`
      ctx.fillText(`${nd} sur ${n}`, left + cw - 36 * u, top + hh / 2)
      ctx.fillStyle = 'rgba(255,255,255,.12)'
      ctx.fillRect(left + 30 * u, top + hh, cw - 60 * u, Math.max(1, 2 * u))
      rows.forEach((row, i) => {
        const y = top + hh + 13 * u + rh * i + rh / 2
        const x = left + 56 * u
        const r = 24 * u
        const start = i ? (doneAt[i - 1] ?? 0.3) : 0.3
        const done = f.lt >= (doneAt[i] ?? 0)
        let nameColor = 'rgba(255,255,255,.43)'
        let metaColor = 'rgba(170,170,176,.35)'
        if (done) {
          const q = easeBack((f.lt - (doneAt[i] ?? 0)) / 0.25)
          const rad = r * (0.6 + 0.4 * q)
          ctx.fillStyle = '#34c759'
          ctx.beginPath()
          ctx.arc(x, y, rad, 0, Math.PI * 2)
          ctx.fill()
          tickMark(ctx, x - rad * 0.5, y - rad * 0.45, rad, 5 * u)
          nameColor = '#fff'
          metaColor = '#34c759'
        } else if (f.lt >= start) {
          const a0 = ((f.lt * 540) % 360) * (Math.PI / 180)
          ctx.lineWidth = 5 * u
          ctx.strokeStyle = 'rgba(255,255,255,.2)'
          ctx.beginPath()
          ctx.arc(x, y, r, 0, Math.PI * 2)
          ctx.stroke()
          ctx.strokeStyle = orange
          ctx.beginPath()
          ctx.arc(x, y, r, a0, a0 + 1.75)
          ctx.stroke()
          nameColor = '#fff'
          metaColor = '#aaaab0'
        } else {
          ctx.lineWidth = 4 * u
          ctx.strokeStyle = 'rgba(255,255,255,.24)'
          ctx.beginPath()
          ctx.arc(x, y, r, 0, Math.PI * 2)
          ctx.stroke()
        }
        ctx.textAlign = 'right'
        ctx.font = `500 ${28 * u}px ${MONO}`
        ctx.fillStyle = metaColor
        const metaW = ctx.measureText(row.meta).width
        ctx.fillText(row.meta, left + cw - 36 * u, y)
        ctx.textAlign = 'left'
        ctx.font = `700 ${40 * u}px ${UI}`
        ctx.fillStyle = nameColor
        ctx.fillText(row.name, x + 48 * u, y, cw - 56 * u - 48 * u - 36 * u - metaW - 24 * u)
      })
    })
  })
}

/** Un crayon rouge écrit un mot derrière toi, le souligne, puis s'envole. */
function drawCrayonWrite(f: FxFrame) {
  const { ctx, w, h, head } = f
  const text = f.text || 'Fait main'
  const al = fadeOut(f)
  const size = fitSize(ctx, [text], MARKER, w * 0.82, w * 0.17)
  ctx.font = `${size}px ${MARKER}`
  const tw = ctx.measureText(text).width
  const cy = Math.max(h * 0.12 + size / 2, head.y - head.w * 1.75)
  const x0 = w / 2 - tw / 2
  const p = easeInOut((f.lt - 0.05) / 0.8)
  const written = tw * p
  const crayon = '#c82838'
  f.behind(() => {
    ctx.save()
    ctx.globalAlpha = al
    if (written > 2) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(x0 - size * 0.2, 0, written + size * 0.2, h)
      ctx.clip()
      ctx.font = `${size}px ${MARKER}`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      shadow(ctx, size * 0.05, size * 0.03, 'rgba(0,0,0,.4)')
      ctx.fillStyle = crayon
      ctx.fillText(text, x0, cy)
      ctx.restore()
    }
    if (f.lt > 0.9) {
      const yy = cy + size * 0.55
      const pts: [number, number][] = []
      for (let i = 0; i < 40; i++) {
        const t = i / 39
        pts.push([x0 + tw * (0.06 + 0.88 * t), yy - t * w * 0.006 + Math.sin(t * 23) * w * 0.002])
      }
      ctx.strokeStyle = crayon
      ctx.lineWidth = Math.max(5, w / 95)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      handPath(ctx, pts, easeOut((f.lt - 0.9) / 0.25))
    }
    ctx.restore()
  })
  const away = easeInOut((f.lt - 1.1) / 0.3)
  if (away >= 1) return
  const len = w * 0.22
  const thick = len * 0.2
  const tx = x0 + written + away * w * 0.6
  const ty = cy + size * 0.32 + Math.sin(f.lt * 30) * size * 0.12 + away * h * 0.2
  f.offFace(() => {
    place(f, tx, ty, 1, -38, al, () => {
      shadow(ctx, w * 0.01, w * 0.005, 'rgba(0,0,0,.4)')
      ctx.fillStyle = '#e03a44'
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(thick, -thick / 2)
      ctx.lineTo(thick, thick / 2)
      ctx.closePath()
      ctx.fill()
      rr(ctx, thick * 0.9, -thick / 2, len, thick, thick / 5)
      ctx.fill()
      noShadow(ctx)
      ctx.fillStyle = '#a81728'
      for (const bx of [thick * 1.5, len + thick * 0.4]) ctx.fillRect(bx, -thick / 2, thick * 0.35, thick)
    })
  })
}

/** Boîte de sélection bleue autour d'un chiffre qu'un curseur agrandit à la souris. */
function drawSelectResize(f: FxFrame) {
  const { ctx, w, h, head } = f
  const text = f.text || '×2'
  const al = fadeOut(f) * clamp(f.lt / 0.08)
  const p = easeInOut((f.lt - 0.25) / 0.7)
  const max = fitSize(ctx, [text], SERIF, w * 0.86, w * 0.22)
  const size = Math.round(max * (0.55 + 0.45 * p))
  ctx.font = `${size}px ${SERIF}`
  const bw = ctx.measureText(text).width + w * 0.03
  const bh = size * 1.1
  const cx = w / 2
  const cy = Math.max(h * 0.12 + bh / 2, head.y - head.w * 1.75)
  const x0 = cx - bw / 2
  const y0 = cy - bh / 2
  const blue = '#0a84ff'
  f.behind(() => {
    ctx.save()
    ctx.globalAlpha = al
    ctx.fillStyle = `rgba(10,132,255,${0.51 * (1 - 0.7 * clamp((f.lt - 0.9) / 0.3))})`
    ctx.fillRect(x0, y0, bw, bh)
    ctx.strokeStyle = blue
    ctx.lineWidth = Math.max(2, w / 360)
    ctx.setLineDash([w * 0.018, w * 0.018])
    ctx.strokeRect(x0, y0, bw, bh)
    ctx.setLineDash([])
    const hs = w * 0.009
    for (const [qx, qy] of [[x0, y0], [x0 + bw, y0], [x0, y0 + bh], [x0 + bw, y0 + bh]] as const) {
      ctx.fillStyle = '#fff'
      ctx.fillRect(qx - hs, qy - hs, hs * 2, hs * 2)
      ctx.strokeRect(qx - hs, qy - hs, hs * 2, hs * 2)
    }
    ctx.font = `${size}px ${SERIF}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    shadow(ctx, size * 0.06, size * 0.03, 'rgba(0,0,0,.55)')
    ctx.fillStyle = '#fdf6c8'
    ctx.fillText(text, cx, cy + size * 0.03)
    ctx.restore()
  })
  f.offFace(() => {
    const s = w * 0.045
    ctx.save()
    ctx.globalAlpha = al
    ctx.translate(x0 + bw + s * 0.2, y0 + bh + s * 0.2)
    ctx.scale(s / 24, s / 24)
    shadow(ctx, 6, 3, 'rgba(0,0,0,.45)')
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(0, 20)
    ctx.lineTo(5, 15.5)
    ctx.lineTo(8.5, 23)
    ctx.lineTo(11.5, 21.7)
    ctx.lineTo(8, 14.5)
    ctx.lineTo(14.5, 14.5)
    ctx.closePath()
    ctx.fillStyle = '#fff'
    ctx.fill()
    noShadow(ctx)
    ctx.strokeStyle = '#000'
    ctx.lineWidth = 1.6
    ctx.stroke()
    ctx.restore()
  })
}

/** Un ticket de caisse sort d'une fente en haut de l'image et se remplit au-dessus de ta tête. */
function drawBill(f: FxFrame) {
  const { ctx, w, h, head } = f
  const lines = splitLines(
    f.text || 'COMMANDE N°1021|1x vidéo verticale|0 appli de montage|TOTAL : 1 clic',
  ).slice(0, 8)
  const pw = w * 0.56
  const lh = pw * 0.1
  const pad = pw * 0.08
  const recH = pad * 2 + lh * (lines.length + 1)
  const slotY = h * 0.075
  const maxH = Math.max(80, head.y - head.w * 1.3 - slotY)
  const s = Math.min(1, maxH / recH)
  const L = recH * easeInOut(f.lt / (f.d * 0.75))
  const al = fadeOut(f, 0.25)
  const z = 14
  f.behind(() => {
    ctx.save()
    ctx.globalAlpha = al
    if (L > 2) {
      ctx.translate(w / 2 - (pw * s) / 2, slotY - 10 * s)
      ctx.scale(s, s)
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(pw, 0)
      ctx.lineTo(pw, L)
      for (let x = pw; x > 0; x -= 2 * z) {
        ctx.lineTo(x - z, L + z)
        ctx.lineTo(x - 2 * z, L)
      }
      ctx.closePath()
      shadow(ctx, 10, 6, 'rgba(0,0,0,.35)')
      ctx.fillStyle = CREAM
      ctx.fill()
      noShadow(ctx)
      ctx.clip()
      ctx.fillStyle = INK
      ctx.textAlign = 'left'
      ctx.textBaseline = 'top'
      ctx.font = `600 ${lh * 0.62}px ${MONO}`
      lines.forEach((line, i) => {
        const last = i === lines.length - 1
        const y = pad + lh * i + (last ? lh : 0)
        if (last) {
          ctx.fillStyle = 'rgba(23,23,27,.55)'
          for (let x = pad; x < pw - pad; x += 14) ctx.fillRect(x, y - lh * 0.45, 7, 2)
          ctx.fillStyle = INK
        }
        ctx.fillText(line, pad, y, pw - pad * 2)
      })
    }
    ctx.restore()
    ctx.save()
    ctx.globalAlpha = al * clamp(f.lt / 0.15)
    const sw = w * 0.62
    const sh = h * 0.03
    shadow(ctx, 10, 6, 'rgba(0,0,0,.55)')
    rr(ctx, w / 2 - sw / 2, slotY - sh / 2, sw, sh, sh / 2)
    ctx.fillStyle = '#1e1e22'
    ctx.fill()
    noShadow(ctx)
    ctx.strokeStyle = '#5a5a60'
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.restore()
  })
}

/** Une pluie de touches de clavier tombe derrière toi. */
function drawShortcutRain(f: FxFrame) {
  const { ctx, w, h } = f
  const keys = splitLines(f.text || 'cmd|/|C|V|Z|esc|tab|shift|enter|opt')
  if (!keys.length) return
  const ks = w * 0.1
  const al = fadeOut(f)
  f.behind(() => {
    ctx.font = `700 ${ks * 0.36}px ${MONO}`
    for (let i = 0; i < 26; i++) {
      const t0 = rnd(i, 99) * Math.max(0.1, f.d - 0.8)
      if (f.lt < t0) continue
      const v = 0.45 + 0.4 * rnd(i, 7)
      const key = keys[i % keys.length] ?? ''
      const kw = Math.max(ks, ctx.measureText(key).width + ks * 0.5)
      const y = -ks + (f.lt - t0) * v * h
      if (y > h + ks) continue
      const spin = (rnd(i, 3) * 2 - 1) * 25 + (rnd(i, 5) * 2 - 1) * 60 * (f.lt - t0)
      place(f, w * (0.04 + 0.92 * rnd(i, 0)), y, 0.75 + 0.35 * v, spin, al, () => {
        shadow(ctx, ks * 0.12, ks * 0.07, 'rgba(0,0,0,.4)')
        box(ctx, -kw / 2, -ks / 2, kw, ks, ks * 0.18, '#bebec6')
        noShadow(ctx)
        box(ctx, -kw / 2 + 4, -ks / 2 + 3, kw - 8, ks - 14, ks * 0.16, '#f6f6f8')
        ctx.font = `700 ${ks * 0.36}px ${MONO}`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = INK
        ctx.fillText(key, 0, -ks * 0.06)
      })
    }
  })
}

// ---------- troisième lot d'effets ----------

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

/** « 1,2K » → 1.2, « K », 1 décimale. La virgule est une virgule décimale. */
function numParts(s: string): { n: number; suffix: string; dp: number } {
  const m = /^\s*([\d.,]*\d)\s*(.*)$/.exec(s)
  if (!m) return { n: 0, suffix: s.trim(), dp: 0 }
  const raw = (m[1] ?? '0').replace(',', '.')
  const dot = raw.indexOf('.')
  return { n: parseFloat(raw) || 0, suffix: m[2] ?? '', dp: dot < 0 ? 0 : raw.length - dot - 1 }
}

const fmtNum = (n: number, dp: number, suffix: string): string => `${n.toFixed(dp).replace('.', ',')}${suffix}`

/**
 * Panneau de verre liquide centré sur l'origine du repère courant : l'image floutée se voit à travers,
 * avec un reflet sur le bord, éclairé en haut à gauche.
 */
function glassHere(
  f: FxFrame,
  blur: CanvasImageSource,
  pw: number,
  ph: number,
  r: number,
  dark = 0.14,
): void {
  const { ctx, w, h } = f
  const u = w / 1080
  const local = ctx.getTransform()
  ctx.save()
  rr(ctx, -pw / 2, -ph / 2, pw, ph, r)
  ctx.clip()
  ctx.resetTransform()
  ctx.drawImage(blur, 0, 0, w, h)
  ctx.setTransform(local)
  ctx.fillStyle = `rgba(0,0,0,${dark})`
  ctx.fillRect(-pw / 2, -ph / 2, pw, ph)
  const g = ctx.createLinearGradient(0, -ph / 2, 0, ph / 2)
  g.addColorStop(0, 'rgba(255,255,255,0.22)')
  g.addColorStop(0.5, 'rgba(255,255,255,0.05)')
  g.addColorStop(1, 'rgba(255,255,255,0.12)')
  ctx.fillStyle = g
  ctx.fillRect(-pw / 2, -ph / 2, pw, ph)
  ctx.restore()
  rr(ctx, -pw / 2, -ph / 2, pw, ph, r)
  const rim = ctx.createLinearGradient(-pw / 2, -ph / 2, pw / 2, ph / 2)
  rim.addColorStop(0, 'rgba(255,255,255,0.9)')
  rim.addColorStop(0.45, 'rgba(255,255,255,0.14)')
  rim.addColorStop(1, 'rgba(255,255,255,0.42)')
  ctx.strokeStyle = rim
  ctx.lineWidth = 2.4 * u
  ctx.stroke()
}

/** Pastille ronde découpée dans ton propre visage (prise sur l'image en cours). */
function faceChip(f: FxFrame, cx: number, cy: number, size: number): void {
  const { ctx, head } = f
  const r = head.w * 0.9
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, size / 2, 0, Math.PI * 2)
  ctx.clip()
  ctx.drawImage(ctx.canvas, head.x - r, head.y - r * 1.05, r * 2, r * 2, cx - size / 2, cy - size / 2, size, size)
  ctx.restore()
}

/** Curseur de souris dont la pointe est en (x, y). */
function drawCursor(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  const pts: [number, number][] = [
    [0, 0],
    [0, s * 1.12],
    [s * 0.3, s * 0.87],
    [s * 0.5, s * 1.33],
    [s * 0.66, s * 1.26],
    [s * 0.46, s * 0.8],
    [s * 0.82, s * 0.8],
  ]
  ctx.save()
  ctx.translate(x, y)
  ctx.beginPath()
  pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)))
  ctx.closePath()
  shadow(ctx, 6, 3, 'rgba(0,0,0,.45)')
  ctx.fillStyle = '#fff'
  ctx.fill()
  noShadow(ctx)
  ctx.lineWidth = Math.max(2, s / 14)
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#000'
  ctx.stroke()
  ctx.restore()
}

/** Vignettes numérotées qui s'ouvrent en arc au-dessus de ta tête. */
function drawLineup(f: FxFrame) {
  const { ctx, w, head } = f
  const names = splitLines(f.text || "Le café|Le menu|Les promos|Les avis|L'équipe|Les horaires|Le plan").slice(0, 10)
  const n = names.length
  if (!n) return
  const u = w / 1080
  const tw = w * 0.105
  const th = tw * 1.25
  const outer = Math.ceil(n / 2 + 0.5)
  const cx = (w / 2) * 0.6 + head.x * 0.4
  const cy = head.y + head.w * 0.3
  const slots: { x: number; y: number; r: number }[] = []
  const rows: [number, number][] = [
    [outer, w * 0.47],
    [n - outer, w * 0.33],
  ]
  for (const [count, radius] of rows) {
    for (let k = 0; k < count; k++) {
      const a = Math.PI * (0.94 - (0.88 * k) / Math.max(1, count - 1))
      slots.push({
        x: cx + radius * Math.cos(a),
        y: cy - radius * Math.sin(a) * 1.05,
        r: (((a - Math.PI / 2) * 180) / Math.PI) * 0.3,
      })
    }
  }
  const out = fadeOut(f)
  f.behind(() => {
    names.forEach((name, i) => {
      const slot = slots[i]
      const t0 = 0.035 * i
      if (!slot || f.lt < t0) return
      const k = easeBack((f.lt - t0) / 0.3)
      place(f, slot.x, slot.y + (1 - k) * 40 * u, 0.5 + 0.5 * k, slot.r, clamp((f.lt - t0) / 0.1) * out, () => {
        shadow(ctx, 8 * u, 5 * u, 'rgba(0,0,0,.35)')
        box(ctx, -tw / 2, -th / 2, tw, th, tw * 0.16, 'rgba(24,24,28,.9)')
        noShadow(ctx)
        rr(ctx, -tw / 2, -th / 2, tw, th, tw * 0.16)
        ctx.strokeStyle = 'rgba(255,255,255,.24)'
        ctx.lineWidth = 2 * u
        ctx.stroke()
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = CREAM
        ctx.font = `${tw * 0.42}px ${SERIF}`
        ctx.fillText(String(i + 1).padStart(2, '0'), 0, -th / 2 + tw * 0.32)
        const words = name.split(' ')
        const half = Math.max(1, Math.floor(words.length / 2))
        const lines =
          name.length > 10 && words.length > 1 ? [words.slice(0, half).join(' '), words.slice(half).join(' ')] : [name]
        ctx.font = `600 ${tw * 0.15}px ${UI}`
        ctx.fillStyle = 'rgba(255,255,255,.92)'
        lines.forEach((line, j) => ctx.fillText(line, 0, -th / 2 + tw * (0.78 + 0.19 * j), tw * 0.9))
      })
    })
  })
}

/** L'image se fige, une flèche tracée au feutre montre ton visage. */
function drawPausePoint(f: FxFrame) {
  const { ctx, w, h, head } = f
  const u = w / 1080
  const al = fadeOut(f)
  grade(f, [['saturation', '#808080', 0.1]])
  f.offFace(() => {
    ctx.save()
    ctx.globalAlpha = clamp(f.lt / 0.15) * al
    box(ctx, w * 0.05, h * 0.06, w * 0.1, w * 0.1, 16 * u, 'rgba(0,0,0,.6)')
    ctx.fillStyle = 'rgba(255,255,255,.92)'
    for (const bx of [0.075, 0.11]) ctx.fillRect(w * bx, h * 0.06 + w * 0.025, w * 0.017, w * 0.05)
    ctx.restore()
    const label = f.text || 'regarde ici'
    const tx = w * 0.72
    const ty = Math.max(h * 0.1, head.y - head.w * 2.2)
    const pts = arrowPts(tx - w * 0.05, ty + w * 0.06, head.x + head.w * 0.75, head.y - head.w * 0.35, 0.3)
    const k = easeOut((f.lt - 0.15) / 0.4)
    ctx.save()
    ctx.globalAlpha = al
    ctx.strokeStyle = YELLOW
    ctx.lineWidth = Math.max(6, w / 140)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    shadow(ctx, 6 * u, 2 * u, 'rgba(0,0,0,.5)')
    handPath(ctx, pts, k)
    if (k >= 0.99) arrowHead(ctx, pts, w * 0.04)
    ctx.restore()
    const size = fitSize(ctx, [label], MARKER, w * 0.5, w * 0.07)
    place(f, tx, ty - size * 0.3, 0.7 + 0.3 * easeBack(f.lt / 0.3), -6, clamp(f.lt / 0.1) * al, () => {
      ctx.font = `${size}px ${MARKER}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      shadow(ctx, 6 * u, 2 * u, 'rgba(0,0,0,.6)')
      ctx.fillStyle = YELLOW
      ctx.fillText(label, 0, 0)
    })
  })
}

/** Un bandeau clair descend du haut, pousse l'image vers le bas et surligne un mot. */
function drawSplitHeadline(f: FxFrame) {
  const { ctx, w, h } = f
  const u = w / 1080
  const raw = splitLines(f.text || 'Une vidéo|*montée*|en un clic.|monté avec Claude ↗')
  const lines = raw.slice(0, 3)
  const pill = raw[3] ?? ''
  const k = easeOut(f.lt / 0.38) * clamp((f.d - f.lt) / 0.25)
  if (k <= 0.001) return
  const ch = h * 0.36
  const dy = ch * 0.72 * k
  const top = ch * k
  const ink = '#141416'
  // L'image glisse vers le bas ; le haut est recouvert par le bandeau.
  const tmp = f.scratch(w, h)
  tmp.drawImage(ctx.canvas, 0, 0)
  ctx.drawImage(tmp.canvas, 0, dy)
  ctx.fillStyle = '#f4f2ec'
  ctx.fillRect(0, top - ch, w, ch)
  ctx.fillStyle = GREEN
  const strip = Math.max(5, w / 180)
  ctx.fillRect(0, top - strip, w, strip)
  const plain = lines.map((l) => l.replace(/\*/g, ''))
  const size = fitSize(ctx, plain, UI, w * 0.84, w * 0.135, '800')
  const x0 = w * 0.07
  const y0 = top - ch + ch * 0.13
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  lines.forEach((line, j) => {
    const kj = clamp((f.lt - 0.12 - 0.08 * j) / 0.18)
    if (kj <= 0) return
    const y = y0 + j * size * 1.04 + (1 - easeOut(kj)) * size * 0.35
    ctx.save()
    ctx.globalAlpha = kj
    ctx.font = `800 ${size}px ${UI}`
    let x = x0
    for (const word of line.split(' ')) {
      const marked = word.startsWith('*') && word.endsWith('*') && word.length > 2
      const bare = marked ? word.slice(1, -1) : word
      const tail = bare.endsWith('.') ? '.' : ''
      const core = tail ? bare.slice(0, -1) : bare
      const wl = ctx.measureText(core).width
      let pad = 0
      if (marked) {
        pad = size * 0.12
        const hk = easeOut((f.lt - 0.42) / 0.22)
        if (hk > 0) {
          box(ctx, x - pad, y + size * 0.02, (wl + 2 * pad) * hk, size * 1.08, size * 0.16, GREEN)
        }
        ctx.fillStyle = hk > 0.55 ? '#fff' : ink
      } else {
        ctx.fillStyle = ink
      }
      ctx.fillText(core, x, y + size * 0.86)
      x += wl
      if (tail) {
        ctx.fillStyle = GREEN
        ctx.fillText(tail, x, y + size * 0.86)
        x += ctx.measureText(tail).width
      }
      x += ctx.measureText(' ').width + (marked ? size * 0.12 : 0)
    }
    ctx.restore()
  })
  if (pill) {
    const ps = w * 0.034
    ctx.font = `800 ${ps}px ${UI}`
    const ph = ps * 1.75
    const pw = ctx.measureText(pill).width + ph * 0.9
    const pk = easeBack((f.lt - 0.62) / 0.3)
    place(f, w * 0.93 - pw / 2, top + ph * 0.95, 0.6 + 0.4 * pk, 0, clamp((f.lt - 0.62) / 0.1) * k, () => {
      shadow(ctx, 10 * u, 4 * u, 'rgba(0,0,0,.3)')
      box(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2, GREEN)
      noShadow(ctx)
      ctx.font = `800 ${ps}px ${UI}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#fff'
      ctx.fillText(pill, 0, ps * 0.04)
    })
  }
}

/** Fond lavande, mot géant derrière toi, carte de profil qu'on vient suivre. */
function drawPastelWord(f: FxFrame) {
  const { ctx, w, h, head } = f
  const u = w / 1080
  const [word = 'NOUVEAU', name = 'Chez Marie', handle = '@chezmarie'] = splitLines(
    f.text || 'NOUVEAU|Chez Marie|@chezmarie',
  )
  const al = fadeOut(f)
  f.behind(() => {
    ctx.save()
    ctx.globalAlpha = clamp(f.lt / 0.2) * al
    const g = ctx.createLinearGradient(0, 0, w * 0.2, h)
    g.addColorStop(0, '#b3abf7')
    g.addColorStop(1, '#ede6ff')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
    ctx.restore()
    const text = word.toUpperCase()
    const size = fitSize(ctx, [text], BOLD, w * 0.96, w * 0.5)
    const dk = easeOut(f.lt / 0.45)
    ctx.save()
    ctx.globalAlpha = al * clamp(f.lt / 0.15)
    ctx.font = `${size}px ${BOLD}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    shadow(ctx, 24 * u, 12 * u, 'rgba(70,50,140,.3)')
    ctx.fillStyle = '#fff'
    ctx.fillText(text, w / 2, Math.max(size * 0.45, head.y - head.w * 1.2) - (1 - dk) * h * 0.06)
    ctx.restore()
  })
  f.offFace(() => {
    const cw = w * 0.86
    const chh = w * 0.15
    const cy = h * 0.865 + (1 - easeOut((f.lt - 0.15) / 0.35)) * h * 0.2
    const alc = al * clamp((f.lt - 0.15) / 0.12)
    const at = f.d * 0.6
    const on = f.lt >= at
    const squeeze = on ? 1 - 0.06 * Math.sin(Math.PI * clamp((f.lt - at) / 0.25)) : 1
    place(f, w / 2, cy, squeeze, 0, alc, () => {
      shadow(ctx, 18 * u, 8 * u, 'rgba(60,40,120,.35)')
      box(ctx, -cw / 2, -chh / 2, cw, chh, chh * 0.3, '#fff')
      noShadow(ctx)
      faceChip(f, -cw / 2 + chh * 0.5, 0, chh * 0.64)
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      ctx.fillStyle = '#141416'
      ctx.font = `800 ${chh * 0.22}px ${UI}`
      ctx.fillText(name, -cw / 2 + chh * 0.98, -chh * 0.12, cw * 0.45)
      ctx.fillStyle = '#8c8c96'
      ctx.font = `500 ${chh * 0.15}px ${UI}`
      ctx.fillText(handle, -cw / 2 + chh * 0.98, chh * 0.16, cw * 0.4)
      ctx.textAlign = 'right'
      ctx.fillStyle = on ? '#8c8c96' : PURPLE
      ctx.font = `800 ${chh * 0.2}px ${UI}`
      ctx.fillText(on ? 'Suivi' : 'Suivre', cw / 2 - chh * 0.22, 0)
    })
    const ck = easeInOut((f.lt - 0.25) / Math.max(0.2, at - 0.3))
    const tx = w / 2 + cw / 2 - chh * 0.55
    const ty = cy + chh * 0.12
    const sx = w * 1.02
    const sy = h * 1.02
    ctx.save()
    ctx.globalAlpha = al * clamp((f.lt - 0.25) / 0.1)
    const press = on && f.lt - at < 0.15 ? 0.85 : 1
    const px = sx + (tx - sx) * ck
    const py = sy + (ty - sy) * ck
    ctx.translate(px, py)
    ctx.scale(press, press)
    drawCursor(ctx, 0, 0, w * 0.06)
    ctx.restore()
  })
}

/** Une tier list tombe, ton élément s'envole vers le rang S. */
function drawTierList(f: FxFrame) {
  const { ctx, w, h, head } = f
  const u = w / 1080
  const [title = 'Comment se faire connaître ?', item = 'Ma vidéo', ...others] = splitLines(
    f.text || 'Comment se faire connaître ?|Ma vidéo|les flyers|le bouche-à-oreille|les affiches|attendre',
  )
  const tiers: [string, string][] = [
    ['S', '#ff7f7f'],
    ['A', '#ffbf7f'],
    ['B', '#ffdf7f'],
    ['C', '#bfff7f'],
    ['D', '#7fbfff'],
    ['F', '#bf7fff'],
  ]
  const fill: Record<string, string> = {}
  ;['B', 'C', 'D', 'F'].forEach((label, i) => (fill[label] = others[i] ?? ''))
  const al = fadeOut(f)
  f.behind(() => {
    const size = fitSize(ctx, [title], SERIF, w * 0.88, w * 0.11)
    place(f, w / 2, Math.max(size * 0.6, head.y - head.w * 1.65), 0.9 + 0.1 * easeOut(f.lt / 0.3), 0, al * clamp(f.lt / 0.15), () => {
      ctx.font = `${size}px ${SERIF}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      shadow(ctx, 8 * u, 0, 'rgba(0,0,0,.5)')
      ctx.fillStyle = YELLOW
      ctx.fillText(title, 0, 0, w * 0.92)
    })
  })
  const cw = w * 0.66
  const rh = w * 0.082
  const pad = w * 0.015
  const chh = pad * 2 + rh * 6 + pad * 5
  const top = Math.min(h * 0.95 - chh, Math.max(head.y + head.w * 1.4, h * 0.45))
  const kk = easeBack(f.lt / 0.35)
  const bx = w / 2
  const by = top + chh / 2 + (1 - kk) * h * 0.15
  f.offFace(() => {
    place(f, bx, by, 1, 0, al * clamp(f.lt / 0.12), () => {
      shadow(ctx, 18 * u, 10 * u, 'rgba(0,0,0,.45)')
      box(ctx, -cw / 2, -chh / 2, cw, chh, w * 0.025, 'rgba(22,22,26,.94)')
      noShadow(ctx)
      tiers.forEach(([label, color], i) => {
        const y = -chh / 2 + pad + i * (rh + pad)
        box(ctx, -cw / 2 + pad, y, rh, rh, rh * 0.14, color)
        ctx.fillStyle = INK
        ctx.font = `800 ${rh * 0.5}px ${UI}`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(label, -cw / 2 + pad + rh / 2, y + rh / 2)
        box(ctx, -cw / 2 + pad * 2 + rh, y, cw - pad * 3 - rh, rh, rh * 0.14, '#28282e')
        const text = fill[label]
        if (text) {
          ctx.font = `500 ${rh * 0.3}px ${UI}`
          const tw = ctx.measureText(text).width + rh * 0.4
          box(ctx, -cw / 2 + pad * 3 + rh, y + rh * 0.15, tw, rh * 0.7, rh * 0.12, '#4e4e56')
          ctx.fillStyle = '#e1e1e6'
          ctx.textAlign = 'left'
          ctx.fillText(text, -cw / 2 + pad * 3 + rh + rh * 0.2, y + rh / 2)
        }
      })
    })
    const tileW = rh * 2.6
    const tileH = rh * 0.8
    const sx = w * 0.86
    const sy = head.y + head.w * 0.4
    const ex = bx - cw / 2 + pad * 3 + rh + tileW / 2
    const ey = by - chh / 2 + pad + rh / 2
    const q = easeBack((f.lt - 0.45) / 0.4)
    if (f.lt > 0.4) {
      place(f, sx + (ex - sx) * q, sy + (ey - sy) * q, 1.25 - 0.25 * clamp(q), 18 * (1 - clamp(q)), al, () => {
        shadow(ctx, 8 * u, 4 * u, 'rgba(0,0,0,.4)')
        box(ctx, -tileW / 2, -tileH / 2, tileW, tileH, rh * 0.16, ORANGE)
        noShadow(ctx)
        ctx.fillStyle = '#fff'
        ctx.font = `800 ${rh * 0.36}px ${UI}`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(item, 0, 0, tileW * 0.9)
      })
    }
  })
}

/** Un mur de titres de tes vidéos se monte derrière toi, puis le total s'affiche devant. */
function drawHeadlineWall(f: FxFrame) {
  const { ctx, w, h, head } = f
  const u = w / 1080
  const raw = splitLines(
    f.text ||
      "4,8K::vues sur 7 vidéos|Ouverture exceptionnelle dimanche::1,2K vues|Les nouveautés de la saison::980 vues|Dans les coulisses de l'atelier::840 vues|Le plat du jour en 20 secondes::720 vues|Un café offert pour toute commande::650 vues|On recrute un apprenti::410 vues|Fermé lundi, ouvert mardi::380 vues",
  )
  const [totalLine = '', ...rest] = raw
  const [total = '', totalLabel = ''] = totalLine.split('::')
  const items = rest
    .map((line) => {
      const [title = '', meta = ''] = line.split('::')
      return { title: title.trim(), meta: meta.trim() }
    })
    .filter((it) => it.title)
  if (!items.length) return
  const looks: [string, string][] = [
    ['#ffffff', '#141416'],
    ['#161418', '#ffffff'],
    ['#f6eee2', '#1e1814'],
    ['#ffd60a', '#141416'],
  ]
  const N = 13
  const gap = 0.09
  const al = fadeOut(f)
  const cw = w * 0.5
  f.behind(() => {
    for (let i = 0; i < N; i++) {
      const t0 = i * gap
      if (f.lt < t0) break
      const it = items[i % items.length]
      const look = looks[i % looks.length]
      if (!it || !look) continue
      const [bg, fg] = look
      ctx.font = `700 ${cw * 0.085}px ${UI}`
      const lines = wrapLines(ctx, it.title, cw * 0.84)
      const lh = cw * 0.1
      const chh = cw * 0.1 + lh * lines.length + cw * 0.16
      const x = (0.2 + 0.6 * rnd(i, 1)) * w
      const y = (0.07 + 0.35 * rnd(i, 2)) * h
      const rot = -9 + 18 * rnd(i, 3)
      const kk = easeBack((f.lt - t0) / 0.22)
      place(f, x, y, 0.55 + 0.45 * kk, rot, al * clamp((f.lt - t0) / 0.06), () => {
        shadow(ctx, 14 * u, 8 * u, 'rgba(0,0,0,.42)')
        box(ctx, -cw / 2, -chh / 2, cw, chh, cw * 0.04, bg)
        noShadow(ctx)
        ctx.fillStyle = fg
        ctx.textAlign = 'left'
        ctx.textBaseline = 'top'
        ctx.font = `700 ${cw * 0.085}px ${UI}`
        lines.forEach((line, j) => ctx.fillText(line, -cw / 2 + cw * 0.08, -chh / 2 + cw * 0.07 + j * lh))
        const my = chh / 2 - cw * 0.085
        const s = cw * 0.04
        ctx.fillStyle = '#ff3040'
        ctx.beginPath()
        ctx.moveTo(-cw / 2 + cw * 0.08, my - s / 2)
        ctx.lineTo(-cw / 2 + cw * 0.08, my + s / 2)
        ctx.lineTo(-cw / 2 + cw * 0.08 + s * 0.9, my)
        ctx.closePath()
        ctx.fill()
        if (it.meta) {
          ctx.globalAlpha = 0.66
          ctx.fillStyle = fg
          ctx.textBaseline = 'middle'
          ctx.font = `500 ${cw * 0.045}px ${UI}`
          ctx.fillText(it.meta, -cw / 2 + cw * 0.08 + s * 1.5, my)
        }
      })
    }
  })
  const t1 = N * gap + 0.1
  if (f.lt > t1 && total) {
    f.offFace(() => {
      const big = 96 * u
      const small = 34 * u
      ctx.font = `${big}px ${BOLD}`
      const bw = ctx.measureText(total).width
      ctx.font = `800 ${small}px ${UI}`
      const sw = totalLabel ? ctx.measureText(totalLabel).width : 0
      const pw = bw + sw + 44 * u
      const ph = big * 1.45
      place(f, w / 2, Math.max(head.y + head.w * 1.8, h * 0.6), 0.6 + 0.4 * easeBack((f.lt - t1) / 0.3), -3, al * clamp((f.lt - t1) / 0.08), () => {
        shadow(ctx, 18 * u, 8 * u, 'rgba(0,0,0,.42)')
        box(ctx, -pw / 2, -ph / 2, pw, ph, ph * 0.28, 'rgba(217,119,87,.96)')
        noShadow(ctx)
        ctx.fillStyle = '#fff'
        ctx.textBaseline = 'middle'
        ctx.textAlign = 'left'
        ctx.font = `${big}px ${BOLD}`
        ctx.fillText(total, -pw / 2 + 16 * u, big * 0.04)
        ctx.font = `800 ${small}px ${UI}`
        ctx.fillText(totalLabel, -pw / 2 + 16 * u + bw + 12 * u, big * 0.1)
      })
    })
  }
}

/** Des widgets de verre flottent autour de toi, une pastille « Monté avec Claude » devant. */
function drawGlassWidgets(f: FxFrame) {
  const { ctx, w, h } = f
  const u = w / 1080
  const [
    title = 'Ma boutique',
    big = '38',
    sub = 'vidéos ce mois-ci',
    name = 'Marie',
    handle = '@chezmarie',
    event = 'Poster 2 vidéos · ce soir',
  ] = splitLines(f.text || 'Ma boutique|38|vidéos ce mois-ci|Marie|@chezmarie|Poster 2 vidéos · ce soir')
  const al = fadeOut(f)
  grade(f, [['soft-light', '#ff9a3c', 0.6]], clamp(f.lt / 0.3) * al)
  const bob = (i: number) => 6 * u * Math.sin(2 * Math.PI * (f.lt * 0.55 + i * 0.17))
  const now = new Date()
  const day = now.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '').toUpperCase()
  const white = '#fff'
  const show = (i: number, cx: number, cy: number, blur: CanvasImageSource, pw: number, ph: number, r: number, paint: () => void) => {
    const t0 = 0.07 * i
    if (f.lt < t0) return
    place(f, cx, cy + bob(i), 0.6 + 0.4 * easeBack((f.lt - t0) / 0.32), 0, al * clamp((f.lt - t0) / 0.08), () => {
      glassHere(f, blur, pw, ph, r, 0.2)
      paint()
    })
  }
  f.behind(() => {
    const bl = blurred(f, 0.3)
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    // 1 · tuile de chiffre
    const S = 300 * u
    const ax = 50 * u + S / 2
    const ay = 118 * u + S / 2
    show(0, ax, ay, bl, S, S, S * 0.2, () => {
      const x0 = -S / 2
      const y0 = -S / 2
      ctx.fillStyle = ORANGE
      ctx.beginPath()
      ctx.arc(x0 + S * 0.13, y0 + S * 0.145, S * 0.03, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,.92)'
      ctx.font = `500 ${S * 0.085}px ${UI}`
      ctx.fillText(title, x0 + S * 0.2, y0 + S * 0.145, S * 0.72)
      ctx.fillStyle = white
      ctx.font = `800 ${S * 0.44}px ${UI}`
      ctx.fillText(big, x0 + S * 0.08, y0 + S * 0.45, S * 0.84)
      ctx.fillStyle = 'rgba(255,255,255,.9)'
      ctx.font = `500 ${S * 0.085}px ${UI}`
      ctx.fillText(sub, x0 + S * 0.1, y0 + S * 0.8, S * 0.82)
    })
    // 2 · barre de montage
    const bw = 400 * u
    const bh = 150 * u
    const bx = w - 50 * u - bw / 2
    const by = 118 * u + bh / 2
    const p = easeInOut(f.lt / Math.max(0.3, f.d * 0.85))
    show(1, bx, by, bl, bw, bh, bh * 0.28, () => {
      const x0 = -bw / 2
      const y0 = -bh / 2
      ctx.fillStyle = '#ff453a'
      ctx.beginPath()
      ctx.arc(x0 + bh * 0.225, y0 + bh * 0.255, bh * 0.055, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,.94)'
      ctx.font = `500 ${bh * 0.19}px ${UI}`
      ctx.fillText('Montage en cours', x0 + bh * 0.36, y0 + bh * 0.255)
      box(ctx, x0 + bh * 0.17, y0 + bh * 0.5, bw - bh * 0.34, bh * 0.1, bh * 0.05, 'rgba(255,255,255,.28)')
      box(ctx, x0 + bh * 0.17, y0 + bh * 0.5, (bw - bh * 0.34) * Math.max(0.04, p), bh * 0.1, bh * 0.05, 'rgba(255,255,255,.96)')
      ctx.fillStyle = 'rgba(255,255,255,.82)'
      ctx.font = `500 ${bh * 0.14}px ${UI}`
      ctx.fillText(`Export HD · ${Math.round(p * 100)} %`, x0 + bh * 0.17, y0 + bh * 0.78)
    })
    // 3 · profil
    const cy3 = by + bh / 2 + 22 * u + bh / 2
    show(2, bx, cy3, bl, bw, bh, bh * 0.28, () => {
      const x0 = -bw / 2
      const y0 = -bh / 2
      ctx.fillStyle = white
      ctx.font = `800 ${bh * 0.22}px ${UI}`
      ctx.fillText(name, x0 + bh * 0.2, y0 + bh * 0.36, bw * 0.5)
      ctx.fillStyle = 'rgba(255,255,255,.86)'
      ctx.font = `500 ${bh * 0.14}px ${UI}`
      ctx.fillText(handle, x0 + bh * 0.2, y0 + bh * 0.66, bw * 0.5)
      faceChip(f, bw / 2 - bh * 0.19 - (bh * 0.62) / 2, 0, bh * 0.62)
    })
    // 4 · mini page de chiffres
    const aw = 330 * u
    const dx = 50 * u + aw / 2
    const dy = ay + S / 2 + 26 * u + aw / 2
    show(3, dx, dy, bl, aw, aw, 44 * u, () => {
      const x0 = -aw / 2
      const y0 = -aw / 2
      ctx.fillStyle = 'rgba(255,255,255,.86)'
      ctx.font = `500 ${15 * u}px ${MONO}`
      ctx.fillText('page · vues.html', x0 + 24 * u, y0 + 30 * u)
      const iw = aw - 36 * u
      const ih = aw - 74 * u
      const ix = x0 + 18 * u
      const iy = y0 + 56 * u
      box(ctx, ix, iy, iw, ih, 20 * u, '#faf8f4')
      ;['#ff5f57', '#ffbd2e', '#28c840'].forEach((c, j) => {
        ctx.fillStyle = c
        ctx.beginPath()
        ctx.arc(ix + 19 * u + j * 16 * u, iy + 19 * u, 5 * u, 0, Math.PI * 2)
        ctx.fill()
      })
      ctx.fillStyle = '#18161a'
      ctx.font = `800 ${24 * u}px ${UI}`
      ctx.fillText('Top vidéos', ix + 16 * u, iy + 48 * u)
      ctx.fillStyle = '#c8553d'
      ctx.font = `${42 * u}px ${BOLD}`
      ctx.fillText('1,2K', ix + 16 * u, iy + 86 * u)
      const vals = [197, 140, 124, 83, 50, 40, 38]
      const gx0 = ix + 16 * u
      const gx1 = ix + iw - 16 * u
      const gy1 = iy + ih - 16 * u
      const bwid = ((gx1 - gx0) / 7) * 0.66
      vals.forEach((v, j) => {
        const q = easeOut((f.lt - 0.35 - 0.05 * j) / 0.4)
        const hh = ih * 0.4 * (v / 197) * q
        if (hh > 1) box(ctx, gx0 + ((gx1 - gx0) * j) / 7, gy1 - hh, bwid, hh, 5 * u, j === 0 ? '#f2c46d' : '#c8553d')
      })
    })
    // 5 · en cours de montage
    const mw = 360 * u
    const mh = 220 * u
    const mx = w - 50 * u - mw / 2
    const my = cy3 + bh / 2 + 22 * u + mh / 2
    show(4, mx, my, bl, mw, mh, 40 * u, () => {
      const x0 = -mw / 2
      const y0 = -mh / 2
      const A = 96 * u
      box(ctx, x0 + 22 * u, y0 + 22 * u, A, A, 16 * u, ORANGE)
      ctx.strokeStyle = white
      ctx.lineWidth = 7 * u
      ctx.lineCap = 'round'
      for (let k = 0; k < 3; k++) {
        const ang = (k * Math.PI) / 3
        ctx.beginPath()
        ctx.moveTo(x0 + 22 * u + A / 2 - 26 * u * Math.cos(ang), y0 + 22 * u + A / 2 - 26 * u * Math.sin(ang))
        ctx.lineTo(x0 + 22 * u + A / 2 + 26 * u * Math.cos(ang), y0 + 22 * u + A / 2 + 26 * u * Math.sin(ang))
        ctx.stroke()
      }
      ctx.fillStyle = 'rgba(255,255,255,.78)'
      ctx.font = `500 ${15 * u}px ${MONO}`
      ctx.fillText('MUSIQUE', x0 + 134 * u, y0 + 44 * u)
      ctx.fillStyle = white
      ctx.font = `800 ${26 * u}px ${UI}`
      ctx.fillText('douce et calme', x0 + 134 * u, y0 + 78 * u, 200 * u)
      ctx.fillStyle = 'rgba(255,255,255,.8)'
      ctx.font = `500 ${20 * u}px ${UI}`
      ctx.fillText('0:25', x0 + 134 * u, y0 + 108 * u)
      const pp = clamp(f.lt / Math.max(0.5, f.d))
      box(ctx, x0 + 22 * u, y0 + 140 * u, mw - 44 * u, 6 * u, 3 * u, 'rgba(255,255,255,.28)')
      box(ctx, x0 + 22 * u, y0 + 140 * u, (mw - 44 * u) * pp, 6 * u, 3 * u, 'rgba(255,255,255,.94)')
      ctx.fillStyle = white
      ctx.beginPath()
      ctx.moveTo(-12 * u, y0 + 168 * u)
      ctx.lineTo(-12 * u, y0 + 200 * u)
      ctx.lineTo(16 * u, y0 + 184 * u)
      ctx.closePath()
      ctx.fill()
    })
    // 6 · calendrier
    const kw = 330 * u
    const kh = 190 * u
    const kx = 50 * u + kw / 2
    const ky = dy + aw / 2 + 26 * u + kh / 2
    show(5, kx, ky, bl, kw, kh, 40 * u, () => {
      const x0 = -kw / 2
      const y0 = -kh / 2
      ctx.fillStyle = '#ff5c52'
      ctx.font = `800 ${22 * u}px ${UI}`
      ctx.fillText(day, x0 + 26 * u, y0 + 36 * u)
      ctx.fillStyle = white
      ctx.font = `800 ${56 * u}px ${UI}`
      ctx.fillText(String(now.getDate()), x0 + 26 * u, y0 + 82 * u)
      box(ctx, x0 + 22 * u, y0 + 120 * u, kw - 44 * u, 48 * u, 12 * u, 'rgba(255,92,82,.84)')
      ctx.fillStyle = white
      ctx.font = `800 ${21 * u}px ${UI}`
      ctx.fillText(event, x0 + 36 * u, y0 + 144 * u, kw - 72 * u)
    })
    // 7 · anneau d'export
    const R = 250 * u
    const rx = w - 50 * u - R / 2
    const ry = my + mh / 2 + 26 * u + R / 2
    show(6, rx, ry, bl, R, R, 56 * u, () => {
      const rp = easeInOut((f.lt - 0.4) / 1)
      const rad = R * 0.34
      ctx.lineWidth = 16 * u
      ctx.lineCap = 'round'
      ctx.strokeStyle = 'rgba(255,255,255,.26)'
      ctx.beginPath()
      ctx.arc(0, -8 * u, rad, 0, Math.PI * 2)
      ctx.stroke()
      if (rp > 0) {
        ctx.strokeStyle = '#34c759'
        ctx.beginPath()
        ctx.arc(0, -8 * u, rad, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * rp)
        ctx.stroke()
      }
      ctx.textAlign = 'center'
      ctx.fillStyle = white
      ctx.font = `800 ${52 * u}px ${UI}`
      ctx.fillText('HD', 0, -8 * u)
      ctx.fillStyle = 'rgba(255,255,255,.82)'
      ctx.font = `500 ${20 * u}px ${UI}`
      ctx.fillText('export', 0, R / 2 - 26 * u)
    })
  })
  f.offFace(() => {
    const bl = blurred(f, 0.3)
    const size = w * 0.045
    const pre = 'Monté avec '
    const hi = 'Claude'
    ctx.font = `500 ${size}px ${UI}`
    const wPre = ctx.measureText(pre).width
    ctx.font = `800 ${size}px ${UI}`
    const wHi = ctx.measureText(hi).width
    const ph = w * 0.105
    const pw = wPre + wHi + ph * 0.9
    const t0 = 0.07 * 7
    if (f.lt < t0) return
    place(f, w / 2, h * 0.875 + bob(7), 0.6 + 0.4 * easeBack((f.lt - t0) / 0.32), 0, al * clamp((f.lt - t0) / 0.08), () => {
      glassHere(f, bl, pw, ph, ph / 2, 0.3)
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      ctx.fillStyle = white
      ctx.font = `500 ${size}px ${UI}`
      ctx.fillText(pre, -pw / 2 + (pw - wPre - wHi) / 2, 0)
      ctx.fillStyle = '#ffb092'
      ctx.font = `800 ${size}px ${UI}`
      ctx.fillText(hi, -pw / 2 + (pw - wPre - wHi) / 2 + wPre, 0)
    })
  })
}

/** Une carte de verre sous ton menton : le chiffre grimpe pendant que la courbe monte. */
function drawLiquidGraph(f: FxFrame) {
  const { ctx, w, h, head } = f
  const u = w / 1080
  const [label = 'VISITES', from = '0', to = '1,2K'] = splitLines(f.text || 'VISITES|0|1,2K')
  const q = easeOut(f.lt / 0.4)
  const al = fadeOut(f) * clamp(f.lt / 0.12)
  if (al <= 0) return
  const cw = w * 0.74
  const chh = w * 0.46
  const sc = 0.88 + 0.12 * q
  const cx = w / 2
  const cy = Math.min(h - chh * 0.62, head.y + head.w * 2.7) + (1 - q) * w * 0.08
  f.offFace(() => {
    const bl = blurred(f, 0.3)
    place(f, cx, cy, sc, 0, al, () => {
      glassHere(f, bl, cw, chh, chh * 0.12, 0.12)
      const pad = cw * 0.07
      const g = easeInOut((f.lt - 0.25) / Math.max(0.3, f.d * 0.72))
      const a = numParts(from)
      const b = numParts(to)
      const text = fmtNum(a.n + (b.n - a.n) * g, b.dp, b.suffix)
      ctx.save()
      shadow(ctx, 8 * u, 0, 'rgba(0,0,0,.4)')
      ctx.textBaseline = 'alphabetic'
      ctx.textAlign = 'left'
      ctx.fillStyle = 'rgba(255,255,255,.78)'
      ctx.font = `500 ${cw * 0.04}px ${MONO}`
      ctx.fillText(label.toUpperCase(), -cw / 2 + pad, -chh / 2 + pad * 1.35, cw * 0.4)
      ctx.textAlign = 'right'
      ctx.fillStyle = '#fff'
      ctx.font = `800 ${cw * 0.12}px ${UI}`
      ctx.fillText(text, cw / 2 - pad, -chh / 2 + pad * 1.55, cw * 0.5)
      ctx.restore()
      const x0 = -cw / 2 + pad
      const x1 = cw / 2 - pad
      const y0 = chh / 2 - pad * 0.9
      const y1 = -chh / 2 + chh * 0.36
      const curve = (t: number) => y0 - (y0 - y1) * t ** 1.5 + Math.sin(t * 13) * chh * 0.018 * (1 - t)
      for (let j = 1; j <= 3; j++) {
        const yy = y0 - ((y0 - y1) * j) / 3.4
        ctx.fillStyle = 'rgba(255,255,255,.16)'
        ctx.fillRect(x0, yy, x1 - x0, Math.max(1, cw * 0.002))
      }
      const n = 60
      const pts: [number, number][] = []
      for (let j = 0; j <= Math.floor(n * g); j++) pts.push([x0 + ((x1 - x0) * j) / n, curve(j / n)])
      const last = pts[pts.length - 1]
      if (pts.length > 1 && last) {
        const lw = Math.max(4, cw * 0.011)
        ctx.beginPath()
        pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)))
        ctx.lineTo(last[0], y0)
        ctx.lineTo(x0, y0)
        ctx.closePath()
        ctx.fillStyle = 'rgba(52,211,110,.22)'
        ctx.fill()
        ctx.beginPath()
        pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)))
        ctx.strokeStyle = '#34d36e'
        ctx.lineWidth = lw
        ctx.lineJoin = 'round'
        ctx.lineCap = 'round'
        shadow(ctx, lw * 3, 0, '#34d36e')
        ctx.stroke()
        noShadow(ctx)
        ctx.fillStyle = '#fff'
        ctx.beginPath()
        ctx.arc(last[0], last[1], lw * 1.9, 0, Math.PI * 2)
        ctx.fill()
        ctx.lineWidth = Math.max(2, lw / 2)
        ctx.stroke()
      }
    })
  })
}

const MATCH_WORDS =
  'une seule vidéo suffit pour faire venir de nouveaux clients dans la boutique alors que beaucoup de commerçants passent des heures à monter les mêmes images chaque semaine pourtant le résultat tient en quelques secondes'.split(
    ' ',
  )
const pageCache = new Map<string, HTMLCanvasElement>()

/** Une page de journal en plein cadre, avec le mot clé dans une boîte rouge verrouillée en (wx, wy). */
function matchPage(j: number, w: number, h: number, word: string, wx: number, wy: number): HTMLCanvasElement {
  const key = `${j}|${w}|${h}|${word}|${Math.round(wx)}|${Math.round(wy)}`
  const hit = pageCache.get(key)
  if (hit) return hit
  if (pageCache.size > 14) pageCache.clear()
  const page = document.createElement('canvas')
  page.width = w
  page.height = h
  const ctx = page.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D indisponible')
  const paper = ['#f6f3ec', '#ece5d4', '#fbfbfa', '#f1ece4', '#e8e8e6', '#f8f0e4'][j % 6] ?? '#f6f3ec'
  const fonts: [string, string][] = [
    ['', SERIF],
    ['700', UI],
    ['500', UI],
    ['', SERIF],
    ['', BOLD],
    ['500', MONO],
  ]
  const [weight, family] = fonts[j % 6] ?? ['', SERIF]
  const size = w * ([0.085, 0.07, 0.072, 0.095, 0.08, 0.068][j % 6] ?? 0.08)
  const lh = size * 1.22
  const font = `${weight} ${size}px ${family}`
  let cursor = 0
  const next = () => rnd(cursor++, 31 + j)
  const pick = () => `${MATCH_WORDS[Math.floor(next() * MATCH_WORDS.length)] ?? 'vidéo'} `
  ctx.fillStyle = paper
  ctx.fillRect(0, 0, w, h)
  ctx.font = font
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#282624'
  const ww = ctx.measureText(word).width
  const bx0 = wx - ww / 2
  const baseline = wy + size * 0.33
  const run = (x: number, y: number, dir: number) => {
    if (dir > 0) {
      while (x < w + size) {
        const t = pick()
        ctx.fillText(t, x, y)
        x += ctx.measureText(t).width
      }
    } else {
      while (x > -size * 6) {
        const t = pick()
        x -= ctx.measureText(t).width
        ctx.fillText(t, x, y)
      }
    }
  }
  const off = next() * size * 3
  const first = baseline - lh * Math.ceil(baseline / lh + 1)
  for (let y = first; y < h + lh; y += lh) {
    if (Math.abs(y - baseline) < 1) continue
    run(-off - next() * size * 4, y, 1)
  }
  run(bx0 - size * 0.45, baseline, -1)
  run(bx0 + ww + size * 0.45, baseline, 1)
  // Flou et assombrissement loin du mot clé.
  const small = document.createElement('canvas')
  small.width = Math.max(2, Math.round(w / 5))
  small.height = Math.max(2, Math.round(h / 5))
  small.getContext('2d')?.drawImage(page, 0, 0, small.width, small.height)
  const soft = document.createElement('canvas')
  soft.width = w
  soft.height = h
  const sctx = soft.getContext('2d')
  if (sctx) {
    sctx.drawImage(small, 0, 0, w, h)
    sctx.globalCompositeOperation = 'destination-in'
    sctx.translate(wx, wy)
    sctx.scale(w * 0.62, h * 0.32)
    const mask = sctx.createRadialGradient(0, 0, 0.39, 0, 0, 1.07)
    mask.addColorStop(0, 'rgba(0,0,0,0)')
    mask.addColorStop(1, 'rgba(0,0,0,1)')
    sctx.fillStyle = mask
    sctx.fillRect(-8, -8, 16, 16)
    ctx.drawImage(soft, 0, 0)
  }
  ctx.save()
  ctx.translate(wx, wy)
  ctx.scale(w * 0.62, h * 0.32)
  const shade = ctx.createRadialGradient(0, 0, 0.39, 0, 0, 1.2)
  shade.addColorStop(0, 'rgba(0,0,0,0)')
  shade.addColorStop(1, 'rgba(0,0,0,.2)')
  ctx.fillStyle = shade
  ctx.fillRect(-8, -8, 16, 16)
  ctx.restore()
  // La boîte rouge du mot clé.
  const padx = size * 0.22
  const bh = size * 1.02
  box(ctx, bx0 - padx, wy - bh / 2 - size * 0.02, ww + 2 * padx, bh, size * 0.08, '#d62828')
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'left'
  ctx.fillText(word, bx0, baseline)
  pageCache.set(key, page)
  return page
}

/** Des pages de journal défilent, le mot clé reste verrouillé derrière ta tête. */
function drawMatchCut(f: FxFrame) {
  const { ctx, w, h, head } = f
  const word = f.text || 'NOUVEAU'
  const k = clamp(f.lt / 0.06) * clamp((f.d - f.lt) / 0.12)
  const step = h * 0.03
  const wy = Math.round(Math.max(h * 0.1, head.y - head.w * 1.55) / step) * step
  const durs = [0.15, 0.15, 0.17, 0.19, 0.22, 0.26, 0.3, 0.45]
  let t = f.lt
  let j = 0
  while (j < durs.length - 1 && t > (durs[j] ?? 0)) {
    t -= durs[j] ?? 0
    j++
  }
  const page = matchPage(j, w, h, word, w / 2, wy)
  f.behind(() => {
    ctx.save()
    ctx.globalAlpha = k
    ctx.drawImage(page, 0, 0)
    ctx.restore()
  })
}

/** Deux cartes de verre se posent à côté de ta tête pendant que la caméra va d'un coin à l'autre. */
const OTS_ZOOM = 1.9

function overShoulderCamera(lt: number, d: number): { zoom: number; headAt: number; dx: number } {
  const p = clamp(lt / d)
  const keys: [number, number, number][] = [
    [0, 1, 0],
    [0.3, 1.04, 0],
    [0.46, OTS_ZOOM, -0.17],
    [0.66, OTS_ZOOM + 0.04, -0.17],
    [0.76, 1.05, 0],
    [0.87, OTS_ZOOM, 0.19],
    [1, OTS_ZOOM + 0.04, 0.19],
  ]
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i]
    const b = keys[i + 1]
    if (!a || !b || p > b[0]) continue
    const q = easeInOut((p - a[0]) / (b[0] - a[0]))
    return { zoom: a[1] + (b[1] - a[1]) * q, headAt: 0.45, dx: a[2] + (b[2] - a[2]) * q }
  }
  return { zoom: OTS_ZOOM + 0.04, headAt: 0.45, dx: 0.19 }
}

function glassStat(
  f: FxFrame,
  bl: CanvasImageSource,
  cx: number,
  cy: number,
  k: number,
  prog: number,
  label: string,
  value: string,
  kind: 'line' | 'bars',
): void {
  if (k <= 0) return
  const { ctx, w } = f
  const sc = 0.82 + 0.18 * easeBack(k)
  const cw = w * 0.815 * sc
  const chh = cw * 0.6
  const v = cw / 1500
  const g = easeOut(prog)
  ctx.save()
  ctx.globalAlpha = clamp(k * 1.5)
  ctx.translate(cx, cy + 40 * (w / 2160) * (1 - k))
  glassHere(f, bl, cw, chh, cw * 0.041, 0.12)
  const px = -cw / 2
  const py = -chh / 2
  const num = numParts(value)
  ctx.save()
  shadow(ctx, 10 * v, 0, 'rgba(0,0,0,.55)')
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = 'rgba(255,255,255,.94)'
  ctx.font = `600 ${44 * v}px ${UI}`
  let x = px + 64 * v
  for (const ch of label.toUpperCase()) {
    ctx.fillText(ch, x, py + 104 * v)
    x += ctx.measureText(ch).width + 9 * v
  }
  ctx.textAlign = 'right'
  ctx.fillStyle = '#fff'
  ctx.font = `800 ${170 * v}px ${UI}`
  ctx.fillText(fmtNum(num.n * g, num.dp, num.suffix), px + cw - 70 * v, py + 192 * v)
  ctx.restore()
  const gx0 = px + 64 * v
  const gx1 = px + cw - 64 * v
  const gy0 = py + 290 * v
  const gy1 = py + chh - 80 * v
  for (let j = 0; j < 3; j++) {
    ctx.fillStyle = 'rgba(255,255,255,.27)'
    ctx.fillRect(gx0, gy0 + ((gy1 - gy0) * j) / 2, gx1 - gx0, Math.max(1, 3 * v))
  }
  const green = '#22c55e'
  if (kind === 'line') {
    const ys = [0.04, 0.07, 0.1, 0.16, 0.22, 0.35, 0.52, 0.74, 1]
    const n = Math.max(0.02, (ys.length - 1) * g)
    const pts: [number, number][] = []
    for (let i = 0; i <= Math.floor(n); i++) {
      const t = Math.min(i, n)
      const i0 = Math.min(Math.floor(t), ys.length - 2)
      const a = ys[i0] ?? 0
      const b = ys[i0 + 1] ?? a
      const yv = a + (b - a) * (t - i0)
      pts.push([gx0 + ((gx1 - gx0) * t) / (ys.length - 1), gy1 - (gy1 - gy0) * yv])
    }
    // Le dernier point exact, quand n n'est pas entier.
    if (n % 1 > 0.001) {
      const i0 = Math.min(Math.floor(n), ys.length - 2)
      const a = ys[i0] ?? 0
      const b = ys[i0 + 1] ?? a
      pts.push([gx0 + ((gx1 - gx0) * n) / (ys.length - 1), gy1 - (gy1 - gy0) * (a + (b - a) * (n - i0))])
    }
    const last = pts[pts.length - 1]
    if (pts.length > 1 && last) {
      ctx.beginPath()
      pts.forEach(([x1, y1], i) => (i ? ctx.lineTo(x1, y1) : ctx.moveTo(x1, y1)))
      ctx.lineTo(last[0], gy1)
      ctx.lineTo(gx0, gy1)
      ctx.closePath()
      ctx.fillStyle = 'rgba(34,197,94,.28)'
      ctx.fill()
      ctx.beginPath()
      pts.forEach(([x1, y1], i) => (i ? ctx.lineTo(x1, y1) : ctx.moveTo(x1, y1)))
      ctx.strokeStyle = green
      ctx.lineWidth = Math.max(2, 20 * v)
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      shadow(ctx, 40 * v, 0, green)
      ctx.stroke()
      noShadow(ctx)
      ctx.fillStyle = 'rgba(34,197,94,.36)'
      ctx.beginPath()
      ctx.arc(last[0], last[1], 30 * v, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#ebfff0'
      ctx.beginPath()
      ctx.arc(last[0], last[1], 15 * v, 0, Math.PI * 2)
      ctx.fill()
    }
  } else {
    const vals = [1, 0.71, 0.63, 0.42, 0.25, 0.2, 0.19]
    const bw = (gx1 - gx0) / vals.length
    vals.forEach((val, i) => {
      const gg = easeOut(clamp(prog * 1.6 - i * 0.1))
      const top = gy1 - (gy1 - gy0) * val * gg
      const bx = gx0 + i * bw + bw * 0.16
      if (i === 0) shadow(ctx, 36 * v, 0, green)
      ctx.fillStyle = i === 0 ? green : 'rgba(34,197,94,.5)'
      ctx.beginPath()
      ctx.roundRect(bx, top, bw * 0.68, gy1 - top, Math.min(18 * v, bw * 0.3))
      ctx.fill()
      noShadow(ctx)
    })
  }
  ctx.restore()
}

function drawOverShoulder(f: FxFrame) {
  const { w, h } = f
  const p = clamp(f.lt / f.d)
  const k1 = clamp((p - 0.42) / 0.065) * (1 - clamp((p - 0.66) / 0.055))
  const k2 = clamp((p - 0.84) / 0.065)
  if (k1 <= 0 && k2 <= 0) return
  const [la = 'Vues · cette vidéo', lb = 'Vues · ce mois-ci', va = '1,2K', vb = '4,8K'] = splitLines(
    f.text || 'Vues · cette vidéo|Vues · ce mois-ci|1,2K|4,8K',
  )
  f.behind(() => {
    const bl = blurred(f, 0.3)
    glassStat(f, bl, w * 0.43, h * 0.255, k1, clamp((p - 0.45) / 0.17), la, va, 'line')
    glassStat(f, bl, w * 0.57, h * 0.255, k2, clamp((p - 0.86) / 0.14), lb, vb, 'bars')
  })
}

// ---------- catalogue ----------

const push = (zoom: number, k: number): number => 1 + (zoom - 1) * k

const CORE: Record<BuiltinEffectId, EffectDef> = {
  'lean-in': {
    id: 'lean-in', label: 'Coup de zoom', group: 'camera', layer: 0, duration: 1.5, person: true,
    camera: (lt) => ({ zoom: push(1.45, easeOut(lt / 0.18)), headAt: 0.42 }),
  },
  'slow-push': {
    id: 'slow-push', label: 'Travelling lent', group: 'camera', layer: 0, duration: 4, person: true,
    camera: (lt, d) => ({ zoom: push(1.6, easeInOut(lt / d)), headAt: 0.4 }),
    draw: drawSlowPush,
  },
  'locked-on': {
    id: 'locked-on', label: 'Cadre sur le visage', group: 'camera', layer: 3, duration: 3, person: true,
    text: { value: 'ICI', hint: 'Étiquette au-dessus du cadre' },
    camera: (lt) => ({ zoom: push(1.35, easeOut(lt / 0.6)), headAt: 0.4 }),
    draw: drawLockedOn,
  },
  moody: {
    id: 'moody', label: 'Ambiance cinéma', group: 'camera', layer: 1, duration: 4, person: false,
    draw: (f) => {
      grade(f, [['saturation', '#808080', 0.4], ['multiply', '#c3ccd2', 0.8], ['soft-light', '#0f7c86', 0.45]])
      vignette(f, 0.45 * clamp(f.lt / 0.35))
    },
  },
  bw: {
    id: 'bw', label: 'Noir et blanc', group: 'camera', layer: 1, duration: 4, person: false,
    draw: (f) => grade(f, [['saturation', '#808080', 1], ['soft-light', '#000000', 0.18]]),
  },
  warm: {
    id: 'warm', label: 'Lumière chaude', group: 'camera', layer: 1, duration: 4, person: false,
    draw: (f) => grade(f, [['soft-light', '#ff9a3c', 0.55]]),
  },
  pop: {
    id: 'pop', label: 'Couleurs vives', group: 'camera', layer: 1, duration: 4, person: false,
    draw: (f) => grade(f, [['saturation', '#ff0000', 0.22], ['soft-light', '#ffffff', 0.12]]),
  },
  'backdrop-word': {
    id: 'backdrop-word', label: 'Mot géant', group: 'derriere', layer: 2, duration: 2.5, person: true,
    text: { value: 'PROMO', hint: 'Un mot court' },
    draw: drawBackdropWord,
  },
  'huge-strike': {
    id: 'huge-strike', label: 'Mot barré', group: 'derriere', layer: 2, duration: 2.5, person: true,
    text: { value: 'impossible', hint: 'Un mot court' },
    draw: drawHugeStrike,
  },
  spotlight: {
    id: 'spotlight', label: 'Projecteur', group: 'derriere', layer: 2, duration: 3, person: true,
    text: { value: '', hint: 'Mot lumineux (facultatif)' },
    draw: drawSpotlight,
  },
  'countdown-flip': {
    id: 'countdown-flip', label: 'Compte à rebours', group: 'derriere', layer: 2, duration: 3, person: true,
    draw: drawCountdown,
  },
  todo: {
    id: 'todo', label: 'Liste à cocher', group: 'derriere', layer: 2, duration: 4, person: true,
    text: { value: 'Passe en boutique|Essaie la nouveauté|Laisse un avis', hint: 'Une ligne par case' },
    draw: drawTodo,
  },
  'headline-box': {
    id: 'headline-box', label: 'Titre choc', group: 'texte', layer: 3, duration: 3, person: true,
    text: { value: 'Nouveau à Conflans|Passe nous voir', hint: 'Une ligne par titre' },
    camera: (lt) => ({ zoom: push(1.2, easeOut(lt / 0.22)), headAt: 0.45 }),
    draw: drawHeadlineBox,
  },
  'tape-label': {
    id: 'tape-label', label: 'Ruban adhésif', group: 'texte', layer: 3, duration: 2.5, person: true,
    text: { value: 'fait maison', hint: 'Quelques mots' },
    draw: drawTapeLabel,
  },
  'reject-stamp': {
    id: 'reject-stamp', label: 'Tampon', group: 'texte', layer: 3, duration: 2, person: true,
    text: { value: 'COMPLET', hint: 'Un mot' },
    draw: drawRejectStamp,
  },
  'comment-box': {
    id: 'comment-box', label: 'Commentaire', group: 'reseaux', layer: 3, duration: 3.5, person: false,
    text: { value: 'OUI', hint: 'Le mot à commenter' },
    draw: drawCommentBox,
  },
  tap: {
    id: 'tap', label: 'Bouton Suivre', group: 'reseaux', layer: 3, duration: 2.5, person: true,
    draw: drawTap,
  },
  messages: {
    id: 'messages', label: 'Messages reçus', group: 'reseaux', layer: 3, duration: 3.5, person: true,
    text: { value: 'Vous ouvrez dimanche ?|Trop bon, on revient !|Je réserve pour samedi', hint: 'Une ligne par message' },
    draw: drawMessages,
  },
  swipe: {
    id: 'swipe', label: 'Avant / après', group: 'camera', layer: 1, duration: 3, person: false,
    draw: drawSwipe,
  },
  timeline: {
    id: 'timeline', label: 'Salle de montage', group: 'texte', layer: 1, duration: 4, person: true,
    text: { value: 'MONTAGE AUTO|monté avec Claude', hint: 'Titre | sous-titre' },
    draw: drawTimeline,
  },
  'cover-star': {
    id: 'cover-star', label: 'Une de magazine', group: 'texte', layer: 1, duration: 3.5, person: true,
    text: { value: 'VITRINE|Nouveau|à Conflans|ouvert 7j/7', hint: 'Titre du magazine, puis une accroche par ligne' },
    draw: drawCoverStar,
  },
  scribble: {
    id: 'scribble', label: 'Gribouillis feutre', group: 'texte', layer: 3, duration: 3, person: true,
    text: { value: "c'est moi !", hint: 'Un mot court' },
    draw: drawScribble,
  },
  'red-collage': {
    id: 'red-collage', label: 'Collage rouge', group: 'derriere', layer: 1, duration: 3, person: true,
    text: { value: 'PROMO|UNE VIDÉO.|DES EFFETS.|ZÉRO APPLI.', hint: 'Mot rouge géant, puis trois lignes' },
    draw: drawRedCollage,
  },
  'led-sign': {
    id: 'led-sign', label: 'Enseigne LED', group: 'derriere', layer: 2, duration: 3.5, person: true,
    text: { value: 'OUVERT|7J/7', hint: 'Une ligne par rang, très court' },
    camera: (lt, d) => ({ zoom: push(1.08, easeInOut(lt / d)), headAt: 0.42 }),
    draw: drawLedSign,
  },
  'apple-toggles': {
    id: 'apple-toggles', label: 'Interrupteurs', group: 'derriere', layer: 2, duration: 3.5, person: true,
    text: { value: 'Une seule vidéo|Des effets en un clic|Zéro appli de montage', hint: 'Une ligne par interrupteur' },
    camera: (lt) => ({ zoom: push(1.12, easeOut(lt / 0.5)), headAt: 0.56 }),
    draw: drawAppleToggles,
  },
  checklist: {
    id: 'checklist', label: 'Tâches en cours', group: 'texte', layer: 3, duration: 4, person: true,
    text: { value: 'Visage trouvé::chaque image|Détourage::IA|Texte derrière toi::profondeur|Couleurs réglées::chaud|Export prêt::1080p', hint: 'Étape::détail, une par ligne' },
    draw: drawChecklist,
  },
  'crayon-write': {
    id: 'crayon-write', label: 'Mot au crayon', group: 'derriere', layer: 2, duration: 3, person: true,
    text: { value: 'Fait main', hint: 'Un ou deux mots' },
    draw: drawCrayonWrite,
  },
  'select-resize': {
    id: 'select-resize', label: 'Sélection agrandie', group: 'derriere', layer: 2, duration: 3, person: true,
    text: { value: '×2', hint: 'Un chiffre ou un mot court' },
    draw: drawSelectResize,
  },
  'the-bill': {
    id: 'the-bill', label: 'Ticket de caisse', group: 'derriere', layer: 2, duration: 3.5, person: true,
    text: { value: 'COMMANDE N°1021|1x vidéo verticale|0 appli de montage|TOTAL : 1 clic', hint: 'Une ligne par article' },
    draw: drawBill,
  },
  'shortcut-rain': {
    id: 'shortcut-rain', label: 'Pluie de touches', group: 'derriere', layer: 2, duration: 3, person: true,
    text: { value: 'cmd|/|C|V|Z|esc|tab|shift|enter|opt', hint: 'Touches séparées par |' },
    draw: drawShortcutRain,
  },
  lineup: {
    id: 'lineup', label: 'Vignettes en arc', group: 'derriere', layer: 2, duration: 3, person: true,
    text: { value: "Le café|Le menu|Les promos|Les avis|L'équipe|Les horaires|Le plan", hint: 'Un nom par vignette (10 au plus)' },
    draw: drawLineup,
  },
  'pause-point': {
    id: 'pause-point', label: 'Pause et flèche', group: 'texte', layer: 3, duration: 3, person: true,
    text: { value: 'regarde ici', hint: 'Mot écrit au bout de la flèche' },
    camera: (lt, d) => ({ zoom: push(1.06, easeOut(lt / d)), headAt: 0.4 }),
    freeze: true,
    draw: drawPausePoint,
  },
  'split-headline': {
    id: 'split-headline', label: 'Bandeau titre', group: 'texte', layer: 1, duration: 3, person: false,
    text: { value: 'Une vidéo|*montée*|en un clic.|monté avec Claude ↗', hint: 'Trois lignes (un mot entre *étoiles* est surligné), puis une pastille' },
    draw: drawSplitHeadline,
  },
  'pastel-word': {
    id: 'pastel-word', label: 'Fond lavande', group: 'derriere', layer: 1, duration: 3.5, person: true,
    text: { value: 'NOUVEAU|Chez Marie|@chezmarie', hint: 'Mot géant, puis nom, puis @identifiant' },
    draw: drawPastelWord,
  },
  'tier-list': {
    id: 'tier-list', label: 'Tier list', group: 'texte', layer: 3, duration: 4, person: true,
    text: { value: 'Comment se faire connaître ?|Ma vidéo|les flyers|le bouche-à-oreille|les affiches|attendre', hint: 'Question, ton choix (rang S), puis 4 autres rangs' },
    draw: drawTierList,
  },
  'headline-wall': {
    id: 'headline-wall', label: 'Mur de titres', group: 'reseaux', layer: 3, duration: 4, person: true,
    text: { value: "4,8K::vues sur 7 vidéos|Ouverture exceptionnelle dimanche::1,2K vues|Les nouveautés de la saison::980 vues|Dans les coulisses de l'atelier::840 vues|Le plat du jour en 20 secondes::720 vues|Un café offert pour toute commande::650 vues|On recrute un apprenti::410 vues|Fermé lundi, ouvert mardi::380 vues", hint: 'Total::légende, puis une ligne par titre (titre::détail)' },
    draw: drawHeadlineWall,
  },
  'glass-widgets': {
    id: 'glass-widgets', label: 'Widgets en verre', group: 'reseaux', layer: 2, duration: 4, person: true,
    text: { value: 'Ma boutique|38|vidéos ce mois-ci|Marie|@chezmarie|Poster 2 vidéos · ce soir', hint: 'Titre, chiffre, légende, nom, @identifiant, rendez-vous' },
    draw: drawGlassWidgets,
  },
  'liquid-glass-graph': {
    id: 'liquid-glass-graph', label: 'Courbe en verre', group: 'reseaux', layer: 3, duration: 3.5, person: true,
    text: { value: 'VISITES|0|1,2K', hint: 'Titre, valeur de départ, valeur d’arrivée (ex. 59 %)' },
    draw: drawLiquidGraph,
  },
  'match-cut': {
    id: 'match-cut', label: 'Pages de journal', group: 'derriere', layer: 1, duration: 3, person: true,
    text: { value: 'NOUVEAU', hint: 'Le mot dans la boîte rouge' },
    camera: (lt, d) => ({ zoom: push(1.06, easeOut(lt / d)), headAt: 0.44 }),
    draw: drawMatchCut,
  },
  'over-the-shoulder-zoom': {
    id: 'over-the-shoulder-zoom', label: 'Zoom sur les chiffres', group: 'camera', layer: 2, duration: 6, person: true,
    text: { value: 'Vues · cette vidéo|Vues · ce mois-ci|1,2K|4,8K', hint: 'Deux titres, puis deux valeurs' },
    camera: overShoulderCamera,
    draw: drawOverShoulder,
  },
}

// ---------- registre, kit et packs ----------

/** Table de tous les effets connus : ceux du Studio, puis ceux des packs chargés. */
export const EFFECTS: Record<EffectId, EffectDef> = { ...CORE }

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
  /** Panneau de verre centré sur l'origine du repère courant (utiliser avec `place`). */
  glass: (f: FxFrame, blur: CanvasImageSource, pw: number, ph: number, r: number, dark?: number) => void
  /** Nombre pseudo-aléatoire stable entre 0 et 1 : même résultat à chaque image. */
  rnd: (i: number, seed: number) => number
  heart: (ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string) => void
  handPath: (ctx: CanvasRenderingContext2D, pts: [number, number][], frac: number) => void
  arrowPts: typeof arrowPts
  arrowHead: typeof arrowHead
  tickMark: typeof tickMark
  /** Polices du Studio, à mettre telles quelles dans `ctx.font`. */
  fonts: { bold: string; marker: string; serif: string; ui: string; mono: string }
  colors: { cream: string; ink: string; yellow: string; red: string; green: string; purple: string; orange: string }
}

export const KIT: EffectKit = {
  clamp, easeOut, easeInOut, easeBack, fadeOut, splitLines, fitSize, wrapLines, box, rr, shadow, noShadow, place,
  blurred, vignette, grade, glass: glassHere, rnd, heart, handPath, arrowPts, arrowHead, tickMark,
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
