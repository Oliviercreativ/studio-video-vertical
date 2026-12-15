// Pack « Commerçants » : 12 effets pour les boutiques de quartier.
// Promo, nouveauté, enseigne « ouvert », étiquette de prix, ardoise du menu, horaires, avis, adresse,
// compte à rebours, jauge de stock, carte de fidélité et coup de cœur.
// Tous se dessinent devant l'image, sans détourage, dans la zone lisible (x 4-86 %, y 14-78 %) :
// le visage (tiers supérieur, au centre) reste libre. Toutes les aides viennent de `f.kit`.
import type { EffectPack, FxFrame } from '../montageEffects'

type Ctx = CanvasRenderingContext2D
type Pt = [number, number]
type RGB = [number, number, number]

const TAU = Math.PI * 2
const RAD = Math.PI / 180
/** Centre horizontal de la zone lisible (4 % à 86 % de la largeur). */
const CX = 0.45

const TEAL = '#0e7490'
const CREAM = '#fff8e6'
const PAPER = '#fffdf7'
const GOLD = '#f5a524'
const PROMO_RED = '#e4202c'

// ---------- aides communes ----------

/** Lignes saisies (séparées par « | »), ou les valeurs par défaut si le champ est vide. */
function lines(f: FxFrame, fallback: string[]): string[] {
  const l = f.kit.splitLines(f.text).map((s) => s.slice(0, 90))
  return l.length ? l : fallback
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

function mix(a: RGB, b: RGB, t: number): string {
  return `rgb(${Math.round(lerp(a[0], b[0], t))},${Math.round(lerp(a[1], b[1], t))},${Math.round(lerp(a[2], b[2], t))})`
}

/** Centre vertical d'une carte de hauteur `ch`, gardée dans la zone lisible (14 % à 78 % de la hauteur). */
function centerY(h: number, ch: number, pref = 0.625): number {
  return Math.max(h * 0.14 + ch / 2, Math.min(h * pref, h * 0.78 - ch / 2))
}

/** Étoile à `n` branches. */
function starPath(ctx: Ctx, cx: number, cy: number, ro: number, ri: number, n = 5, rot = -Math.PI / 2): void {
  ctx.beginPath()
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? ri : ro
    const a = rot + (i * Math.PI) / n
    const x = cx + Math.cos(a) * r
    const y = cy + Math.sin(a) * r
    if (i) ctx.lineTo(x, y)
    else ctx.moveTo(x, y)
  }
  ctx.closePath()
}

/** Étincelle à quatre branches. */
function sparkle(ctx: Ctx, x: number, y: number, r: number, color: string): void {
  if (r <= 0.5) return
  const c = r * 0.14
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(x, y - r)
  ctx.quadraticCurveTo(x + c, y - c, x + r, y)
  ctx.quadraticCurveTo(x + c, y + c, x, y + r)
  ctx.quadraticCurveTo(x - c, y + c, x - r, y)
  ctx.quadraticCurveTo(x - c, y - c, x, y - r)
  ctx.fill()
}

/** Texte espacé lettre à lettre, centré sur `cx` ; si trop large, il est comprimé dans `maxW`. */
function trackedText(ctx: Ctx, text: string, cx: number, y: number, tracking: number, maxW: number): void {
  const chars = Array.from(text)
  if (!chars.length) return
  const widths = chars.map((c) => ctx.measureText(c).width)
  const total = widths.reduce((s, v) => s + v, 0) + tracking * (chars.length - 1)
  ctx.save()
  ctx.textAlign = 'left'
  ctx.translate(cx, y)
  if (total > maxW && total > 0) ctx.scale(maxW / total, 1)
  let x = -total / 2
  chars.forEach((c, i) => {
    ctx.fillText(c, x, 0)
    x += (widths[i] ?? 0) + tracking
  })
  ctx.restore()
}

/** Mesures déjà faites : mêmes textes et mêmes largeurs d'une image à l'autre, inutile de tout remesurer à 30 images/s. */
const sizeCache = new Map<string, number>()
const wrapCache = new Map<string, { size: number; lines: string[] }>()

/** Les polices du Studio sont-elles chargées ? Tant qu'elles ne le sont pas, les mesures seraient fausses : pas de cache. */
const fontsReady = (): boolean => typeof document !== 'undefined' && document.fonts.status === 'loaded'

/** Taille de police telle que la plus longue ligne tienne dans `maxW` : comme `kit.fitSize`, sans jamais déborder. */
function fit(f: FxFrame, text: string[], family: string, maxW: number, start: number, weight = ''): number {
  const { ctx, kit } = f
  const key = fontsReady() ? `${family}|${weight}|${maxW.toFixed(1)}|${start.toFixed(1)}|${text.join('\n')}` : ''
  const hit = key ? sizeCache.get(key) : undefined
  if (hit !== undefined) return hit
  let size = kit.fitSize(ctx, text, family, maxW, start, weight)
  ctx.font = `${weight} ${size}px ${family}`.trim()
  const widest = text.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0)
  if (widest > maxW && widest > 0) size = Math.max(1, (size * maxW) / widest)
  if (key) {
    if (sizeCache.size > 300) sizeCache.clear()
    sizeCache.set(key, size)
  }
  return size
}

/** Texte coupé en au plus `maxLines` lignes de largeur `maxW`, en réduisant la police si besoin. */
function fitWrap(
  f: FxFrame,
  text: string,
  family: string,
  weight: string,
  maxW: number,
  start: number,
  maxLines: number,
): { size: number; lines: string[] } {
  const { ctx, kit } = f
  const key = fontsReady() ? `${family}|${weight}|${maxW.toFixed(1)}|${start.toFixed(1)}|${maxLines}|${text}` : ''
  const hit = key ? wrapCache.get(key) : undefined
  if (hit) return hit
  let size = start
  const min = start * 0.45
  let out: string[] = []
  for (;;) {
    ctx.font = `${weight} ${size}px ${family}`.trim()
    out = kit.wrapLines(ctx, text, maxW)
    const widest = out.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0)
    if ((out.length <= maxLines && widest <= maxW) || size <= min) break
    size = Math.floor(size * 0.93)
  }
  if (out.length > maxLines) {
    out = out.slice(0, maxLines)
    out[maxLines - 1] = `${out[maxLines - 1] ?? ''}…`
  }
  const result = { size, lines: out }
  if (key) {
    if (wrapCache.size > 100) wrapCache.clear()
    wrapCache.set(key, result)
  }
  return result
}

/** Hauteur (de 1 à 0) d'un objet lâché à l'instant 0 : il tombe, rebondit deux fois, puis se pose. */
function bounce(t: number): number {
  if (t <= 0) return 1
  if (t < 0.4) {
    const p = t / 0.4
    return 1 - p * p
  }
  if (t < 0.64) {
    const p = (t - 0.4) / 0.24
    return 0.26 * 4 * p * (1 - p)
  }
  if (t < 0.8) {
    const p = (t - 0.64) / 0.16
    return 0.09 * 4 * p * (1 - p)
  }
  return 0
}

// ---------- 1. Promo : pastille étoilée ----------

function drawPromo(f: FxFrame): void {
  const { ctx, w, h, lt, kit } = f
  const { clamp, easeBack, fonts } = kit
  const u = w / 1080
  const [rawBig = '-20 %', small = ''] = lines(f, ['-20 %', 'cette semaine'])
  const big = rawBig.replace(/^[-–]/, '−')
  const R = 255 * u
  const k = easeBack(lt / 0.5)
  const al = clamp(lt / 0.08) * kit.fadeOut(f, 0.3)
  const wobble = clamp((lt - 0.7) / 0.3) * Math.sin((lt - 0.7) * 3.4) * 2.4
  const angle = -32 + 24 * easeBack(lt / 0.65) + wobble
  const pulse = 1 + 0.03 * Math.sin(lt * 6.2) * clamp((lt - 0.6) / 0.3)
  kit.place(f, w * 0.6, h * 0.6, k * pulse, angle, al, () => {
    // Éclat à pointes qui tourne doucement.
    const N = 22
    const spin = lt * 0.3
    ctx.beginPath()
    for (let i = 0; i < N * 2; i++) {
      const r = i % 2 ? R * 0.87 : R
      const a = spin + (i * Math.PI) / N
      if (i) ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
      else ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r)
    }
    ctx.closePath()
    kit.shadow(ctx, 26 * u, 12 * u, 'rgba(0,0,0,.4)')
    ctx.fillStyle = PROMO_RED
    ctx.fill()
    kit.noShadow(ctx)
    ctx.lineJoin = 'round'
    ctx.lineWidth = 12 * u
    ctx.strokeStyle = PROMO_RED
    ctx.stroke()
    // Disque central, plus sombre, et liseré pointillé.
    ctx.fillStyle = '#c9101f'
    ctx.beginPath()
    ctx.arc(0, 0, R * 0.8, 0, TAU)
    ctx.fill()
    ctx.setLineDash([12 * u, 10 * u])
    ctx.lineWidth = 4 * u
    ctx.strokeStyle = 'rgba(255,248,230,.85)'
    ctx.beginPath()
    ctx.arc(0, 0, R * 0.73, 0, TAU)
    ctx.stroke()
    ctx.setLineDash([])
    // Texte : le rabais en grand, la précision dans une pastille.
    const bigSize = fit(f, [big], fonts.bold, R * 1.45, R * 0.8)
    ctx.font = `${bigSize}px ${fonts.bold}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    kit.shadow(ctx, 6 * u, 4 * u, 'rgba(90,0,8,.55)')
    ctx.fillStyle = CREAM
    ctx.fillText(big, 0, small ? -R * 0.12 : 0)
    kit.noShadow(ctx)
    if (small) {
      const ss = fit(f, [small], fonts.bold, R * 1.1, R * 0.19)
      ctx.font = `${ss}px ${fonts.bold}`
      const ph = ss * 1.65
      const pw = Math.min(R * 1.45, ctx.measureText(small).width + ss * 1.2)
      const py = R * 0.5
      kit.box(ctx, -pw / 2, py - ph / 2, pw, ph, ph / 2, CREAM)
      ctx.fillStyle = '#b3121f'
      ctx.fillText(small, 0, py + ss * 0.04, pw - ss * 0.5)
    }
    // Étincelles qui scintillent autour.
    if (k > 0.6) {
      for (let i = 0; i < 4; i++) {
        const a = (-60 + i * 95) * RAD
        const r = R * (1.1 + 0.06 * (i % 2))
        const s = R * 0.11 * (0.55 + 0.45 * Math.sin(lt * 7 + i * 2))
        sparkle(ctx, Math.cos(a) * r, Math.sin(a) * r, s, '#fff3b0')
      }
    }
  })
}

// ---------- 2. Nouveau ! : sticker explosif ----------

function drawNouveau(f: FxFrame): void {
  const { ctx, w, h, lt, kit } = f
  const { clamp, easeOut, easeBack, fonts, colors } = kit
  const u = w / 1080
  const [rawTop = 'NOUVEAU', sub = ''] = lines(f, ['NOUVEAU'])
  const top = rawTop.toLocaleUpperCase('fr-FR')
  const R = 295 * u
  const k = easeBack(lt / 0.45)
  const al = clamp(lt / 0.06) * kit.fadeOut(f, 0.3)
  const sway = clamp((lt - 0.6) / 0.3) * Math.sin((lt - 0.6) * 6.5) * 1.8
  const angle = 40 * (1 - easeBack(lt / 0.55)) - 8 + sway
  // Le contour « bout » : trois états qui se succèdent, comme une planche de BD.
  const state = Math.floor(lt * 9) % 3
  const N = 13
  const burst = (ox: number, oy: number): void => {
    ctx.beginPath()
    for (let i = 0; i < N * 2; i++) {
      const j = i >> 1
      const r =
        i % 2 ? R * (0.64 + 0.07 * kit.rnd(j, 29 + state)) : R * (0.84 + 0.16 * kit.rnd(j, 11 + state))
      const a = (i * Math.PI) / N + 0.2
      if (i) ctx.lineTo(ox + Math.cos(a) * r, oy + Math.sin(a) * r)
      else ctx.moveTo(ox + Math.cos(a) * r, oy + Math.sin(a) * r)
    }
    ctx.closePath()
  }
  kit.place(f, w * 0.4, h * 0.6, k, angle, al, () => {
    // Traits de « boum » qui jaillissent à l'apparition.
    const q = clamp(lt / 0.55)
    if (q < 1) {
      const a0 = ctx.globalAlpha
      ctx.globalAlpha = a0 * (1 - q)
      ctx.strokeStyle = colors.ink
      ctx.lineWidth = 7 * u
      ctx.lineCap = 'round'
      for (let i = 0; i < 14; i++) {
        const a = (i * TAU) / 14 + 0.1
        const r0 = R * (1.06 + 0.16 * easeOut(q))
        const r1 = r0 + R * 0.2 * (1 - q)
        ctx.beginPath()
        ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0)
        ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1)
        ctx.stroke()
      }
      ctx.globalAlpha = a0
    }
    // Ombre dure, puis l'éclat jaune cerné d'encre.
    burst(R * 0.05, R * 0.065)
    ctx.fillStyle = colors.ink
    ctx.fill()
    burst(0, 0)
    ctx.fillStyle = colors.yellow
    ctx.fill()
    ctx.lineJoin = 'round'
    ctx.lineWidth = R * 0.035
    ctx.strokeStyle = colors.ink
    ctx.stroke()
    // Mot en encre, légèrement penché, avec un reflet crème.
    const size = fit(f, [top], fonts.bold, R * 1.5, R * 0.56)
    const ty = sub ? -size * 0.14 : 0
    ctx.save()
    ctx.rotate(-5 * RAD)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `${size}px ${fonts.bold}`
    ctx.fillStyle = CREAM
    ctx.fillText(top, size * 0.04, ty + size * 0.05)
    ctx.fillStyle = colors.ink
    ctx.fillText(top, 0, ty)
    if (sub) {
      const ss = fit(f, [sub], fonts.bold, R * 1.2, R * 0.2)
      ctx.font = `${ss}px ${fonts.bold}`
      ctx.fillStyle = '#d62828'
      ctx.fillText(sub, 0, ty + size * 0.62)
    }
    ctx.restore()
  })
}

// ---------- 3. Ouvert : enseigne néon ----------

const NEON = '#ff2d55'
const NEON_CORE = '#ffd9e0'
const NEON_WARM = '#ffd166'
const NEON_WARM_CORE = '#fff3cf'

/** Niveau d'un tube néon : éteint (0,1), puis qui grésille, puis allumé (1). `t` est le temps depuis l'allumage. */
function neonLevel(f: FxFrame, t: number, i: number): number {
  if (t <= 0) return 0.1
  if (t >= 0.8) return 1
  const p = t / 0.8
  return f.kit.rnd(Math.floor(t * 24), i * 5 + 2) < 0.15 + 0.85 * p * p ? 1 : 0.1
}

/** Mot en néon, lettre par lettre (chacune a son propre tube). */
function neonWord(
  f: FxFrame,
  text: string,
  cx: number,
  cy: number,
  size: number,
  family: string,
  color: string,
  core: string,
  glow: number,
  level: (i: number) => number,
): void {
  const { ctx, lt } = f
  ctx.save()
  ctx.font = `${size}px ${family}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  const left = cx - ctx.measureText(text).width / 2
  let prefix = ''
  Array.from(text).forEach((ch, i) => {
    const x = left + ctx.measureText(prefix).width
    prefix += ch
    if (!ch.trim()) return
    if (level(i) < 0.5) {
      // Tube éteint : du verre sombre.
      ctx.lineWidth = size * 0.05
      ctx.strokeStyle = '#2a1f27'
      ctx.fillStyle = '#44323c'
      ctx.strokeText(ch, x, cy)
      ctx.fillText(ch, x, cy)
      return
    }
    ctx.save()
    ctx.globalAlpha *= 0.96 + 0.04 * Math.sin(lt * 41 + i * 1.7)
    ctx.lineWidth = size * 0.07
    ctx.strokeStyle = color
    ctx.shadowColor = color
    ctx.shadowBlur = glow
    ctx.strokeText(ch, x, cy)
    ctx.shadowBlur = 0
    ctx.fillStyle = core
    ctx.fillText(ch, x, cy)
    ctx.restore()
  })
  ctx.restore()
}

function drawOuvert(f: FxFrame): void {
  const { ctx, w, h, lt, kit } = f
  const { clamp, easeBack, fonts } = kit
  const u = w / 1080
  const [raw0 = 'OUVERT', sub = ''] = lines(f, ['OUVERT', "jusqu'à 19 h"])
  const t0 = raw0.toLocaleUpperCase('fr-FR')
  const pw = w * 0.76
  const s0 = fit(f, [t0], fonts.bold, pw - 110 * u, 210 * u)
  const s1 = sub ? fit(f, [sub], fonts.marker, pw - 130 * u, 68 * u) : 0
  const ph = 60 * u + s0 * 0.72 + (s1 ? 45 * u + s1 * 0.8 : 0) + 60 * u
  const cx = w * CX
  const cy = centerY(h, ph + 150 * u, 0.62) + 75 * u
  const wire = 150 * u
  const al = clamp(lt / 0.1) * kit.fadeOut(f, 0.3)
  // L'enseigne tombe en rebondissant, puis se balance de moins en moins.
  const drop = (easeBack(lt / 0.55) - 1) * h * 0.4
  const swing = (7 * Math.exp(-lt * 1.6) + 0.7) * Math.sin(lt * 3.4 + 0.3)
  // Lueur rouge sur la scène, qui monte avec l'allumage.
  const glowK = clamp((lt - 0.6) / 1.0) * al
  if (glowK > 0) {
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, w * 0.6)
    g.addColorStop(0, `rgba(255,45,85,${0.24 * glowK})`)
    g.addColorStop(1, 'rgba(255,45,85,0)')
    ctx.fillStyle = g
    ctx.fillRect(cx - w * 0.6, cy - w * 0.6, w * 1.2, w * 1.2)
    ctx.restore()
  }
  const border = neonLevel(f, lt - 0.55, 40)
  kit.place(f, cx, cy - ph / 2 - wire + drop, 1, swing, al, () => {
    const top = wire
    const left = -pw / 2
    // Deux fils jusqu'au clou.
    ctx.lineCap = 'round'
    ctx.strokeStyle = '#a3a3ad'
    ctx.lineWidth = 3.5 * u
    ctx.beginPath()
    ctx.moveTo(-pw * 0.33, top + 4 * u)
    ctx.lineTo(0, 0)
    ctx.lineTo(pw * 0.33, top + 4 * u)
    ctx.stroke()
    ctx.fillStyle = '#d6d6de'
    ctx.beginPath()
    ctx.arc(0, 0, 10 * u, 0, TAU)
    ctx.fill()
    // Panneau sombre.
    kit.shadow(ctx, 34 * u, 16 * u, 'rgba(0,0,0,.55)')
    kit.box(ctx, left, top, pw, ph, 38 * u, '#17121d')
    kit.noShadow(ctx)
    kit.rr(ctx, left, top, pw, ph, 38 * u)
    ctx.strokeStyle = '#322a3b'
    ctx.lineWidth = 6 * u
    ctx.stroke()
    // Tube de bordure.
    const m = 22 * u
    kit.rr(ctx, left + m, top + m, pw - 2 * m, ph - 2 * m, 26 * u)
    if (border < 0.5) {
      ctx.strokeStyle = '#44323c'
      ctx.lineWidth = 7 * u
      ctx.stroke()
    } else {
      ctx.save()
      ctx.shadowColor = NEON
      ctx.shadowBlur = 30 * u
      ctx.strokeStyle = NEON
      ctx.lineWidth = 9 * u
      ctx.stroke()
      ctx.shadowBlur = 0
      ctx.strokeStyle = NEON_CORE
      ctx.lineWidth = 3.5 * u
      ctx.stroke()
      ctx.restore()
    }
    // Lettres, une à une, puis la ligne d'horaire.
    neonWord(f, t0, 0, top + 60 * u + s0 * 0.36, s0, fonts.bold, NEON, NEON_CORE, 34 * u, (i) =>
      neonLevel(f, lt - 0.55 - i * 0.1, i),
    )
    if (sub) {
      const y1 = top + 60 * u + s0 * 0.72 + 45 * u + s1 * 0.4
      neonWord(f, sub, 0, y1, s1, fonts.marker, NEON_WARM, NEON_WARM_CORE, 22 * u, () =>
        neonLevel(f, lt - 1.55, 20),
      )
    }
  })
}

// ---------- 4. Étiquette prix ----------

function drawPrix(f: FxFrame): void {
  const { ctx, w, h, lt, kit } = f
  const { clamp, easeOut, easeBack, fonts } = kit
  const u = w / 1080
  const [name = 'Tarte aux fraises', price = ''] = lines(f, ['Tarte aux fraises', '4,50 €'])
  const tw = 500 * u
  const th = 560 * u
  const hole = 64 * u
  const str = 130 * u
  const px = w * 0.62
  const py = h * 0.78 - (str - hole + th) - 24 * u
  const al = clamp(lt / 0.1) * kit.fadeOut(f, 0.3)
  const dropY = (easeBack(lt / 0.55) - 1) * h * 0.18
  // Pendule : lâché à 19°, il se calme jusqu'à un léger balancement.
  const angle = (16 * Math.exp(-lt * 0.7) + 3) * Math.cos(lt * 3.4)
  kit.place(f, px, py + dropY, 1, angle, al, () => {
    const top = str - hole
    const left = -tw / 2
    const c = 84 * u
    const r = 24 * u
    // Étiquette aux coins du haut coupés.
    ctx.beginPath()
    ctx.moveTo(left + c, top)
    ctx.lineTo(tw / 2 - c, top)
    ctx.lineTo(tw / 2, top + c)
    ctx.lineTo(tw / 2, top + th - r)
    ctx.arcTo(tw / 2, top + th, tw / 2 - r, top + th, r)
    ctx.lineTo(left + r, top + th)
    ctx.arcTo(left, top + th, left, top + th - r, r)
    ctx.lineTo(left, top + c)
    ctx.closePath()
    kit.shadow(ctx, 26 * u, 14 * u, 'rgba(0,0,0,.4)')
    ctx.fillStyle = '#fbf4e2'
    ctx.fill()
    kit.noShadow(ctx)
    ctx.lineWidth = 3 * u
    ctx.strokeStyle = '#d8c79c'
    ctx.stroke()
    // Couture pointillée.
    kit.rr(ctx, left + 22 * u, top + 116 * u, tw - 44 * u, th - 116 * u - 24 * u, 22 * u)
    ctx.setLineDash([10 * u, 8 * u])
    ctx.strokeStyle = '#cdbb90'
    ctx.stroke()
    ctx.setLineDash([])
    // Nom du produit (deux lignes au plus).
    const inner = tw - 90 * u
    const nm = fitWrap(f, name, fonts.marker, '', inner, 68 * u, 2)
    const lh = nm.size * 1.12
    ctx.font = `${nm.size}px ${fonts.marker}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#2a2118'
    nm.lines.forEach((line, i) => {
      ctx.fillText(line, 0, top + 211 * u + (i - (nm.lines.length - 1) / 2) * lh, inner)
    })
    // Filet, puis le prix en gros.
    ctx.strokeStyle = 'rgba(42,33,24,.25)'
    ctx.lineWidth = 3 * u
    ctx.beginPath()
    ctx.moveTo(-tw * 0.3, top + 316 * u)
    ctx.lineTo(tw * 0.3, top + 316 * u)
    ctx.stroke()
    if (price) {
      const ps = fit(f, [price], fonts.bold, tw * 0.74, 130 * u)
      const py2 = top + 393 * u
      ctx.font = `${ps}px ${fonts.bold}`
      ctx.fillStyle = '#d62828'
      ctx.fillText(price, 0, py2)
      // Trait de feutre sous le prix.
      const sw = Math.min(ctx.measureText(price).width, tw * 0.74) / 2
      const pts: Pt[] = []
      for (let i = 0; i < 24; i++) {
        const s = i / 23
        pts.push([lerp(-sw, sw, s), py2 + ps * 0.56 - Math.sin(s * Math.PI) * ps * 0.06 - s * ps * 0.05])
      }
      ctx.strokeStyle = '#d62828'
      ctx.lineWidth = 6 * u
      ctx.lineCap = 'round'
      kit.handPath(ctx, pts, easeOut((lt - 0.9) / 0.4))
    }
    // Code-barres.
    let total = 0
    for (let i = 0; i < 30; i++) total += (kit.rnd(i, 3) > 0.5 ? 6 : 3) * u + 3 * u
    let bx = -total / 2
    ctx.fillStyle = 'rgba(42,33,24,.8)'
    for (let i = 0; i < 30; i++) {
      const bw = (kit.rnd(i, 3) > 0.5 ? 6 : 3) * u
      ctx.fillRect(bx, top + 482 * u, bw, 40 * u)
      bx += bw + 3 * u
    }
    // Œillet, ficelle et clou.
    ctx.beginPath()
    ctx.arc(0, str, 42 * u, 0, TAU)
    ctx.fillStyle = '#efe3c4'
    ctx.fill()
    ctx.strokeStyle = '#cdbb90'
    ctx.lineWidth = 3 * u
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0, str, 23 * u, 0, TAU)
    ctx.fillStyle = '#3a3326'
    ctx.fill()
    ctx.strokeStyle = '#c0392b'
    ctx.lineWidth = 6 * u
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(0, str)
    ctx.stroke()
    ctx.lineWidth = 5 * u
    ctx.beginPath()
    ctx.arc(0, str, 15 * u, 0.2, Math.PI * 1.1)
    ctx.stroke()
    kit.shadow(ctx, 8 * u, 4 * u, 'rgba(0,0,0,.4)')
    ctx.fillStyle = '#d4a017'
    ctx.beginPath()
    ctx.arc(0, 0, 12 * u, 0, TAU)
    ctx.fill()
    kit.noShadow(ctx)
  })
}

// ---------- 5. Menu du jour : ardoise ----------

/** Écrit un texte à la craie : il se révèle de gauche à droite (`reveal` de 0 à 1) avec un bâton de craie. */
function chalk(
  f: FxFrame,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  maxW: number,
  reveal: number,
): void {
  if (reveal <= 0 || !text) return
  const { ctx, kit } = f
  const u = f.w / 1080
  const a0 = ctx.globalAlpha
  ctx.save()
  ctx.font = `${size}px ${kit.fonts.marker}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const tw = Math.min(ctx.measureText(text).width, maxW)
  const left = x - tw / 2 - 8 * u
  if (reveal < 1) {
    ctx.beginPath()
    ctx.rect(left, y - size, (tw + 16 * u) * reveal, size * 2)
    ctx.clip()
  }
  ctx.fillStyle = color
  ctx.globalAlpha = a0 * 0.45
  ctx.fillText(text, x + 1.3 * u, y + 1 * u, maxW)
  ctx.globalAlpha = a0 * 0.95
  ctx.fillText(text, x, y, maxW)
  ctx.restore()
  if (reveal < 1) {
    ctx.save()
    ctx.translate(left + (tw + 16 * u) * reveal, y + size * 0.1)
    ctx.rotate(-0.6)
    kit.box(ctx, -4.5 * u, -size * 0.3, 9 * u, size * 0.5, 3 * u, '#f4f1e6')
    ctx.restore()
  }
}

function drawMenu(f: FxFrame): void {
  const { ctx, w, h, lt, kit } = f
  const { clamp, easeOut, easeBack, easeInOut, fonts } = kit
  const u = w / 1080
  const L = lines(f, ['MENU DU JOUR', 'Velouté de saison', 'Poulet rôti, frites', 'Tarte maison', '14,90 €']).slice(0, 8)
  const n = L.length
  const title = L[0] ?? ''
  const hasPrice = n >= 3 && /\d/.test(L[n - 1] ?? '')
  const price = hasPrice ? (L[n - 1] ?? '') : ''
  const dishes = L.slice(1, hasPrice ? n - 1 : n)
  const bw = w * 0.8
  const frame = 26 * u
  const innerW = bw - frame * 2 - 70 * u
  const tSize = title ? fit(f, [title], fonts.marker, innerW * 0.94, 76 * u) : 0
  const pSize = price ? fit(f, [price], fonts.marker, innerW * 0.5, 70 * u) : 0
  const titleH = title ? tSize * 1.5 : 0
  const priceH = price ? pSize * 1.7 : 0
  const room = 680 * u - frame * 2 - 50 * u - titleH - priceH - 14 * u
  const dSize = dishes.length
    ? Math.min(fit(f, dishes, fonts.marker, innerW, 58 * u), Math.max(24 * u, room / (dishes.length * 1.35)))
    : 0
  const dishH = dSize * 1.35
  const contentH = titleH + (dishes.length ? 14 * u + dishH * dishes.length : 0) + priceH
  const bh = Math.max(300 * u, contentH + frame * 2 + 50 * u)
  const cx = w * CX
  const cy = centerY(h, bh)
  // Calendrier d'écriture : titre, plats, prix, l'un après l'autre.
  const steps = (title ? 1 : 0) + dishes.length + (price ? 1 : 0)
  const win = Math.min(2.2, f.d * 0.55)
  const step = win / Math.max(1, steps)
  const dur = Math.min(0.55, step * 1.15)
  const reveal = (i: number): number => easeInOut((lt - 0.4 - i * step) / dur)
  const ease = easeOut(lt / 0.45)
  kit.place(f, cx, cy + (1 - ease) * 80 * u, 0.88 + 0.12 * easeBack(lt / 0.45), -1.2, clamp(lt / 0.15) * kit.fadeOut(f, 0.3), () => {
    const left = -bw / 2
    const top = -bh / 2
    // Cadre en bois : veines, puis fond d'ardoise.
    kit.shadow(ctx, 34 * u, 16 * u, 'rgba(0,0,0,.5)')
    kit.box(ctx, left, top, bw, bh, 22 * u, '#8b5a2b')
    kit.noShadow(ctx)
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(left, top, bw, bh, 22 * u)
    ctx.roundRect(left + frame, top + frame, bw - frame * 2, bh - frame * 2, 10 * u)
    ctx.clip('evenodd')
    ctx.lineWidth = 2 * u
    for (let i = 0; i < 12; i++) {
      const y = top + kit.rnd(i, 5) * bh
      ctx.strokeStyle = i % 2 ? 'rgba(60,30,8,.28)' : 'rgba(255,214,150,.16)'
      ctx.beginPath()
      ctx.moveTo(left, y)
      ctx.bezierCurveTo(left + bw * 0.3, y + 5 * u, left + bw * 0.6, y - 6 * u, left + bw, y + 2 * u)
      ctx.stroke()
    }
    ctx.restore()
    kit.rr(ctx, left + 2 * u, top + 2 * u, bw - 4 * u, bh - 4 * u, 21 * u)
    ctx.strokeStyle = 'rgba(255,214,150,.35)'
    ctx.lineWidth = 3 * u
    ctx.stroke()
    kit.box(ctx, left + frame, top + frame, bw - frame * 2, bh - frame * 2, 10 * u, '#1c2124')
    // Traces de craie effacée.
    ctx.save()
    ctx.beginPath()
    ctx.rect(left + frame, top + frame, bw - frame * 2, bh - frame * 2)
    ctx.clip()
    const sm = ctx.createRadialGradient(left + bw * 0.28, top + bh * 0.3, 0, left + bw * 0.28, top + bh * 0.3, bw * 0.6)
    sm.addColorStop(0, 'rgba(255,255,255,.08)')
    sm.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = sm
    ctx.fillRect(left, top, bw, bh)
    ctx.restore()
    kit.rr(ctx, left + frame, top + frame, bw - frame * 2, bh - frame * 2, 10 * u)
    ctx.strokeStyle = 'rgba(0,0,0,.55)'
    ctx.lineWidth = 4 * u
    ctx.stroke()
    // Texte à la craie.
    const chalkWhite = '#f4f1e6'
    let y = top + frame + 25 * u
    let idx = 0
    if (title) {
      const r = reveal(idx++)
      chalk(f, title, 0, y + titleH * 0.45, tSize, chalkWhite, innerW, r)
      // Soulignement tracé après le titre.
      const ur = easeOut((lt - 0.4 - (idx - 1) * step - dur * 0.8) / 0.35)
      if (ur > 0) {
        ctx.save()
        ctx.globalAlpha *= 0.85
        ctx.strokeStyle = chalkWhite
        ctx.lineWidth = 3.5 * u
        ctx.lineCap = 'round'
        const uw = Math.min(innerW * 0.8, tSize * Math.max(4, Array.from(title).length * 0.55)) * ur
        ctx.beginPath()
        ctx.moveTo(-uw / 2, y + titleH * 0.95)
        ctx.quadraticCurveTo(0, y + titleH * 0.95 + 5 * u, uw / 2, y + titleH * 0.95 - 3 * u)
        ctx.stroke()
        ctx.restore()
      }
      y += titleH + 14 * u
    }
    dishes.forEach((d, i) => {
      chalk(f, d, 0, y + dishH * (i + 0.5), dSize, chalkWhite, innerW, reveal(idx++))
    })
    y += dishH * dishes.length
    if (price) {
      const r = reveal(idx++)
      chalk(f, price, 0, y + priceH * 0.5, pSize, '#ffd66b', innerW * 0.5, r)
      const boxP = easeOut((lt - 0.4 - (idx - 1) * step - dur * 0.7) / 0.45)
      if (boxP > 0) {
        ctx.save()
        ctx.font = `${pSize}px ${fonts.marker}`
        const bwid = Math.min(ctx.measureText(price).width, innerW * 0.5) + pSize * 1.1
        const bhei = pSize * 1.35
        kit.rr(ctx, -bwid / 2, y + priceH * 0.5 - bhei / 2, bwid, bhei, bhei * 0.3)
        ctx.globalAlpha *= 0.9
        ctx.strokeStyle = '#ffd66b'
        ctx.lineWidth = 3.5 * u
        ctx.setLineDash([2 * (bwid + bhei) * boxP, 2 * (bwid + bhei)])
        ctx.stroke()
        ctx.restore()
      }
    }
  })
}

// ---------- 6. Horaires ----------

const DAYS = ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam']
const DEFAULT_HOURS = [
  'Lun::Fermé',
  'Mar::9h-19h',
  'Mer::9h-19h',
  'Jeu::9h-19h',
  'Ven::9h-19h',
  'Sam::9h-18h',
  'Dim::9h-13h',
]

/** « Mercredi », « Mer. », « mer » : les trois premières lettres, sans accent ni majuscule. */
function dayKey(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .slice(0, 3)
}

function drawHoraires(f: FxFrame): void {
  const { ctx, w, h, lt, kit } = f
  const { clamp, easeOut, easeBack, fonts, colors } = kit
  const u = w / 1080
  const rows = lines(f, DEFAULT_HOURS)
    .slice(0, 7)
    .map((s) => {
      const i = s.indexOf('::')
      return i < 0 ? { day: s.trim(), hours: '' } : { day: s.slice(0, i).trim(), hours: s.slice(i + 2).trim() }
    })
  // Jour courant : celui de l'ordinateur, repéré par ses trois premières lettres (sinon par la position).
  const now = new Date().getDay()
  let today = rows.findIndex((r) => dayKey(r.day) === DAYS[now])
  if (today < 0 && rows.length === 7) today = (now + 6) % 7
  const cw = w * 0.78
  const pad = 34 * u
  const rh = 64 * u
  const headH = 104 * u
  const ch = headH + rh * rows.length + pad
  const cx = w * CX
  const cy = centerY(h, ch)
  const dayCol = 170 * u
  const dSize = rows.length ? fit(f, rows.map((r) => r.day), fonts.ui, dayCol - 10 * u, 40 * u, '700') : 30 * u
  const hMax = cw - pad * 2 - dayCol - 30 * u
  const hSize = rows.length ? fit(f, rows.map((r) => r.hours || ' '), fonts.ui, hMax, 40 * u, '600') : 30 * u
  const hl = 0.3 + rows.length * 0.085 + 0.15
  kit.place(
    f,
    cx,
    cy + (1 - easeOut(lt / 0.45)) * 70 * u,
    0.9 + 0.1 * easeBack(lt / 0.4),
    0,
    clamp(lt / 0.12) * kit.fadeOut(f, 0.3),
    () => {
      const left = -cw / 2
      const top = -ch / 2
      kit.shadow(ctx, 34 * u, 14 * u, 'rgba(0,0,0,.38)')
      kit.box(ctx, left, top, cw, ch, 40 * u, PAPER)
      kit.noShadow(ctx)
      // En-tête : petite horloge et titre.
      const hx = left + pad + 30 * u
      const hy = top + pad + 32 * u
      ctx.strokeStyle = TEAL
      ctx.lineWidth = 5 * u
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.arc(hx, hy, 28 * u, 0, TAU)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(hx, hy - 16 * u)
      ctx.lineTo(hx, hy)
      ctx.lineTo(hx + 13 * u, hy + 7 * u)
      ctx.stroke()
      ctx.font = `${52 * u}px ${fonts.bold}`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = colors.ink
      ctx.fillText('Nos horaires', left + pad + 76 * u, hy + 2 * u, cw - pad * 2 - 80 * u)
      ctx.fillStyle = 'rgba(0,0,0,.08)'
      ctx.fillRect(left + pad, top + headH - 14 * u, cw - pad * 2, 3 * u)
      // Les sept jours arrivent en cascade, le jour courant s'allume ensuite.
      rows.forEach((r, i) => {
        const p = easeOut((lt - 0.3 - i * 0.085) / 0.3)
        if (p <= 0) return
        const y = top + headH + i * rh
        const a0 = ctx.globalAlpha
        ctx.globalAlpha = a0 * p
        const dx = (1 - p) * 50 * u
        const hp = i === today ? easeOut((lt - hl) / 0.35) : 0
        if (i < rows.length - 1) {
          ctx.fillStyle = 'rgba(0,0,0,.07)'
          ctx.fillRect(left + pad + dx, y + rh - 1.5 * u, cw - pad * 2, 3 * u)
        }
        if (hp > 0) {
          kit.box(ctx, left + pad * 0.5, y + 4 * u, (cw - pad) * hp, rh - 8 * u, (rh - 8 * u) / 2, TEAL)
        }
        const on = hp > 0.45
        const closed = /^ferm/i.test(r.hours)
        ctx.textBaseline = 'middle'
        ctx.textAlign = 'left'
        ctx.font = `700 ${dSize}px ${fonts.ui}`
        ctx.fillStyle = on ? '#fff' : colors.ink
        ctx.fillText(r.day, left + pad + 14 * u + dx, y + rh / 2, dayCol)
        ctx.textAlign = 'right'
        ctx.font = `600 ${hSize}px ${fonts.ui}`
        ctx.fillStyle = on ? '#fff' : closed ? '#9a9aa6' : '#3b3b45'
        ctx.fillText(r.hours, left + cw - pad - 14 * u + dx, y + rh / 2, hMax)
        ctx.globalAlpha = a0
      })
    },
  )
}

// ---------- 7. Avis clients ----------

const AVATARS = [TEAL, '#e76f51', '#7c5cff', '#2a9d8f', '#d6336c']

function drawAvis(f: FxFrame): void {
  const { ctx, w, h, lt, kit } = f
  const { clamp, easeOut, easeBack, fonts, colors } = kit
  const u = w / 1080
  const [comment = 'Accueil au top !', name = ''] = lines(f, ['Accueil au top !', 'Marie L.'])
  const cw = w * 0.8
  const pad = 44 * u
  const body = fitWrap(f, comment, fonts.ui, '700', cw - pad * 2, 78 * u, 3)
  const lh = body.size * 1.28
  const headH = name ? 104 * u : 0
  const starsH = 92 * u
  const ch = pad + headH + (name ? 20 * u : 0) + starsH + 24 * u + lh * body.lines.length + pad
  const cx = w * CX
  const cy = centerY(h, ch)
  const initial = name.trim().charAt(0).toLocaleUpperCase('fr-FR') || '?'
  const avatar = AVATARS[(name.trim().charCodeAt(0) || 0) % AVATARS.length] ?? TEAL
  kit.place(
    f,
    cx,
    cy + (1 - easeOut(lt / 0.45)) * 70 * u,
    0.9 + 0.1 * easeBack(lt / 0.4),
    0,
    clamp(lt / 0.12) * kit.fadeOut(f, 0.3),
    () => {
      const left = -cw / 2
      const top = -ch / 2
      kit.shadow(ctx, 34 * u, 14 * u, 'rgba(0,0,0,.36)')
      kit.box(ctx, left, top, cw, ch, 36 * u, PAPER)
      kit.noShadow(ctx)
      // Guillemet décoratif.
      ctx.font = `${230 * u}px ${fonts.serif}`
      ctx.textAlign = 'right'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#efeff3'
      ctx.fillText('”', left + cw - pad * 0.6, top + pad + 70 * u)
      // Avatar et prénom.
      let y = top + pad
      if (name) {
        ctx.fillStyle = avatar
        ctx.beginPath()
        ctx.arc(left + pad + 52 * u, y + 52 * u, 52 * u, 0, TAU)
        ctx.fill()
        ctx.font = `700 ${54 * u}px ${fonts.ui}`
        ctx.textAlign = 'center'
        ctx.fillStyle = '#fff'
        ctx.fillText(initial, left + pad + 52 * u, y + 55 * u)
        ctx.textAlign = 'left'
        ctx.font = `700 ${48 * u}px ${fonts.ui}`
        ctx.fillStyle = colors.ink
        ctx.fillText(name, left + pad + 128 * u, y + 36 * u, cw - pad * 2 - 160 * u)
        ctx.font = `500 ${31 * u}px ${fonts.ui}`
        ctx.fillStyle = '#8b8b95'
        ctx.fillText('Client de la boutique', left + pad + 128 * u, y + 80 * u, cw - pad * 2 - 160 * u)
        y += headH + 20 * u
      }
      // Cinq étoiles qui se remplissent d'or une à une.
      const ro = 42 * u
      for (let i = 0; i < 5; i++) {
        const sx = left + pad + ro + i * 96 * u
        const sy = y + starsH / 2
        const ts = 0.5 + i * 0.2
        const sc = 1 + 0.3 * Math.sin(Math.PI * clamp((lt - ts) / 0.35))
        starPath(ctx, sx, sy, ro * sc, ro * sc * 0.48)
        ctx.fillStyle = '#e4e4ea'
        ctx.fill()
        const fill = easeOut((lt - ts) / 0.25)
        if (fill > 0) {
          ctx.save()
          ctx.clip()
          ctx.fillStyle = GOLD
          ctx.fillRect(sx - ro * sc, sy - ro * sc, 2 * ro * sc * fill, 2 * ro * sc)
          ctx.restore()
        }
      }
      // Éclat sur la dernière étoile, quand la note est complète.
      const gl = clamp((lt - 1.55) / 0.4)
      if (gl > 0 && gl < 1) {
        sparkle(ctx, left + pad + ro + 4 * 96 * u + ro * 0.5, y + starsH / 2 - ro * 0.6, ro * 0.9 * Math.sin(Math.PI * gl), '#fff3b0')
      }
      y += starsH + 24 * u
      // Commentaire : chaque ligne monte en fondu.
      ctx.font = `700 ${body.size}px ${fonts.ui}`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      const a0 = ctx.globalAlpha
      body.lines.forEach((line, i) => {
        const p = easeOut((lt - 0.3 - i * 0.14) / 0.3)
        ctx.globalAlpha = a0 * p
        ctx.fillStyle = colors.ink
        ctx.fillText(line, left + pad, y + lh * (i + 0.5) + (1 - p) * 14 * u, cw - pad * 2)
      })
      ctx.globalAlpha = a0
    },
  )
}

// ---------- 8. Adresse : épingle sur une carte ----------

/** Rues de la carte stylisée : départ, arrivée (parts de la carte) et largeur. */
const ROADS: [number, number, number, number, number][] = [
  [-0.05, 0.78, 1.05, 0.22, 30],
  [0.3, -0.05, 0.62, 1.05, 24],
  [-0.05, 0.4, 0.6, 0.3, 14],
  [0.7, -0.05, 0.86, 1.05, 14],
  [0.0, 0.64, 0.4, 0.56, 12],
]

function drawAdresse(f: FxFrame): void {
  const { ctx, w, h, lt, kit } = f
  const { clamp, easeOut, easeBack, fonts, colors } = kit
  const u = w / 1080
  const [name = 'Chez Marie', addr = ''] = lines(f, ['Chez Marie', "12 rue de l'Église, Conflans"])
  const cw = w * 0.8
  const pad = 20 * u
  const mh = 380 * u
  const textH = addr ? 185 * u : 130 * u
  const ch = pad * 2 + mh + textH
  const cx = w * CX
  const cy = centerY(h, ch)
  const tPin = 0.35
  const hh = bounce(lt - tPin) * 340 * u
  const impact = lt - (tPin + 0.4)
  kit.place(
    f,
    cx,
    cy + (1 - easeOut(lt / 0.45)) * 70 * u,
    0.9 + 0.1 * easeBack(lt / 0.4),
    0,
    clamp(lt / 0.12) * kit.fadeOut(f, 0.3),
    () => {
      const left = -cw / 2
      const top = -ch / 2
      kit.shadow(ctx, 34 * u, 14 * u, 'rgba(0,0,0,.36)')
      kit.box(ctx, left, top, cw, ch, 36 * u, PAPER)
      kit.noShadow(ctx)
      const mx = left + pad
      const my = top + pad
      const mw = cw - pad * 2
      const X = (fx: number): number => mx + fx * mw
      const Y = (fy: number): number => my + fy * mh
      // Carte : fond, parc, rivière, puis les rues qui se tracent.
      ctx.save()
      kit.rr(ctx, mx, my, mw, mh, 26 * u)
      ctx.clip()
      ctx.fillStyle = '#efeadb'
      ctx.fillRect(mx, my, mw, mh)
      ctx.fillStyle = '#cfe3bf'
      ctx.beginPath()
      ctx.ellipse(X(0.17), Y(0.2), mw * 0.13, mh * 0.2, -0.3, 0, TAU)
      ctx.fill()
      ctx.fillStyle = '#b7d6e8'
      ctx.beginPath()
      ctx.moveTo(X(0), Y(0.76))
      ctx.bezierCurveTo(X(0.3), Y(0.92), X(0.65), Y(0.66), X(1), Y(0.82))
      ctx.lineTo(X(1), Y(1.05))
      ctx.lineTo(X(0), Y(1.05))
      ctx.closePath()
      ctx.fill()
      ctx.lineCap = 'round'
      for (const pass of [0, 1]) {
        ROADS.forEach(([x0, y0, x1, y1, rw], i) => {
          const p = easeOut((lt - 0.1 - i * 0.1) / 0.5)
          if (p <= 0) return
          ctx.strokeStyle = pass ? '#fffdf6' : '#d6cfb8'
          ctx.lineWidth = (pass ? rw : rw + 8) * u
          ctx.beginPath()
          ctx.moveTo(X(x0), Y(y0))
          ctx.lineTo(X(lerp(x0, x1, p)), Y(lerp(y0, y1, p)))
          ctx.stroke()
        })
      }
      ctx.restore()
      // Nom et adresse.
      const ty = my + mh
      const ta = easeOut((lt - 0.55) / 0.35)
      const a0 = ctx.globalAlpha
      ctx.globalAlpha = a0 * ta
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const ns = fit(f, [name], fonts.bold, mw - 30 * u, 70 * u)
      ctx.font = `${ns}px ${fonts.bold}`
      ctx.fillStyle = colors.ink
      ctx.fillText(name, 0, ty + (addr ? 68 * u : textH / 2 - pad * 0.4) + (1 - ta) * 12 * u)
      if (addr) {
        const as = fit(f, [addr], fonts.ui, mw - 30 * u, 40 * u, '600')
        ctx.font = `600 ${as}px ${fonts.ui}`
        ctx.fillStyle = '#6b6b76'
        ctx.fillText(addr, 0, ty + 128 * u + (1 - ta) * 12 * u)
      }
      ctx.globalAlpha = a0
      // Épingle : tombe de haut, rebondit, s'écrase légèrement et fait une onde.
      const pinX = X(0.466)
      const pinY = Y(0.516)
      const dn = clamp(hh / (340 * u))
      if (lt > tPin) {
        ctx.fillStyle = `rgba(0,0,0,${0.28 * (1 - dn)})`
        ctx.beginPath()
        ctx.ellipse(pinX, pinY, 32 * u * (1 - 0.5 * dn), 11 * u * (1 - 0.5 * dn), 0, 0, TAU)
        ctx.fill()
      }
      if (impact > 0 && impact < 0.7) {
        const q = impact / 0.7
        ctx.strokeStyle = `rgba(228,32,44,${0.6 * (1 - q)})`
        ctx.lineWidth = 5 * u
        ctx.beginPath()
        ctx.ellipse(pinX, pinY, (18 + 120 * easeOut(q)) * u, (7 + 44 * easeOut(q)) * u, 0, 0, TAU)
        ctx.stroke()
      }
      if (lt > tPin) {
        const squash = impact > 0 && impact < 0.16 ? 1 - 0.16 * Math.sin((Math.PI * impact) / 0.16) : 1
        const Rp = 56 * u
        const d = Rp * 1.9
        const al = Math.min(1, (lt - tPin) / 0.05)
        const a1 = ctx.globalAlpha
        ctx.globalAlpha = a1 * al
        ctx.save()
        ctx.translate(pinX, pinY - hh)
        ctx.scale(1 + (1 - squash) * 0.7, squash)
        const ang = Math.acos(Rp / d)
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.lineTo(Math.sin(ang) * Rp, -d + Math.cos(ang) * Rp)
        ctx.arc(0, -d, Rp, Math.PI / 2 - ang, Math.PI / 2 + ang, true)
        ctx.closePath()
        kit.shadow(ctx, 12 * u, 6 * u, 'rgba(0,0,0,.3)')
        ctx.fillStyle = PROMO_RED
        ctx.fill()
        kit.noShadow(ctx)
        ctx.fillStyle = CREAM
        ctx.beginPath()
        ctx.arc(0, -d, Rp * 0.42, 0, TAU)
        ctx.fill()
        ctx.fillStyle = 'rgba(255,255,255,.28)'
        ctx.beginPath()
        ctx.ellipse(-Rp * 0.42, -d - Rp * 0.45, Rp * 0.2, Rp * 0.12, -0.7, 0, TAU)
        ctx.fill()
        ctx.restore()
        ctx.globalAlpha = a1
      }
    },
  )
}

// ---------- 9. Bientôt ouvert : tableau à palettes ----------

/** Caractère `c` reculé de `back` crans (chiffres et lettres tournent comme sur un tableau d'affichage). */
function cycleChar(c: string, back: number): string {
  if (c >= '0' && c <= '9') return String((((c.charCodeAt(0) - 48 - back) % 10) + 10) % 10)
  if (c >= 'A' && c <= 'Z') return String.fromCharCode(65 + ((((c.charCodeAt(0) - 65 - back) % 26) + 26) % 26))
  return back > 0 ? ' ' : c
}

/** Une moitié (haut ou bas) d'une palette, avec un voile sombre `dark` pour la palette qui bascule. */
function tileHalf(f: FxFrame, ch: string, x: number, y: number, tw: number, th: number, top: boolean, size: number, dark: number): void {
  const { ctx, kit } = f
  const u = f.w / 1080
  const half = th / 2
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, top ? y : y + half, tw, half)
  ctx.clip()
  kit.box(ctx, x, y, tw, th, 16 * u, top ? '#2c2c34' : '#222229')
  ctx.font = `${size}px ${kit.fonts.bold}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#f6f0e0'
  ctx.fillText(ch, x + tw / 2, y + half + size * 0.03)
  if (dark > 0) {
    ctx.fillStyle = `rgba(0,0,0,${dark})`
    ctx.fillRect(x, y, tw, th)
  }
  ctx.restore()
}

/** Palette qui bascule : `s` de 0 à 1 pendant le mouvement, -1 quand elle est au repos sur `prev`. */
function flipTile(f: FxFrame, x: number, y: number, tw: number, th: number, size: number, prev: string, next: string, s: number): void {
  const { ctx } = f
  const u = f.w / 1080
  const hinge = y + th / 2
  if (s < 0) {
    // Au repos : la palette entière en une fois (un seul dessin du chiffre).
    const { kit } = f
    kit.box(ctx, x, y, tw, th, 16 * u, '#222229')
    ctx.save()
    ctx.beginPath()
    ctx.rect(x, y, tw, th / 2)
    ctx.clip()
    kit.box(ctx, x, y, tw, th, 16 * u, '#2c2c34')
    ctx.restore()
    ctx.font = `${size}px ${kit.fonts.bold}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#f6f0e0'
    ctx.fillText(prev, x + tw / 2, hinge + size * 0.03)
  } else {
    tileHalf(f, next, x, y, tw, th, true, size, 0)
    tileHalf(f, prev, x, y, tw, th, false, size, 0)
    const top = s < 0.5
    const sy = Math.max(0.001, top ? Math.cos(s * Math.PI) : -Math.cos(s * Math.PI))
    ctx.save()
    ctx.translate(0, hinge)
    ctx.scale(1, sy)
    ctx.translate(0, -hinge)
    tileHalf(f, top ? prev : next, x, y, tw, th, top, size, 0.4 * (1 - sy))
    ctx.restore()
  }
  ctx.fillStyle = '#0b0b0e'
  ctx.fillRect(x, hinge - 2 * u, tw, 4 * u)
}

function drawBientot(f: FxFrame): void {
  const { ctx, w, h, lt, kit } = f
  const { clamp, easeOut, easeBack, fonts } = kit
  const u = w / 1080
  const [rawLabel = 'OUVERTURE', rawNum = '3', rawUnit = 'jours'] = lines(f, ['OUVERTURE', '3', 'jours'])
  const label = rawLabel.toLocaleUpperCase('fr-FR')
  const chars = Array.from(rawNum.toLocaleUpperCase('fr-FR')).slice(0, 6)
  const n = Math.max(1, chars.length)
  const single = rawNum.trim() === '1' || rawNum.trim() === '0'
  const unit = (single ? rawUnit.replace(/^jours$/i, 'jour') : rawUnit).toLocaleUpperCase('fr-FR')
  const gap = 16 * u
  const tw = Math.min(n <= 2 ? 240 * u : 190 * u, (w * 0.68 - (n - 1) * gap) / n)
  const th = tw * 1.38
  const rowW = n * tw + (n - 1) * gap
  const bw = clamp(rowW + 140 * u, 560 * u, w * 0.8)
  const labelSize = fit(f, [label], fonts.bold, (bw - 120 * u) / 1.3, 46 * u)
  const unitSize = unit ? fit(f, [unit], fonts.bold, (bw - 160 * u) / 1.3, 50 * u) : 0
  const padV = 44 * u
  const bh = padV + labelSize * 1.1 + 34 * u + th + (unit ? 34 * u + unitSize * 1.1 : 0) + padV
  const cx = w * CX
  const cy = centerY(h, bh)
  const F = 5
  const tau = 0.12
  kit.place(
    f,
    cx,
    cy + (1 - easeOut(lt / 0.45)) * 70 * u,
    0.9 + 0.1 * easeBack(lt / 0.4),
    0,
    clamp(lt / 0.12) * kit.fadeOut(f, 0.3),
    () => {
      const left = -bw / 2
      const top = -bh / 2
      kit.shadow(ctx, 34 * u, 14 * u, 'rgba(0,0,0,.5)')
      kit.box(ctx, left, top, bw, bh, 34 * u, '#131318')
      kit.noShadow(ctx)
      kit.rr(ctx, left + 2 * u, top + 2 * u, bw - 4 * u, bh - 4 * u, 33 * u)
      ctx.strokeStyle = '#2d2d36'
      ctx.lineWidth = 4 * u
      ctx.stroke()
      // Vis aux quatre coins, et deux voyants qui clignotent.
      ctx.fillStyle = '#3b3b44'
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as Pt[]) {
        ctx.beginPath()
        ctx.arc(sx * (bw / 2 - 26 * u), sy * (bh / 2 - 26 * u), 7 * u, 0, TAU)
        ctx.fill()
      }
      ctx.fillStyle = `rgba(255,183,3,${0.35 + 0.65 * (Math.floor(lt * 2.4) % 2)})`
      for (const sx of [-1, 1]) {
        ctx.beginPath()
        ctx.arc(sx * (bw / 2 - 60 * u), top + 26 * u, 6 * u, 0, TAU)
        ctx.fill()
      }
      // Titre en lettres espacées, couleur ambre.
      ctx.font = `${labelSize}px ${fonts.bold}`
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#ffb703'
      const ly = top + padV + labelSize * 0.55
      trackedText(ctx, label, 0, ly, labelSize * 0.18, bw - 120 * u)
      // Palettes : chaque caractère défile jusqu'à sa valeur.
      const ty = top + padV + labelSize * 1.1 + 34 * u
      const size = th * 0.78
      chars.forEach((c, j) => {
        const x = -rowW / 2 + j * (tw + gap)
        const u2 = (lt - 0.5 - j * 0.14) / tau
        let prev = cycleChar(c, F)
        let next = prev
        let s = -1
        if (u2 >= F) {
          prev = c
          next = c
        } else if (u2 >= 0) {
          const m = Math.floor(u2)
          prev = cycleChar(c, F - m)
          next = cycleChar(c, F - m - 1)
          s = u2 - m
        }
        flipTile(f, x, ty, tw, th, size, prev, next, s)
      })
      if (unit) {
        ctx.font = `${unitSize}px ${fonts.bold}`
        ctx.fillStyle = '#ffb703'
        trackedText(ctx, unit, 0, ty + th + 34 * u + unitSize * 0.55, unitSize * 0.2, bw - 160 * u)
      }
    },
  )
}

// ---------- 10. Offre limitée : jauge de stock ----------

function drawOffre(f: FxFrame): void {
  const { ctx, w, h, lt, kit } = f
  const { clamp, easeOut, easeBack, easeInOut, fonts, colors } = kit
  const u = w / 1080
  const [head = 'Plus que 5 !', offer = ''] = lines(f, ['Plus que 5 !', 'Menu étudiant offert'])
  const m = /\d+/.exec(head)
  const n = m ? Number.parseInt(m[0], 10) : 0
  const counting = !!m && n > 0
  const cap = Math.max(20, n * 2)
  const frac = counting ? clamp(n / cap, 0.06, 0.5) : 0.2
  const drain = easeInOut((lt - 0.55) / 1.5)
  const level = lerp(1, frac, drain)
  const shown = counting ? Math.round(lerp(cap, n, drain)) : n
  const text = counting ? head.replace(/\d+/, String(shown)) : head
  const widest = counting ? head.replace(/\d+/, String(cap)) : head
  const cw = w * 0.8
  const pad = 42 * u
  const hs = fit(f, [head, widest], fonts.bold, cw - pad * 2 - 20 * u, 118 * u)
  const barH = 72 * u
  const pillH = 92 * u
  const ch = pad + 18 * u + hs * 1.15 + 30 * u + barH + (offer ? 34 * u + pillH : 0) + pad
  const cx = w * CX
  const cy = centerY(h, ch, 0.6)
  const after = lt - 2.05
  const decay = after > 0 ? Math.max(0, 1 - after / 0.8) : 0
  const flash = after > 0 && after < 1.2 ? Math.abs(Math.sin(after * 9)) * Math.max(0, 1 - after / 1.2) : 0
  kit.place(
    f,
    cx,
    cy + (1 - easeOut(lt / 0.45)) * 70 * u,
    0.9 + 0.1 * easeBack(lt / 0.4),
    0,
    clamp(lt / 0.12) * kit.fadeOut(f, 0.3),
    () => {
      const left = -cw / 2
      const top = -ch / 2
      kit.shadow(ctx, 34 * u, 14 * u, 'rgba(0,0,0,.45)')
      kit.box(ctx, left, top, cw, ch, 38 * u, '#17171b')
      kit.noShadow(ctx)
      // Languette « OFFRE LIMITÉE » à cheval sur le bord haut.
      ctx.font = `${27 * u}px ${fonts.bold}`
      const tag = 'OFFRE LIMITÉE'
      const tagW = ctx.measureText(tag).width + 18 * u * 2 + 12 * u
      kit.box(ctx, left + pad, top - 24 * u, tagW, 48 * u, 24 * u, PROMO_RED)
      ctx.fillStyle = CREAM
      ctx.textBaseline = 'middle'
      trackedText(ctx, tag, left + pad + tagW / 2, top + 1 * u, 3 * u, tagW - 20 * u)
      // Phrase d'alerte : le nombre décompte avec la jauge.
      let y = top + pad + 18 * u
      ctx.save()
      ctx.translate(0, y + hs * 0.575)
      ctx.rotate(Math.sin(after * 34) * decay * 1.6 * RAD)
      const pulse = 1 + 0.05 * Math.sin(after * 10) * decay
      ctx.scale(pulse, pulse)
      ctx.font = `${hs}px ${fonts.bold}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = CREAM
      ctx.fillText(text, 0, 0)
      ctx.restore()
      y += hs * 1.15 + 30 * u
      // Jauge : piste, remplissage qui change de couleur, graduations.
      const bx = left + pad
      const bwid = cw - pad * 2
      kit.box(ctx, bx, y, bwid, barH, barH / 2, '#2b2b33')
      ctx.save()
      kit.rr(ctx, bx, y, bwid, barH, barH / 2)
      ctx.clip()
      const col =
        level >= 0.5
          ? mix([255, 183, 3], [47, 191, 113], (level - 0.5) / 0.5)
          : mix([230, 57, 70], [255, 183, 3], level / 0.5)
      ctx.fillStyle = col
      ctx.fillRect(bx, y, bwid * level, barH)
      ctx.fillStyle = 'rgba(255,255,255,.2)'
      ctx.fillRect(bx, y, bwid * level, barH * 0.4)
      if (flash > 0) {
        ctx.fillStyle = `rgba(255,255,255,${0.5 * flash})`
        ctx.fillRect(bx, y, bwid * level, barH)
      }
      ctx.fillStyle = 'rgba(0,0,0,.35)'
      for (let i = 1; i < 20; i++) ctx.fillRect(bx + (bwid * i) / 20 - 1.5 * u, y, 3 * u, barH)
      ctx.restore()
      kit.rr(ctx, bx, y, bwid, barH, barH / 2)
      ctx.strokeStyle = '#3d3d47'
      ctx.lineWidth = 3 * u
      ctx.stroke()
      y += barH + 34 * u
      // Offre dans une pastille jaune qui pop.
      if (offer) {
        const k = easeBack((lt - 0.95) / 0.35)
        if (k > 0.02) {
          const ps = fit(f, [offer], fonts.bold, cw - pad * 2 - 90 * u, 44 * u)
          ctx.font = `${ps}px ${fonts.bold}`
          const pw = Math.min(cw - pad * 2, ctx.measureText(offer).width + 80 * u)
          ctx.save()
          ctx.translate(0, y + pillH / 2)
          ctx.scale(k, k)
          ctx.rotate(-1.5 * RAD)
          kit.box(ctx, -pw / 2, -pillH / 2, pw, pillH, pillH / 2, colors.yellow)
          ctx.fillStyle = colors.ink
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(offer, 0, ps * 0.03, pw - 40 * u)
          ctx.restore()
        }
      }
    },
  )
}

// ---------- 11. Carte fidélité ----------

/** Petit paquet-cadeau centré sur (x, y), de côté `g`. */
function gift(f: FxFrame, x: number, y: number, g: number): void {
  const { ctx, kit } = f
  const u = f.w / 1080
  kit.box(ctx, x - g / 2, y - g * 0.2, g, g * 0.62, 6 * u, '#e63946')
  kit.box(ctx, x - g * 0.58, y - g * 0.38, g * 1.16, g * 0.24, 5 * u, '#c92a39')
  ctx.fillStyle = '#ffd166'
  ctx.fillRect(x - g * 0.07, y - g * 0.38, g * 0.14, g * 0.8)
  for (const s of [-1, 1]) {
    ctx.beginPath()
    ctx.ellipse(x + s * g * 0.2, y - g * 0.5, g * 0.19, g * 0.11, s * -0.45, 0, TAU)
    ctx.fill()
  }
}

function drawFidelite(f: FxFrame): void {
  const { ctx, w, h, lt, kit } = f
  const { clamp, easeOut, easeBack, fonts, colors } = kit
  const u = w / 1080
  const [title = 'Carte fidélité', rawFilled = '7', rawTotal = '10', reward = '1 café offert'] = lines(f, [
    'Carte fidélité',
    '7',
    '10',
    '1 café offert',
  ])
  const nt = Number.parseInt(rawTotal, 10)
  const total = Number.isFinite(nt) ? clamp(nt, 3, 12) : 10
  const nf = Number.parseInt(rawFilled, 10)
  const filled = Number.isFinite(nf) ? clamp(nf, 0, total) : 7
  const cols = total <= 6 ? total : Math.ceil(total / 2)
  const rowsN = Math.ceil(total / cols)
  const cw = w * 0.8
  const pad = 40 * u
  const gap = 16 * u
  const cs = Math.min((cw - pad * 2 - (cols - 1) * gap) / cols, 150 * u)
  const gridW = cols * cs + (cols - 1) * gap
  const gridH = rowsN * cs + (rowsN - 1) * gap
  const headH = 70 * u
  const rewardH = reward ? 26 * u + 78 * u : 0
  const ch = pad + headH + 20 * u + gridH + rewardH + pad
  const cx = w * CX
  const cy = centerY(h, ch)
  const step = Math.min(0.28, (f.d * 0.55) / Math.max(1, filled))
  const t0 = 0.55
  let landed = 0
  for (let i = 0; i < filled; i++) if (lt >= t0 + i * step + 0.14) landed++
  kit.place(
    f,
    cx,
    cy + (1 - easeOut(lt / 0.45)) * 70 * u,
    0.9 + 0.1 * easeBack(lt / 0.4),
    -1.5,
    clamp(lt / 0.12) * kit.fadeOut(f, 0.3),
    () => {
      const left = -cw / 2
      const top = -ch / 2
      kit.shadow(ctx, 34 * u, 14 * u, 'rgba(0,0,0,.38)')
      kit.box(ctx, left, top, cw, ch, 36 * u, '#fff7e6')
      kit.noShadow(ctx)
      kit.rr(ctx, left + 14 * u, top + 14 * u, cw - 28 * u, ch - 28 * u, 26 * u)
      ctx.setLineDash([12 * u, 9 * u])
      ctx.strokeStyle = '#e0cfa6'
      ctx.lineWidth = 3 * u
      ctx.stroke()
      ctx.setLineDash([])
      // En-tête : titre à gauche, compteur de tampons à droite.
      const cnt = `${landed}/${total}`
      ctx.font = `${44 * u}px ${fonts.bold}`
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'right'
      ctx.fillStyle = TEAL
      ctx.fillText(cnt, left + cw - pad, top + pad + headH / 2)
      const cntW = ctx.measureText(cnt).width
      const ts = fit(f, [title], fonts.bold, cw - pad * 2 - cntW - 30 * u, 56 * u)
      ctx.font = `${ts}px ${fonts.bold}`
      ctx.textAlign = 'left'
      ctx.fillStyle = colors.ink
      ctx.fillText(title, left + pad, top + pad + headH / 2)
      // Grille de cases : tampons, puis le cadeau dans la dernière.
      const gx = -gridW / 2
      const gy = top + pad + headH + 20 * u
      for (let i = 0; i < total; i++) {
        const col = i % cols
        const row = Math.floor(i / cols)
        const x = gx + col * (cs + gap)
        const y = gy + row * (cs + gap)
        const ccx = x + cs / 2
        const ccy = y + cs / 2
        const last = i === total - 1
        const ts2 = t0 + i * step
        const stamped = i < filled
        kit.box(ctx, x, y, cs, cs, 22 * u, last ? '#fff0d4' : '#fffaf0')
        kit.rr(ctx, x, y, cs, cs, 22 * u)
        ctx.setLineDash([9 * u, 7 * u])
        ctx.strokeStyle = last ? '#e0a526' : '#d6c9a8'
        ctx.lineWidth = 3 * u
        ctx.stroke()
        ctx.setLineDash([])
        if (last) {
          const unlocked = filled >= total && lt > ts2 + 0.2
          const pz = 1 + (unlocked ? 0.08 * Math.sin(lt * 7) : 0)
          gift(f, ccx, ccy + cs * 0.04, cs * 0.5 * pz)
          if (unlocked) sparkle(ctx, ccx + cs * 0.36, ccy - cs * 0.34, cs * 0.14 * (0.6 + 0.4 * Math.sin(lt * 9)), '#ffb703')
        } else if (!stamped) {
          ctx.font = `${cs * 0.3}px ${fonts.bold}`
          ctx.textAlign = 'center'
          ctx.fillStyle = '#d9cfb6'
          ctx.fillText(String(i + 1), ccx, ccy)
        }
        if (stamped && !last) {
          const p = (lt - ts2) / 0.32
          if (p > 0) {
            const sc = 1 + 0.75 * (1 - easeBack(p))
            const rot = (kit.rnd(i, 41) - 0.5) * 30 * RAD
            const dx = (kit.rnd(i, 42) - 0.5) * 8 * u
            const dy = (kit.rnd(i, 43) - 0.5) * 8 * u
            const a0 = ctx.globalAlpha
            ctx.save()
            ctx.translate(ccx + dx, ccy + dy)
            // Onde d'impact.
            const q = clamp((p - 0.3) / 0.7)
            if (q > 0 && q < 1) {
              ctx.globalAlpha = a0 * 0.35 * (1 - q)
              ctx.strokeStyle = '#2b3a8f'
              ctx.lineWidth = 4 * u
              ctx.beginPath()
              ctx.arc(0, 0, cs * 0.4 * (1 + 0.5 * q), 0, TAU)
              ctx.stroke()
            }
            ctx.globalAlpha = a0 * clamp(p * 5) * (0.78 + 0.2 * kit.rnd(i, 44))
            ctx.rotate(rot)
            ctx.scale(sc, sc)
            ctx.strokeStyle = '#2b3a8f'
            ctx.fillStyle = '#2b3a8f'
            ctx.lineWidth = cs * 0.045
            ctx.beginPath()
            ctx.arc(0, 0, cs * 0.38, 0, TAU)
            ctx.stroke()
            ctx.lineWidth = cs * 0.02
            ctx.setLineDash([cs * 0.06, cs * 0.05])
            ctx.beginPath()
            ctx.arc(0, 0, cs * 0.3, 0, TAU)
            ctx.stroke()
            ctx.setLineDash([])
            starPath(ctx, 0, 0, cs * 0.2, cs * 0.09)
            ctx.fill()
            ctx.restore()
          }
        }
      }
      // Cadeau à la clé.
      if (reward) {
        const ry = gy + gridH + 26 * u
        const rhgt = 78 * u
        const rs = fit(f, [reward], fonts.bold, cw - pad * 2 - 200 * u, 42 * u)
        ctx.font = `${rs}px ${fonts.bold}`
        const rw = Math.min(cw - pad * 2, ctx.measureText(reward).width + 150 * u)
        kit.box(ctx, -rw / 2, ry, rw, rhgt, rhgt / 2, TEAL)
        gift(f, -rw / 2 + 52 * u, ry + rhgt / 2 + 2 * u, 38 * u)
        ctx.fillStyle = CREAM
        ctx.textAlign = 'left'
        ctx.textBaseline = 'middle'
        ctx.fillText(reward, -rw / 2 + 92 * u, ry + rhgt / 2 + 2 * u, rw - 120 * u)
      }
    },
  )
}

// ---------- 12. Coup de cœur : rosette et ruban ----------

function drawCoeur(f: FxFrame): void {
  const { ctx, w, h, lt, kit } = f
  const { clamp, easeOut, easeBack, fonts } = kit
  const u = w / 1080
  const [rawTop = 'COUP DE CŒUR', sub = ''] = lines(f, ['COUP DE CŒUR', 'du patron'])
  const top = rawTop.toLocaleUpperCase('fr-FR')
  const R = 205 * u
  const s0 = fit(f, [top], fonts.bold, 590 * u, 90 * u)
  const s1 = sub ? fit(f, [sub], fonts.marker, 520 * u, 60 * u) : 0
  ctx.font = `${s0}px ${fonts.bold}`
  const bw = clamp(ctx.measureText(top).width + 120 * u, 500 * u, 700 * u)
  const bh = (sub ? 182 : 130) * u
  const tail = 84 * u
  const drop = 32 * u
  const k = easeBack(lt / 0.5)
  const al = clamp(lt / 0.08) * kit.fadeOut(f, 0.3)
  const sway = clamp((lt - 0.5) / 0.5) * Math.sin(lt * 2.2) * 4
  const angle = -22 * (1 - easeBack(lt / 0.6)) + sway
  // Rosette en haut, ruban qui chevauche son bas ; le groupe est centré sur l'origine du repère.
  const rc = (0.22 * R - 8 * u - drop - bh / 2) / 2 // centre de la rosette
  const by = rc + R * 0.88 + 8 * u // centre du ruban
  const kx = easeOut((lt - 0.3) / 0.4)
  kit.place(f, w * CX, centerY(h, 1.98 * R + 8 * u + drop + bh / 2), k, angle, al, () => {
    // Rosette : couronne de godrons dorés, disque, cœur sur fond rouge.
    kit.shadow(ctx, 26 * u, 12 * u, 'rgba(0,0,0,.4)')
    ctx.fillStyle = '#e8a90c'
    ctx.beginPath()
    ctx.arc(0, rc, R * 1.0, 0, TAU)
    ctx.fill()
    kit.noShadow(ctx)
    for (let i = 0; i < 24; i++) {
      const a = (i * TAU) / 24
      ctx.beginPath()
      ctx.arc(Math.cos(a) * R * 0.9, rc + Math.sin(a) * R * 0.9, R * 0.2, 0, TAU)
      ctx.fill()
    }
    ctx.beginPath()
    ctx.arc(0, rc, R * 0.95, 0, TAU)
    ctx.fill()
    const g = ctx.createRadialGradient(-R * 0.3, rc - R * 0.35, R * 0.1, 0, rc, R * 0.95)
    g.addColorStop(0, '#ffe58f')
    g.addColorStop(1, '#e0a100')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(0, rc, R * 0.95, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = '#fff3c4'
    ctx.lineWidth = 4 * u
    ctx.beginPath()
    ctx.arc(0, rc, R * 0.82, 0, TAU)
    ctx.stroke()
    ctx.fillStyle = '#d62839'
    ctx.beginPath()
    ctx.arc(0, rc, R * 0.7, 0, TAU)
    ctx.fill()
    ctx.setLineDash([8 * u, 8 * u])
    ctx.strokeStyle = 'rgba(255,243,196,.8)'
    ctx.lineWidth = 3 * u
    ctx.beginPath()
    ctx.arc(0, rc, R * 0.6, 0, TAU)
    ctx.stroke()
    ctx.setLineDash([])
    kit.heart(ctx, 0, rc - R * 0.04, R * 0.85, CREAM)
    // Reflet qui balaie la rosette.
    if (lt > 0.8) {
      const phase = ((lt - 0.8) % 1.8) / 1.8
      if (phase < 0.6) {
        ctx.save()
        ctx.beginPath()
        ctx.arc(0, rc, R * 0.95, 0, TAU)
        ctx.clip()
        ctx.translate(0, rc)
        ctx.rotate(0.45)
        ctx.fillStyle = 'rgba(255,255,255,.38)'
        ctx.fillRect(lerp(-R * 1.6, R * 1.6, phase / 0.6), -R * 1.6, R * 0.2, R * 3.2)
        ctx.restore()
      }
    }
    // Ruban : queues d'aronde et plis derrière, puis la bande qui se déroule.
    ctx.save()
    ctx.translate(0, by)
    ctx.scale(Math.max(0.001, kx), 1)
    const hb = bh / 2
    for (const s of [-1, 1]) {
      const x0 = s * (bw / 2 - 30 * u)
      const x1 = s * (bw / 2 + tail - 30 * u)
      ctx.fillStyle = '#9c1523'
      ctx.beginPath()
      ctx.moveTo(x0, -hb + drop)
      ctx.lineTo(x1, -hb + drop)
      ctx.lineTo(x1 - s * 30 * u, drop)
      ctx.lineTo(x1, hb + drop)
      ctx.lineTo(x0, hb + drop)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = '#6e0d18'
      ctx.beginPath()
      ctx.moveTo(s * (bw / 2 - 30 * u), hb + drop)
      ctx.lineTo(s * (bw / 2), hb)
      ctx.lineTo(s * (bw / 2 - 30 * u), hb)
      ctx.closePath()
      ctx.fill()
    }
    kit.shadow(ctx, 18 * u, 8 * u, 'rgba(0,0,0,.35)')
    ctx.fillStyle = '#cf2335'
    ctx.fillRect(-bw / 2, -hb, bw, bh)
    kit.noShadow(ctx)
    ctx.setLineDash([10 * u, 7 * u])
    ctx.strokeStyle = 'rgba(255,243,196,.75)'
    ctx.lineWidth = 3 * u
    ctx.strokeRect(-bw / 2 + 12 * u, -hb + 12 * u, bw - 24 * u, bh - 24 * u)
    ctx.setLineDash([])
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = CREAM
    ctx.font = `${s0}px ${fonts.bold}`
    ctx.fillText(top, 0, sub ? -bh * 0.17 : 0, bw - 90 * u)
    if (sub) {
      ctx.font = `${s1}px ${fonts.marker}`
      ctx.fillStyle = '#ffe58f'
      ctx.fillText(sub, 0, bh * 0.22, bw - 100 * u)
    }
    ctx.restore()
    // Étincelles autour de la rosette.
    for (let i = 0; i < 5; i++) {
      const a = (-150 + i * 62) * RAD
      const r = R * (1.2 + 0.1 * (i % 2))
      sparkle(ctx, Math.cos(a) * r, rc + Math.sin(a) * r, R * 0.12 * (0.5 + 0.5 * Math.sin(lt * 6 + i * 1.9)), '#fff3b0')
    }
  })
}

// ---------- le pack ----------

const pack: EffectPack = {
  api: 1,
  id: 'commercants',
  name: 'Commerçants',
  version: '1.0.0',
  description: 'Douze effets pour les boutiques : promo, enseigne, ardoise, horaires, avis, carte de fidélité…',
  groups: [
    { id: 'promos', label: 'Promos et offres' },
    { id: 'infos', label: 'Infos pratiques' },
    { id: 'avis', label: 'Confiance' },
  ],
  effects: [
    {
      id: 'promo',
      label: 'Promo',
      group: 'promos',
      person: false,
      duration: 3,
      text: { value: '-20 %|cette semaine', hint: 'Le rabais, puis une ligne en dessous (séparées par |)' },
      draw: drawPromo,
    },
    {
      id: 'nouveau',
      label: 'Nouveau !',
      group: 'promos',
      person: false,
      duration: 3,
      text: { value: 'NOUVEAU', hint: 'Un mot, puis éventuellement une petite ligne sous le mot' },
      draw: drawNouveau,
    },
    {
      id: 'ouvert',
      label: 'Ouvert',
      group: 'infos',
      person: false,
      duration: 4,
      text: { value: "OUVERT|jusqu'à 19 h", hint: "Le mot de l'enseigne, puis la ligne d'horaire" },
      draw: drawOuvert,
    },
    {
      id: 'etiquette-prix',
      label: 'Étiquette prix',
      group: 'promos',
      person: false,
      duration: 3.5,
      text: { value: 'Tarte aux fraises|4,50 €', hint: 'Le produit, puis le prix' },
      draw: drawPrix,
    },
    {
      id: 'menu-du-jour',
      label: 'Menu du jour',
      group: 'infos',
      person: false,
      duration: 4,
      text: {
        value: 'MENU DU JOUR|Velouté de saison|Poulet rôti, frites|Tarte maison|14,90 €',
        hint: 'Le titre, les plats (un par ligne), puis le prix',
      },
      draw: drawMenu,
    },
    {
      id: 'horaires',
      label: 'Horaires',
      group: 'infos',
      person: false,
      duration: 4,
      text: {
        value: 'Lun::Fermé|Mar::9h-19h|Mer::9h-19h|Jeu::9h-19h|Ven::9h-19h|Sam::9h-18h|Dim::9h-13h',
        hint: 'Un jour par ligne, au format Jour::horaire',
      },
      draw: drawHoraires,
    },
    {
      id: 'avis',
      label: 'Avis clients',
      group: 'avis',
      person: false,
      duration: 3.5,
      text: { value: 'Accueil au top !|Marie L.', hint: 'Le commentaire, puis le prénom' },
      draw: drawAvis,
    },
    {
      id: 'adresse',
      label: 'Adresse',
      group: 'infos',
      person: false,
      duration: 3.5,
      text: { value: "Chez Marie|12 rue de l'Église, Conflans", hint: "Le nom de la boutique, puis l'adresse" },
      draw: drawAdresse,
    },
    {
      id: 'bientot',
      label: 'Bientôt ouvert',
      group: 'infos',
      person: false,
      duration: 3.5,
      text: { value: 'OUVERTURE|3|jours', hint: 'Le titre, le nombre de jours, puis l’unité' },
      draw: drawBientot,
    },
    {
      id: 'offre-limitee',
      label: 'Offre limitée',
      group: 'promos',
      person: false,
      duration: 3.5,
      text: { value: 'Plus que 5 !|Menu étudiant offert', hint: "La phrase d'alerte (avec un nombre), puis l'offre" },
      draw: drawOffre,
    },
    {
      id: 'fidelite',
      label: 'Carte fidélité',
      group: 'promos',
      person: false,
      duration: 4,
      text: {
        value: 'Carte fidélité|7|10|1 café offert',
        hint: 'Le titre, les tampons déjà posés, le nombre de cases, puis le cadeau',
      },
      draw: drawFidelite,
    },
    {
      id: 'coup-de-coeur',
      label: 'Coup de cœur',
      group: 'avis',
      person: false,
      duration: 3,
      text: { value: 'COUP DE CŒUR|du patron', hint: 'Le mot sur le ruban, puis une petite ligne dessous' },
      draw: drawCoeur,
    },
  ],
}

export default pack
