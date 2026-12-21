// Pack « Textes animés » : 12 effets de texte pour les vidéos de boutiques, cafés et boulangeries.
// Titres (bandeau défilant, vague, lettres qui tombent, néon, machine à écrire, titre de film),
// chiffres (barre de progression, compteur, jauge ronde) et bulles (BD, autocollant, appel à l'action).
// Tous se dessinent devant l'image, sans détourage, dans la zone lisible (x 4-86 %, y 14-78 %),
// plutôt dans le tiers inférieur : le visage (tiers supérieur, au centre) reste libre.
// Toutes les aides viennent de `f.kit` ; les effets sont purs : tout dépend de `f.lt`, `f.d`, `f.w`, `f.h`.
import type { EffectPack, FxFrame } from '../montageEffects'

type Ctx = CanvasRenderingContext2D
type RGB = [number, number, number]

const TAU = Math.PI * 2
const RAD = Math.PI / 180
/** Centre horizontal de la zone lisible (4 % à 86 % de la largeur). */
const CX = 0.45

// Palette de ce pack (en composantes, pour pouvoir mélanger et régler la transparence).
const CREAM: RGB = [250, 246, 233]
const YELLOW: RGB = [255, 214, 10]
const ORANGE: RGB = [255, 138, 61]
const RED: RGB = [228, 32, 44]
const GREEN: RGB = [34, 197, 94]
const INK: RGB = [23, 23, 27]
const PINK: RGB = [255, 45, 149]

// ---------- aides communes ----------

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
/** Élément d'un tableau, ou 0 s'il n'existe pas (pour rester sûr même avec un texte vide). */
const at = (a: number[], i: number): number => a[i] ?? 0

/** Couleur CSS d'une composante RGB, avec une transparence. */
function css(c: RGB, a = 1): string {
  return `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`
}

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
}

/** Le texte saisi, ou la valeur de repli s'il est vide. */
function textOf(f: FxFrame, fallback: string): string {
  return f.kit.splitLines(f.text).length ? f.text : fallback
}

/** Les polices du Studio sont-elles chargées ? Tant qu'elles ne le sont pas, les mesures seraient fausses : pas de cache. */
const fontsReady = (): boolean => typeof document !== 'undefined' && document.fonts?.status === 'loaded'

const sizeCache = new Map<string, number>()
const wrapCache = new Map<string, { size: number; lines: string[] }>()
const unitCache = new Map<string, number>()

/** Taille de police telle que la plus longue ligne tienne dans `maxW`, sans jamais déborder (mesures mémorisées). */
function fit(f: FxFrame, lines: string[], family: string, maxW: number, start: number, weight = ''): number {
  const { ctx, kit } = f
  const key = fontsReady() ? `${family}|${weight}|${maxW.toFixed(1)}|${start.toFixed(1)}|${lines.join('\n')}` : ''
  const hit = key ? sizeCache.get(key) : undefined
  if (hit !== undefined) return hit
  let size = kit.fitSize(ctx, lines, family, maxW, start, weight)
  ctx.font = `${weight} ${size}px ${family}`.trim()
  const widest = lines.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0)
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
  const min = start * 0.4
  let out: string[] = []
  // Un texte de 1 à 3 mots tient souvent sur une seule ligne en réduisant un peu la police (≤ 30 %) :
  // mieux vaut cela qu'un mot seul sur la deuxième ligne (« Miam » puis « ! »).
  const shortText = text.trim().split(/\s+/).length <= 3
  for (let s = start; shortText && s >= start * 0.7; s = Math.floor(s * 0.95)) {
    ctx.font = `${weight} ${s}px ${family}`.trim()
    if (ctx.measureText(text).width <= maxW) {
      const one = { size: s, lines: [text] }
      if (key) {
        if (wrapCache.size > 100) wrapCache.clear()
        wrapCache.set(key, one)
      }
      return one
    }
  }
  for (;;) {
    ctx.font = `${weight} ${size}px ${family}`.trim()
    out = kit.wrapLines(ctx, text, maxW)
    const widest = out.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0)
    if ((out.length <= maxLines && widest <= maxW) || size <= min) {
      // Dernier recours : un mot plus long que la ligne est réduit pour tenir.
      if (widest > maxW && widest > 0) size = Math.max(1, (size * maxW) / widest)
      break
    }
    size = Math.floor(size * 0.93)
  }
  ctx.font = `${weight} ${size}px ${family}`.trim()
  if (out.length === 2) {
    // Deux lignes : on cherche la coupure qui les équilibre le mieux (pas de mot seul sur la deuxième ligne).
    const words = text.split(/\s+/).filter(Boolean)
    let bestW = out.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0)
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(' ')
      const b = words.slice(i).join(' ')
      const m = Math.max(ctx.measureText(a).width, ctx.measureText(b).width)
      if (m < bestW) {
        bestW = m
        out = [a, b]
      }
    }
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

/**
 * Un bloc de texte qui tient dans `maxW` : les lignes saisies (séparées par « | ») si elles sont plusieurs,
 * sinon le texte est coupé aux espaces. Renvoie la taille de police commune et les lignes.
 */
function block(
  f: FxFrame,
  text: string,
  family: string,
  weight: string,
  maxW: number,
  start: number,
  maxLines: number,
): { size: number; lines: string[] } {
  const given = f.kit.splitLines(text).map((s) => s.slice(0, 80))
  if (given.length >= 2) {
    const lines = given.slice(0, maxLines)
    return { size: fit(f, lines, family, maxW, start, weight), lines }
  }
  return fitWrap(f, given[0] ?? '', family, weight, maxW, start, maxLines)
}

/** Largeur d'un caractère pour une police de 1 pixel (mesure mémorisée). La police du contexte est conservée. */
function unitW(ctx: Ctx, family: string, weight: string, ch: string): number {
  const key = `${weight}|${family}|${ch}`
  const hit = unitCache.get(key)
  if (hit !== undefined) return hit
  const prev = ctx.font
  ctx.font = `${weight} 100px ${family}`.trim()
  const v = ctx.measureText(ch).width / 100
  ctx.font = prev // la police du dessin en cours reste celle que l'effet a réglée
  if (fontsReady()) {
    if (unitCache.size > 800) unitCache.clear()
    unitCache.set(key, v)
  }
  return v
}

/** Une ligne découpée lettre à lettre : position (bord gauche) et largeur de chaque caractère. */
interface Run {
  chars: string[]
  w: number[]
  x: number[]
  total: number
}

function runOf(ctx: Ctx, text: string, family: string, weight: string, size: number, tracking = 0): Run {
  const chars = Array.from(text)
  const w = chars.map((c) => unitW(ctx, family, weight, c) * size)
  const x: number[] = []
  let acc = 0
  for (let i = 0; i < chars.length; i++) {
    x.push(acc)
    acc += at(w, i) + tracking
  }
  return { chars, w, x, total: Math.max(0, acc - (chars.length ? tracking : 0)) }
}

/** Texte avec contour sombre et ombre portée (l'ombre ne vient que du contour, pour rester nette). */
function inked(
  f: FxFrame,
  text: string,
  x: number,
  y: number,
  fill: string | CanvasGradient,
  line: string,
  lw: number,
  blur: number,
  dy: number,
): void {
  const { ctx, kit } = f
  ctx.lineJoin = 'round'
  ctx.miterLimit = 2
  kit.shadow(ctx, blur, dy, 'rgba(0,0,0,.5)')
  if (lw > 0) {
    ctx.lineWidth = lw
    ctx.strokeStyle = line
    ctx.strokeText(text, x, y)
    kit.noShadow(ctx)
  }
  ctx.fillStyle = fill
  ctx.fillText(text, x, y)
  kit.noShadow(ctx)
}

/** Étoile à `n` branches. */
function starPath(ctx: Ctx, cx: number, cy: number, ro: number, ri: number, n = 5, rot = -Math.PI / 2): void {
  ctx.beginPath()
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? ri : ro
    const a = rot + (i * Math.PI) / n
    if (i) ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
    else ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
  }
  ctx.closePath()
}

/** Losange de demi-diagonale `r`. */
function diamond(ctx: Ctx, cx: number, cy: number, r: number): void {
  ctx.beginPath()
  ctx.moveTo(cx, cy - r)
  ctx.lineTo(cx + r, cy)
  ctx.lineTo(cx, cy + r)
  ctx.lineTo(cx - r, cy)
  ctx.closePath()
}

/** Coche qui se dessine (`prog` de 0 à 1) dans un cercle de rayon `r`. */
function checkMark(ctx: Ctx, cx: number, cy: number, r: number, prog: number, lw: number, color: string): void {
  if (prog <= 0) return
  const ax = cx - r * 0.46
  const ay = cy + r * 0.02
  const bx = cx - r * 0.12
  const by = cy + r * 0.36
  const px = cx + r * 0.5
  const py = cy - r * 0.32
  const l1 = Math.hypot(bx - ax, by - ay)
  const l2 = Math.hypot(px - bx, py - by)
  const run = Math.min(1, prog) * (l1 + l2)
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = lw
  ctx.strokeStyle = color
  ctx.beginPath()
  ctx.moveTo(ax, ay)
  const s1 = Math.min(1, run / l1)
  ctx.lineTo(lerp(ax, bx, s1), lerp(ay, by, s1))
  if (run > l1) {
    const s2 = (run - l1) / l2
    ctx.lineTo(lerp(bx, px, s2), lerp(by, py, s2))
  }
  ctx.stroke()
  ctx.restore()
}

/** Entier avec une espace insécable tous les trois chiffres (12 500). */
const groups = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')

// ---------- 1. Bandeau défilant ----------

/** Bande colorée qui glisse depuis la gauche ; les phrases défilent de droite à gauche, séparées par des losanges. */
function drawBandeau(f: FxFrame): void {
  const { ctx, w, h, lt, d, kit } = f
  const u = w / 1080
  const parts = f.text
    .split(/•|\||\n/)
    .map((s) => s.trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, 12)
  const list = parts.length ? parts : ['Ouvert 7j/7', 'Fait maison', 'Produits locaux']

  const x0 = w * 0.04
  const bw = w * 0.82
  const bh = h * 0.075
  const y0 = h * 0.66
  const out = kit.fadeOut(f, 0.3)
  const kIn = kit.easeOut(lt / Math.min(0.55, d * 0.3))
  // La bande entre par la gauche et repart de la même façon en s'effaçant.
  const dx = -(1 - kIn) * (x0 + bw) - (1 - kit.easeInOut(out)) * bw * 0.5

  ctx.save()
  ctx.globalAlpha = kit.clamp(lt / 0.1) * out
  ctx.translate(dx, 0)
  const g = ctx.createLinearGradient(x0, 0, x0 + bw, 0)
  g.addColorStop(0, css(RED))
  g.addColorStop(1, css(ORANGE))
  kit.shadow(ctx, 24 * u, 10 * u, 'rgba(0,0,0,.4)')
  ctx.fillStyle = g
  kit.rr(ctx, x0, y0, bw, bh, bh * 0.3)
  ctx.fill()
  kit.noShadow(ctx)

  // Tout ce qui suit reste dans la bande.
  kit.rr(ctx, x0, y0, bw, bh, bh * 0.3)
  ctx.clip()
  const gloss = ctx.createLinearGradient(0, y0, 0, y0 + bh)
  gloss.addColorStop(0, 'rgba(255,255,255,.26)')
  gloss.addColorStop(0.5, 'rgba(255,255,255,.04)')
  gloss.addColorStop(1, 'rgba(0,0,0,.1)')
  ctx.fillStyle = gloss
  ctx.fillRect(x0, y0, bw, bh)
  ctx.fillStyle = 'rgba(255,240,200,.55)'
  ctx.fillRect(x0, y0 + bh * 0.09, bw, 2.5 * u)
  ctx.fillRect(x0, y0 + bh * 0.91 - 2.5 * u, bw, 2.5 * u)

  // Le ruban de texte : phrases et losanges, répétés sans fin.
  const size = bh * 0.46
  ctx.font = `${size}px ${kit.fonts.bold}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  const gap = bh * 0.5
  const dia = bh * 0.15
  const widths = list.map((s) => ctx.measureText(s).width)
  const cycle = Math.max(bw * 0.35, widths.reduce((s, v) => s + v + gap * 2 + dia * 2, 0))
  const startX = x0 + bw * 0.1 - lt * w * 0.2
  let x = x0 - cycle + ((((startX - x0) % cycle) + cycle) % cycle)
  const ym = y0 + bh * 0.53
  for (; x < x0 + bw; x += cycle) {
    let px = x
    list.forEach((s, i) => {
      kit.shadow(ctx, 5 * u, 3 * u, 'rgba(80,0,0,.45)')
      ctx.fillStyle = css(CREAM)
      ctx.fillText(s, px, ym)
      kit.noShadow(ctx)
      px += at(widths, i) + gap + dia
      ctx.fillStyle = css(YELLOW)
      diamond(ctx, px, y0 + bh * 0.5, dia)
      ctx.fill()
      px += dia + gap
    })
  }
  ctx.restore()
}

// ---------- 2. Texte en vague ----------

/** Les lettres entrent une à une, puis montent et descendent en vague ; dégradé crème vers jaune. */
function drawVague(f: FxFrame): void {
  const { ctx, w, h, lt, d, kit } = f
  const u = w / 1080
  const fam = kit.fonts.bold
  const { size, lines } = block(f, textOf(f, 'Bienvenue'), fam, '', w * 0.78, w * 0.2, 3)
  const lh = size * 1.12
  const top = h * 0.6 - (lines.length * lh) / 2
  const total = lines.reduce((s, l) => s + l.length, 0)
  const step = Math.min(0.085, (d * 0.3) / Math.max(1, total))
  const out = kit.fadeOut(f, 0.3)

  ctx.save()
  ctx.globalAlpha = out
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  let idx = 0
  lines.forEach((line, j) => {
    const run = runOf(ctx, line, fam, '', size)
    const left = w * CX - run.total / 2
    const y = top + lh * (j + 0.5)
    run.chars.forEach((ch, i) => {
      const n = idx++
      if (ch === ' ') return
      const t = lt - n * step
      if (t <= 0) return
      const e = kit.easeBack(t / 0.45)
      const ramp = kit.clamp((t - 0.2) / 0.3)
      // Onde qui voyage de lettre en lettre ; l'inclinaison suit la pente de la vague.
      const phase = lt * 4.6 - n * 0.62
      const dy = Math.sin(phase) * size * 0.11 * ramp
      const tilt = Math.cos(phase) * 0.07 * ramp
      const mid = total > 1 ? n / (total - 1) : 0
      const cTop = mixRgb(CREAM, YELLOW, mid * 0.85)
      const cBot = mixRgb(CREAM, YELLOW, Math.min(1, mid * 0.85 + 0.3))
      ctx.save()
      ctx.globalAlpha = out * kit.clamp(t / 0.15)
      ctx.translate(left + at(run.x, i) + at(run.w, i) / 2, y + dy + (1 - e) * size * 0.8)
      ctx.rotate(tilt)
      ctx.scale(Math.max(0, e), Math.max(0, e))
      ctx.font = `${size}px ${fam}`
      const g = ctx.createLinearGradient(0, -size * 0.5, 0, size * 0.5)
      g.addColorStop(0, css(cTop))
      g.addColorStop(1, css(cBot))
      // Au-delà d'une vingtaine de lettres, on renonce à l'ombre floue (une ombre par lettre coûte cher).
      inked(f, ch, 0, 0, g, 'rgba(70,35,0,.6)', size * 0.07, total > 20 ? 0 : 10 * u, total > 20 ? 3 * u : 6 * u)
      ctx.restore()
    })
  })
  ctx.restore()
}

// ---------- 3. Lettres qui tombent ----------

/**
 * Hauteur au-dessus du sol (en pixels) d'une lettre lâchée à l'instant 0 d'une hauteur `D` : elle tombe,
 * puis rebondit de moins en moins haut. Renvoie aussi l'arc de rebond en cours (-1 pendant la chute),
 * sa progression et le temps écoulé depuis le dernier contact avec le sol (-1 en l'air ou posée).
 */
function dropState(t: number, D: number, g: number, size: number): { y: number; k: number; p: number; since: number } {
  const fall = Math.sqrt((2 * D) / g)
  if (t < fall) return { y: D * (1 - (t / fall) ** 2), k: -1, p: t / fall, since: -1 }
  let rest = t - fall
  let peak = size * 0.85
  for (let k = 0; k < 4; k++) {
    const dur = 2 * Math.sqrt((2 * peak) / g)
    if (rest < dur) {
      const p = rest / dur
      return { y: peak * 4 * p * (1 - p), k, p, since: rest }
    }
    rest -= dur
    peak *= 0.4
  }
  return { y: 0, k: 4, p: 1, since: -1 }
}

const BOUNCE_COLORS: RGB[] = [YELLOW, CREAM, ORANGE, [255, 112, 150], [120, 220, 160]]

/** Les lettres tombent du haut l'une après l'autre, rebondissent sur un sol invisible et se posent. */
function drawLettres(f: FxFrame): void {
  const { ctx, w, h, lt, d, kit } = f
  const u = w / 1080
  const fam = kit.fonts.bold
  const sized = block(f, textOf(f, 'Bonjour'), fam, '', w * 0.8, w * 0.2, 3)
  const lines = sized.lines
  // La pile de lignes tient entre 44 % et 74 % de la hauteur : les lettres tombent sous le visage, même à trois lignes.
  const size = Math.min(sized.size, (h * 0.3) / (lines.length * 1.12))
  const lh = size * 1.12
  const ground0 = Math.max(h * 0.64, h * 0.44 + lines.length * lh)
  const total = lines.reduce((s, l) => s + l.length, 0)
  const step = Math.min(0.12, (d * 0.25) / Math.max(1, total))
  const g = h * 5.6
  const out = kit.fadeOut(f, 0.3)

  ctx.save()
  ctx.globalAlpha = out
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.lineJoin = 'round'
  let idx = 0
  lines.forEach((line, j) => {
    const run = runOf(ctx, line, fam, '', size)
    const left = w * CX - run.total / 2
    const ground = ground0 - (lines.length - 1 - j) * lh
    // Les lettres sont lâchées sous le visage (≈ 44 % de la hauteur), pas du haut de l'image.
    const D = Math.max(size * 0.8, ground - h * 0.44)
    run.chars.forEach((ch, i) => {
      const n = idx++
      if (ch === ' ') return
      const t = lt - n * step
      if (t <= 0) return
      const s = dropState(t, D, g, size)
      const xc = left + at(run.x, i) + at(run.w, i) / 2

      // Petite ombre sur le sol, de plus en plus nette quand la lettre approche.
      const near = kit.clamp(1 - s.y / (size * 2.5))
      if (near > 0.02) {
        ctx.fillStyle = `rgba(0,0,0,${0.3 * near})`
        ctx.beginPath()
        ctx.ellipse(xc, ground + size * 0.03, size * 0.3 * (0.6 + 0.4 * near), size * 0.05, 0, 0, TAU)
        ctx.fill()
      }

      // Rotation : inclinée en l'air, elle s'inverse et s'atténue à chaque rebond jusqu'à zéro.
      const tilt = (kit.rnd(n, 3) - 0.5) * 2 * 28
      const rots = [tilt, -tilt * 0.45, tilt * 0.18, -tilt * 0.06, 0]
      const rot = s.k < 0 ? tilt : lerp(at(rots, s.k), at(rots, s.k + 1), kit.easeInOut(s.p))
      // Écrasement juste après chaque contact, étirement pendant la chute.
      const mag = [0.26, 0.14, 0.07, 0.035][s.k] ?? 0
      const sq = s.since >= 0 && s.since < 0.1 ? Math.sin((Math.PI * s.since) / 0.1) * mag : 0
      const sy = s.k < 0 ? 1 + 0.1 * s.p * s.p : 1 - sq
      const sx = s.k < 0 ? 1 - 0.05 * s.p * s.p : 1 + sq * 0.7

      ctx.save()
      ctx.globalAlpha = out * kit.clamp(t / 0.08)
      ctx.translate(xc, ground - s.y)
      ctx.rotate(rot * RAD)
      ctx.scale(sx, sy)
      ctx.font = `${size}px ${fam}`
      const col = BOUNCE_COLORS[n % BOUNCE_COLORS.length] ?? YELLOW
      inked(f, ch, 0, 0, css(col), css(INK, 0.9), size * 0.11, 8 * u, 5 * u)
      ctx.restore()
    })
  })
  ctx.restore()
}

// ---------- 4. Texte néon ----------

/** Intensité générale du néon : éteint, il vacille de plus en plus souvent, puis reste allumé. */
function neonLevel(f: FxFrame): number {
  const { lt, kit } = f
  if (lt < 0.35) return 0.06
  if (lt < 1.35) {
    const step = Math.floor(lt * 20)
    const limit = lerp(0.75, 0.15, (lt - 0.35) / 1.0)
    return kit.rnd(step, 4) > limit ? 1 : 0.1 + 0.12 * kit.rnd(step, 8)
  }
  return 1 - 0.02 * Math.sin(lt * 47)
}

/** Mot en tube néon : contour clair fin, halo coloré en plusieurs passes, allumage qui vacille et une lettre qui grésille. */
function drawNeon(f: FxFrame): void {
  const { ctx, w, h, lt, kit } = f
  const u = w / 1080
  const fam = kit.fonts.bold
  const { size, lines } = block(f, textOf(f, 'OUVERT'), fam, '', w * 0.66, w * 0.2, 3)
  const lh = size * 1.15
  const total = lines.reduce((s, l) => s + l.length, 0)
  const crackle = Math.floor(total * 0.35)
  const out = kit.fadeOut(f, 0.3)
  const level = neonLevel(f)
  const runs = lines.map((l) => runOf(ctx, l, fam, '', size))
  const widest = runs.reduce((m, r) => Math.max(m, r.total), 0)

  // Plaque sombre derrière le tube, pour que le néon se lise sur n'importe quelle image.
  const pw = widest + size * 0.9
  const ph = lines.length * lh + size * 0.7
  const cy = Math.max(h * 0.14 + ph / 2, Math.min(h * 0.62, h * 0.78 - ph / 2))
  ctx.save()
  ctx.globalAlpha = out
  ctx.fillStyle = `rgba(14,8,26,${0.52 * kit.clamp(lt / 0.25)})`
  kit.rr(ctx, w * CX - pw / 2, cy - ph / 2, pw, ph, size * 0.28)
  ctx.fill()
  ctx.lineWidth = 3 * u
  ctx.strokeStyle = css(PINK, (0.25 + 0.5 * level) * kit.clamp(lt / 0.25))
  ctx.stroke()

  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  const tube = Math.max(2.5 * u, size * 0.038)
  let idx = 0
  runs.forEach((run, j) => {
    const left = w * CX - run.total / 2
    const y = cy - ph / 2 + size * 0.35 + lh * (j + 0.5)
    run.chars.forEach((ch, i) => {
      const n = idx++
      if (ch === ' ') return
      // Une lettre grésille entre 1,35 s et 2,4 s, puis tout se stabilise.
      let I = level
      if (n === crackle && lt > 1.35 && lt < 2.4) I *= kit.rnd(Math.floor(lt * 34), 11) > 0.4 ? 1 : 0.2
      const x = left + at(run.x, i)
      ctx.font = `${size}px ${fam}`
      ctx.fillStyle = css(PINK, 0.06 + 0.14 * I)
      ctx.fillText(ch, x, y)
      if (I > 0.12) {
        // Halo : deux passes larges et floues, de la couleur du gaz.
        for (const [blur, wide, a] of total > 24
          ? ([[34, 1.4, 0.9]] as const)
          : ([
              [80, 2.0, 0.65],
              [30, 1.3, 0.95],
            ] as const)) {
          ctx.shadowColor = css(PINK, I)
          ctx.shadowBlur = blur * u
          ctx.lineWidth = tube * wide
          ctx.strokeStyle = css(PINK, a * I)
          ctx.strokeText(ch, x, y)
        }
        kit.noShadow(ctx)
      }
      // Le tube lui-même : un trait fin, presque blanc quand il est allumé, gris rosé quand il est éteint.
      ctx.lineWidth = tube * 0.55
      ctx.strokeStyle = css(mixRgb([150, 120, 140], [255, 238, 247], I), 0.35 + 0.65 * I)
      ctx.strokeText(ch, x, y)
    })
  })
  ctx.restore()
}

// ---------- 5. Machine à écrire ----------

/** Carte crème : le texte se tape caractère par caractère, avec curseur, tressaut à chaque frappe et soulignement final. */
function drawMachine(f: FxFrame): void {
  const { ctx, w, h, lt, d, kit } = f
  const u = w / 1080
  const fam = kit.fonts.mono
  const cardW = w * 0.74
  const pad = w * 0.05
  const { size, lines } = block(f, textOf(f, 'Pain frais, tous les matins.'), fam, 'bold', cardW - pad * 2, w * 0.058, 5)
  const lh = size * 1.45
  const cardH = lines.length * lh + pad * 1.7
  const cy = Math.max(h * 0.14 + cardH / 2, Math.min(h * 0.62, h * 0.78 - cardH / 2))
  const N = Math.max(1, lines.reduce((s, l) => s + l.length, 0))

  // Frappe : de 0,55 s jusqu'à environ 1,3 s avant la fin, puis le soulignement.
  // Sur un effet court (1 s), tout le calendrier se resserre : le texte est entièrement tapé avant le fondu final.
  const t0 = Math.min(0.55, d * 0.15)
  const tail = Math.min(1.3, d * 0.4)
  const tdMin = Math.min(0.6, d * 0.25)
  const td = kit.clamp(N * 0.065, tdMin, Math.max(tdMin, d - t0 - tail))
  const prog = kit.clamp((lt - t0) / td)
  const typed = Math.floor(prog * N)
  const phase = prog * N - typed
  const typing = prog > 0 && prog < 1
  // Tressaut de la carte à chaque frappe : une petite secousse qui retombe vite.
  const kick = typing ? Math.exp(-phase * 6) * (0.4 + 0.6 * kit.rnd(typed, 3)) : 0
  const kIn = kit.easeOut(lt / 0.45)
  const out = kit.fadeOut(f, 0.3)

  ctx.save()
  ctx.globalAlpha = kit.clamp(lt / 0.2) * out
  ctx.translate(
    w * CX + (kit.rnd(typed, 5) - 0.5) * kick * 4 * u,
    cy + (1 - kIn) * 45 * u - kick * 5 * u,
  )
  ctx.rotate((-1.2 + (kit.rnd(typed, 6) - 0.5) * kick * 0.5) * RAD)
  const sc = 0.94 + 0.06 * kIn
  ctx.scale(sc, sc)

  // La carte, son bord, et un morceau de ruban adhésif.
  kit.shadow(ctx, 30 * u, 14 * u, 'rgba(0,0,0,.4)')
  kit.box(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 18 * u, '#fff8e6')
  kit.noShadow(ctx)
  ctx.lineWidth = 2 * u
  ctx.strokeStyle = 'rgba(120,90,40,.22)'
  kit.rr(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 18 * u)
  ctx.stroke()
  ctx.save()
  ctx.translate(-cardW * 0.22, -cardH / 2)
  ctx.rotate(-4 * RAD)
  kit.shadow(ctx, 6 * u, 3 * u, 'rgba(0,0,0,.2)')
  ctx.fillStyle = 'rgba(255,214,10,.7)'
  ctx.fillRect(-75 * u, -20 * u, 150 * u, 40 * u)
  ctx.restore()

  // Le texte, ligne à ligne, tapé jusqu'au caractère courant.
  ctx.font = `bold ${size}px ${fam}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  const left = -cardW / 2 + pad
  const y1 = -cardH / 2 + pad * 0.75 + lh * 0.5
  let before = 0
  let curLine = 0
  let curCol = 0
  let widest = 0
  lines.forEach((line, j) => {
    const shown = Math.max(0, Math.min(line.length, typed - before))
    ctx.fillStyle = '#2b2118'
    ctx.fillText(line.slice(0, shown), left, y1 + j * lh)
    widest = Math.max(widest, ctx.measureText(line).width)
    if (typed >= before && typed <= before + line.length && (typed < N || j === lines.length - 1)) {
      curLine = j
      curCol = typed - before
    }
    before += line.length
  })

  // Curseur : fixe pendant la frappe, clignotant avant et après.
  const blink = typing || (lt * 2.3) % 1 < 0.55
  if (blink) {
    const cx = left + ctx.measureText(lines[curLine]?.slice(0, curCol) ?? '').width
    ctx.fillStyle = css(ORANGE, 0.95)
    ctx.fillRect(cx + size * 0.04, y1 + curLine * lh - lh * 0.4, Math.max(2.5 * u, size * 0.1), lh * 0.8)
  }

  // Soulignement final : un trait de feutre légèrement ondulé qui se dessine sous la dernière ligne.
  const ul = kit.easeOut((lt - (t0 + td) - 0.15) / 0.5)
  if (ul > 0) {
    const yu = y1 + (lines.length - 1) * lh + lh * 0.46
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = Math.max(4 * u, size * 0.12)
    ctx.strokeStyle = css(RED, 0.88)
    ctx.beginPath()
    const len = widest * ul
    for (let s = 0; s <= 24; s++) {
      const px = left + (len * s) / 24
      const py = yu + Math.sin(px * 0.045) * 2.2 * u
      if (s) ctx.lineTo(px, py)
      else ctx.moveTo(px, py)
    }
    ctx.stroke()
  }
  ctx.restore()
}

// ---------- 6. Titre de film ----------

/** Largeur (en « em ») d'une ligne dont chaque lettre est suivie de `trk` em d'espacement. */
function emWidth(ctx: Ctx, fam: string, weight: string, text: string, trk: number): number {
  const chars = Array.from(text)
  return chars.reduce((s, c) => s + unitW(ctx, fam, weight, c), 0) + trk * Math.max(0, chars.length - 1)
}

/** Coupe un titre trop long en deux lignes aussi égales que possible (au besoin sur les espaces). */
function splitTitle(text: string): string[] {
  const words = text.split(' ').filter(Boolean)
  if (words.length < 2) return [text]
  let best = 1
  let gap = Infinity
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ').length
    const b = words.slice(i).join(' ').length
    if (Math.abs(a - b) < gap) {
      gap = Math.abs(a - b)
      best = i
    }
  }
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')]
}

/** Titre en capitales dorées dont l'espacement s'élargit lentement, filets dorés, sous-titre, fondu. */
function drawCinema(f: FxFrame): void {
  const { ctx, w, h, lt, d, kit } = f
  const u = w / 1080
  const fam = kit.fonts.serif
  const parts = kit.splitLines(f.text)
  const title = (parts[0] ?? 'La boulangerie').toUpperCase().slice(0, 44)
  const sub = parts.length ? (parts[1] ?? '').toUpperCase().slice(0, 64) : 'UN FILM DE QUARTIER'

  // Le titre doit tenir quand l'espacement est à son maximum ; trop long, il passe sur deux lignes.
  const trkMax = 0.17
  const maxW = w * 0.76
  const start = w * 0.12
  let titleLines = [title]
  let sizeT = Math.min(start, maxW / Math.max(0.1, emWidth(ctx, fam, 'bold', title, trkMax)))
  if (sizeT < w * 0.07 && title.includes(' ')) {
    titleLines = splitTitle(title)
    const widest = titleLines.reduce((m, l) => Math.max(m, emWidth(ctx, fam, 'bold', l, trkMax)), 0.1)
    sizeT = Math.min(start, maxW / widest)
  }
  const trk = lerp(0.03, trkMax, kit.easeOut(lt / Math.max(0.5, d * 0.85)))
  const sizeS = sub
    ? Math.min(Math.max(sizeT * 0.4, w * 0.034), maxW / Math.max(0.1, emWidth(ctx, fam, 'bold', sub, 0.32)))
    : 0

  // Disposition de haut en bas : filet, titre, filet, sous-titre ; le tout centré vers 60 % de la hauteur.
  const lhT = sizeT * 1.08
  const gap = sizeT * 0.34
  const hT = titleLines.length * lhT
  const bottomOffset = sub ? gap * 2 + hT + gap * 0.9 + sizeS : gap + hT + gap * 0.9
  const top = h * 0.6 - bottomOffset / 2
  const rule1 = top
  const titleTop = top + gap
  const rule2 = titleTop + hT + gap * 0.9
  const subY = rule2 + gap * 0.9 + sizeS * 0.5

  const out = kit.fadeOut(f, 0.3)
  const cx = w * CX
  const aTitle = kit.easeOut((lt - 0.1) / 0.6) * out
  const subAt = Math.min(0.75, d * 0.25) // le sous-titre arrive avant le fondu, même sur un effet court
  const aSub = kit.easeOut((lt - subAt) / Math.min(0.5, d * 0.2)) * out

  ctx.save()
  // Voile sombre en bande, doux sur les bords, pour détacher le texte de l'image.
  const vy0 = top - h * 0.07
  const vy1 = (sub ? subY + sizeS : rule2) + h * 0.07
  const veil = ctx.createLinearGradient(0, vy0, 0, vy1)
  veil.addColorStop(0, 'rgba(0,0,0,0)')
  veil.addColorStop(0.25, 'rgba(0,0,0,.5)')
  veil.addColorStop(0.75, 'rgba(0,0,0,.5)')
  veil.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.globalAlpha = kit.clamp(lt / 0.5) * out
  ctx.fillStyle = veil
  ctx.fillRect(0, vy0, w, vy1 - vy0)

  // Filets dorés : ils s'étirent depuis le centre vers les deux côtés et s'effacent aux extrémités.
  const half = Math.min(w * 0.34, maxW / 2) * kit.easeOut((lt - 0.15) / 0.9)
  if (half > 1) {
    const rg = ctx.createLinearGradient(cx - half, 0, cx + half, 0)
    rg.addColorStop(0, 'rgba(232,184,74,0)')
    rg.addColorStop(0.5, 'rgba(244,204,110,1)')
    rg.addColorStop(1, 'rgba(232,184,74,0)')
    ctx.globalAlpha = out
    ctx.strokeStyle = rg
    ctx.lineWidth = Math.max(2, 3 * u)
    ctx.lineCap = 'round'
    for (const y of sub ? [rule1, rule2] : [rule1, rule2]) {
      ctx.beginPath()
      ctx.moveTo(cx - half, y)
      ctx.lineTo(cx + half, y)
      ctx.stroke()
      ctx.fillStyle = 'rgb(244,204,110)'
      diamond(ctx, cx, y, 7 * u)
      ctx.fill()
    }
  }

  // Titre : capitales dorées, espacées lettre à lettre.
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  titleLines.forEach((line, j) => {
    const run = runOf(ctx, line, fam, 'bold', sizeT, trk * sizeT)
    const y = titleTop + lhT * (j + 0.5)
    const gold = ctx.createLinearGradient(0, y - sizeT * 0.5, 0, y + sizeT * 0.5)
    gold.addColorStop(0, '#fff1c1')
    gold.addColorStop(0.45, '#f0c35a')
    gold.addColorStop(1, '#b9822c')
    ctx.globalAlpha = aTitle
    ctx.font = `bold ${sizeT}px ${fam}`
    const grow = 1.04 - 0.04 * kit.easeOut(lt / 0.8)
    ctx.save()
    ctx.translate(cx, y)
    ctx.scale(grow, grow)
    ctx.translate(-cx, -y)
    kit.shadow(ctx, 16 * u, 6 * u, 'rgba(0,0,0,.65)')
    ctx.fillStyle = gold
    const left = cx - run.total / 2
    run.chars.forEach((c, i) => ctx.fillText(c, left + at(run.x, i), y))
    kit.noShadow(ctx)
    ctx.restore()
  })

  // Sous-titre : petites capitales très espacées, qui apparaissent après les filets.
  if (sub) {
    const run = runOf(ctx, sub, fam, 'bold', sizeS, sizeS * 0.32)
    ctx.globalAlpha = aSub
    ctx.font = `bold ${sizeS}px ${fam}`
    ctx.fillStyle = css(CREAM, 0.95)
    kit.shadow(ctx, 8 * u, 3 * u, 'rgba(0,0,0,.6)')
    const left = cx - run.total / 2
    const y = subY + (1 - aSub) * 8 * u
    run.chars.forEach((c, i) => ctx.fillText(c, left + at(run.x, i), y))
    kit.noShadow(ctx)
  }
  ctx.restore()
}

// ---------- 7. Barre de progression ----------

/** Barre arrondie qui se remplit, pourcentage chiffré, reflet qui balaie, et pastille ✓ à 100 %. */
function drawBarre(f: FxFrame): void {
  const { ctx, w, h, lt, d, kit } = f
  const u = w / 1080
  const fam = kit.fonts.bold
  const cx = w * CX
  const x0 = w * 0.12
  const bw = w * 0.66
  const bh = 58 * u
  const cy = h * 0.715

  // Remplissage : démarre à 0,35 s, accélère doucement puis ralentit ; la coche arrive à la fin.
  const t0 = 0.35
  const fillT = Math.max(0.3, Math.min(d * 0.7, d - 0.8))
  const p = kit.easeInOut((lt - t0) / fillT)
  const tFull = t0 + fillT
  const done = kit.easeOut((lt - tFull) / 0.35)
  const out = kit.fadeOut(f, 0.3)
  const kIn = kit.easeOut(lt / 0.4)
  const pct = Math.round(p * 100)

  ctx.save()
  ctx.globalAlpha = kit.clamp(lt / 0.15) * out
  ctx.translate(0, (1 - kIn) * 30 * u)

  // Légende (jusqu'à deux lignes) au-dessus du pourcentage.
  const pctSize = w * 0.105
  const pctCy = cy - bh / 2 - 22 * u - pctSize * 0.5
  const cap = f.kit.splitLines(f.text).length ? f.text : 'Chargement de la bonne humeur'
  const { size: capSize, lines: capLines } = block(f, cap, fam, '', w * 0.7, w * 0.047, 2)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `${capSize}px ${fam}`
  const capLh = capSize * 1.2
  capLines.forEach((line, j) => {
    const y = pctCy - pctSize * 0.5 - 16 * u - capLh * (capLines.length - 1 - j) - capLh * 0.5
    inked(f, line, cx, y, css(CREAM), css(INK, 0.55), capSize * 0.06, 8 * u, 4 * u)
  })

  // Pourcentage : devient vert avec un petit rebond quand c'est fini.
  const pop = 1 + 0.12 * Math.sin(Math.PI * kit.clamp((lt - tFull) / 0.35))
  ctx.save()
  ctx.translate(cx, pctCy)
  ctx.scale(pop, pop)
  ctx.font = `${pctSize}px ${fam}`
  inked(f, `${pct}\u00a0%`, 0, 0, css(mixRgb(CREAM, [170, 255, 195], done)), css(INK, 0.6), pctSize * 0.06, 12 * u, 6 * u)
  ctx.restore()

  // Piste.
  kit.shadow(ctx, 18 * u, 8 * u, 'rgba(0,0,0,.35)')
  kit.box(ctx, x0, cy - bh / 2, bw, bh, bh / 2, 'rgba(20,18,30,.62)')
  kit.noShadow(ctx)
  ctx.lineWidth = 3 * u
  ctx.strokeStyle = 'rgba(255,255,255,.35)'
  kit.rr(ctx, x0, cy - bh / 2, bw, bh, bh / 2)
  ctx.stroke()

  // Remplissage : dégradé jaune-orange qui vire au vert quand la barre est pleine.
  const inset = 6 * u
  const fh = bh - inset * 2
  const fx = x0 + inset
  const fullW = bw - inset * 2
  const fw = fullW * p
  if (fw > 2) {
    const gA = mixRgb(YELLOW, GREEN, done)
    const gB = mixRgb(ORANGE, [16, 160, 80], done)
    const grad = ctx.createLinearGradient(fx, 0, fx + fullW, 0)
    grad.addColorStop(0, css(gA))
    grad.addColorStop(1, css(gB))
    ctx.save()
    kit.rr(ctx, fx, cy - fh / 2, fw, fh, fh / 2)
    ctx.clip()
    ctx.fillStyle = grad
    ctx.fillRect(fx, cy - fh / 2, fw, fh)
    ctx.fillStyle = 'rgba(255,255,255,.24)'
    ctx.fillRect(fx, cy - fh / 2, fw, fh * 0.45)
    // Reflet : une bande oblique qui balaie la partie remplie, de gauche à droite, en boucle.
    const sp = ((lt * 0.75) % 1.6) / 1.6
    const sx = fx + (sp * 1.5 - 0.25) * fw
    const sheen = ctx.createLinearGradient(sx - 50 * u, 0, sx + 70 * u, 0)
    sheen.addColorStop(0, 'rgba(255,255,255,0)')
    sheen.addColorStop(0.5, 'rgba(255,255,255,.6)')
    sheen.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = sheen
    ctx.beginPath()
    ctx.moveTo(sx - 30 * u, cy + fh / 2)
    ctx.lineTo(sx + 25 * u, cy - fh / 2)
    ctx.lineTo(sx + 75 * u, cy - fh / 2)
    ctx.lineTo(sx + 20 * u, cy + fh / 2)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }

  // Pastille ✓ à 100 % : elle rebondit au bout de la barre, la coche se trace.
  const kb = kit.easeBack((lt - tFull) / 0.4)
  if (kb > 0.01) {
    const R = bh * 0.86
    ctx.save()
    ctx.translate(x0 + bw, cy)
    ctx.scale(kb, kb)
    kit.shadow(ctx, 14 * u, 6 * u, 'rgba(0,0,0,.4)')
    ctx.fillStyle = css(GREEN)
    ctx.beginPath()
    ctx.arc(0, 0, R, 0, TAU)
    ctx.fill()
    kit.noShadow(ctx)
    ctx.lineWidth = 5 * u
    ctx.strokeStyle = css(CREAM)
    ctx.stroke()
    checkMark(ctx, 0, 0, R, kit.easeOut((lt - tFull - 0.1) / 0.3), 7 * u, '#fff')
    ctx.restore()
  }
  ctx.restore()
}

// ---------- 8. Compteur ----------

/**
 * Grand nombre qui défile de 0 à la valeur, trait qui se dessine dessous, légende.
 * Un entier est précédé de « + » (+250) ; un nombre à virgule (4,8 ou 4.8) garde ses décimales et n'a pas de « + ».
 */
function drawCompteur(f: FxFrame): void {
  const { ctx, w, h, lt, d, kit } = f
  const u = w / 1080
  const fam = kit.fonts.bold
  const parts = kit.splitLines(textOf(f, '250|clients heureux'))
  const rawNum = (parts[0] ?? '250').slice(0, 14)
  // Partie entière (espaces et espaces insécables acceptés entre les milliers), puis 1 ou 2 décimales après « , » ou « . ».
  const found = /(\d[\d \u00a0\u202f]*)(?:[.,](\d{1,2}))?/.exec(rawNum)
  const intDigits = (found?.[1] ?? '').replace(/\D/g, '')
  const decimals = found?.[2]?.length ?? 0
  // Plus de 9 chiffres : le texte est affiché tel quel, sans défilement (pas de valeur tronquée en silence).
  const hasNumber = intDigits.length > 0 && intDigits.length <= 9
  const scale = 10 ** decimals
  const target = hasNumber ? Math.round(parseFloat(`${intDigits}.${found?.[2] ?? '0'}`) * scale) : 0 // en unités de 10^-décimales
  const legend = parts.slice(1).join(' ')
  const plus = decimals ? '' : '+'
  const show = (v: number): string => {
    const whole = Math.floor(v / scale)
    const frac = decimals ? `,${String(v % scale).padStart(decimals, '0')}` : ''
    return `${plus}${groups(whole)}${frac}`
  }

  // Défilement : de 0,2 s jusqu'à environ 60 % de la durée ; la fin est ralentie.
  const countT = Math.max(0.5, Math.min(d * 0.62, 2.4))
  const tEnd = 0.2 + countT
  const cur = Math.round(target * kit.easeOut((lt - 0.2) / countT))
  const finalText = hasNumber ? show(target) : rawNum
  const shownText = hasNumber ? show(cur) : rawNum

  // Chiffres de même largeur : le nombre ne « danse » pas pendant qu'il défile.
  const digitEm = Math.max(...'0123456789'.split('').map((c) => unitW(ctx, fam, '', c)))
  const cellEm = (c: string): number => (/\d/.test(c) && hasNumber ? digitEm : unitW(ctx, fam, '', c))
  const emOf = (s: string): number => Array.from(s).reduce((a, c) => a + cellEm(c), 0)
  const size = Math.min(w * 0.27, (w * 0.8) / Math.max(0.5, emOf(finalText)))
  const finalW = emOf(finalText) * size
  const curW = emOf(shownText) * size

  const out = kit.fadeOut(f, 0.3)
  const kIn = kit.easeOut(lt / 0.35)
  const numCy = h * 0.57
  const ulY = numCy + size * 0.56
  const pop = 1 + 0.07 * Math.sin(Math.PI * kit.clamp((lt - tEnd) / 0.4))

  ctx.save()
  ctx.globalAlpha = kit.clamp(lt / 0.2) * out
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  // Le nombre.
  ctx.save()
  ctx.translate(w * CX, numCy)
  ctx.scale(pop * (0.9 + 0.1 * kIn), pop * (0.9 + 0.1 * kIn))
  ctx.font = `${size}px ${fam}`
  const grad = ctx.createLinearGradient(0, -size * 0.5, 0, size * 0.5)
  grad.addColorStop(0, css(CREAM))
  grad.addColorStop(1, css(YELLOW))
  let px = -curW / 2
  for (const c of Array.from(shownText)) {
    const cell = cellEm(c) * size
    inked(f, c, px + cell / 2, 0, grad, 'rgba(70,35,0,.65)', size * 0.07, 16 * u, 8 * u)
    px += cell
  }
  ctx.restore()

  // Trait doré qui se dessine sous le nombre, de gauche à droite.
  const ul = kit.easeOut((lt - (tEnd - 0.5)) / 0.7)
  if (ul > 0) {
    const x1 = w * CX - finalW / 2
    const ug = ctx.createLinearGradient(x1, 0, x1 + finalW, 0)
    ug.addColorStop(0, css(ORANGE))
    ug.addColorStop(1, css(YELLOW))
    ctx.strokeStyle = ug
    ctx.lineWidth = Math.max(5 * u, size * 0.05)
    ctx.lineCap = 'round'
    kit.shadow(ctx, 8 * u, 4 * u, 'rgba(0,0,0,.4)')
    ctx.beginPath()
    ctx.moveTo(x1, ulY)
    ctx.quadraticCurveTo(x1 + finalW * 0.5 * ul, ulY + 6 * u, x1 + finalW * ul, ulY - 2 * u)
    ctx.stroke()
    kit.noShadow(ctx)
  }

  // Légende, sur une ou deux lignes.
  if (legend) {
    const la = kit.easeOut((lt - 0.5) / 0.4)
    const { size: ls, lines } = block(f, legend, fam, '', w * 0.74, w * 0.062, 2)
    ctx.globalAlpha *= la
    ctx.font = `${ls}px ${fam}`
    lines.forEach((line, j) => {
      const y = ulY + 44 * u + ls * (j + 0.55) * 1.2 + (1 - la) * 12 * u
      inked(f, line, w * CX, y, css(CREAM), css(INK, 0.55), ls * 0.06, 8 * u, 4 * u)
    })
  }
  ctx.restore()
}

// ---------- 9. Jauge ronde ----------

/** Anneau qui se remplit en dégradé jusqu'à la valeur, nombre au centre qui défile, graduations, légende. */
function drawJauge(f: FxFrame): void {
  const { ctx, w, h, lt, d, kit } = f
  const u = w / 1080
  const fam = kit.fonts.bold
  const parts = kit.splitLines(textOf(f, '98|% de clients satisfaits'))
  const parsed = parseFloat((parts[0] ?? '').replace(',', '.').replace(/[^\d.]/g, ''))
  const value = Number.isFinite(parsed) ? Math.max(0, Math.min(100, parsed)) : 98
  const legend = parts.slice(1).join(' ')

  const cx = w * CX
  const cy = h * 0.56
  const Rc = w * 0.185
  const T = Rc * 0.2
  const out = kit.fadeOut(f, 0.3)
  const kIn = kit.easeOut(lt / 0.4)
  const fillT = Math.min(kit.clamp(d * 0.55, 0.6, 2.4), Math.max(0.25, d - 0.75)) // fini avant le fondu, même à 1 s
  const p = kit.easeInOut((lt - 0.3) / fillT)
  const frac = (value / 100) * p
  const a0 = -Math.PI / 2

  ctx.save()
  ctx.globalAlpha = kit.clamp(lt / 0.15) * out
  const s = 0.9 + 0.1 * kIn
  ctx.translate(cx, cy)
  ctx.scale(s, s)
  ctx.translate(-cx, -cy)

  // Disque sombre derrière, pour lire le nombre sur n'importe quelle image.
  ctx.fillStyle = 'rgba(12,10,22,.5)'
  ctx.beginPath()
  ctx.arc(cx, cy, Rc + T / 2 + 8 * u, 0, TAU)
  ctx.fill()

  // Graduations tout autour : toutes les 6 degrés, plus longues toutes les cinq ; celles du remplissage s'allument.
  const dim = new Path2D()
  const lit = new Path2D()
  for (let i = 0; i < 60; i++) {
    const a = a0 + (i * TAU) / 60
    const grow = kit.easeOut((lt - 0.05 - i * 0.006) / 0.3)
    const r0 = Rc + T / 2 + 14 * u
    const r1 = r0 + (i % 5 === 0 ? 24 : 13) * u * grow
    const path = i / 60 <= frac - 0.004 ? lit : dim
    path.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0)
    path.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1)
  }
  ctx.lineCap = 'round'
  ctx.lineWidth = 3.5 * u
  ctx.strokeStyle = css(CREAM, 0.35)
  ctx.stroke(dim)
  ctx.strokeStyle = css(YELLOW, 0.95)
  ctx.stroke(lit)

  // Piste de l'anneau.
  ctx.lineWidth = T
  ctx.strokeStyle = 'rgba(255,255,255,.14)'
  ctx.beginPath()
  ctx.arc(cx, cy, Rc, 0, TAU)
  ctx.stroke()

  // Arc de valeur : dégradé conique du jaune au rose, avec un halo ; trait uni si le navigateur n'a pas de dégradé conique.
  const sweep = TAU * frac
  if (sweep > 0.002) {
    const vf = Math.max(0.02, value / 100)
    // Couleur de l'arc à la fraction `fr` du tour : jaune, orange, puis rose en bout de valeur.
    const END: RGB = [255, 77, 109]
    const arcColor = (fr: number): RGB =>
      fr <= vf * 0.5 ? mixRgb(YELLOW, ORANGE, fr / (vf * 0.5)) : mixRgb(ORANGE, END, Math.min(1, (fr - vf * 0.5) / (vf * 0.5)))
    let stroke: string | CanvasGradient = css(arcColor(frac / 2))
    if (typeof ctx.createConicGradient === 'function') {
      const cg = ctx.createConicGradient(a0, cx, cy)
      cg.addColorStop(0, css(YELLOW))
      cg.addColorStop(Math.min(0.999, vf * 0.5), css(ORANGE))
      cg.addColorStop(Math.min(0.999, vf), css(END))
      cg.addColorStop(1, css(END))
      stroke = cg
    }
    // Bouts d'arc dessinés à part : avec un dégradé conique, un bout arrondi prendrait la couleur de l'autre extrémité.
    ctx.lineCap = 'butt'
    ctx.strokeStyle = stroke
    ctx.lineWidth = T
    kit.shadow(ctx, 26 * u, 0, css(ORANGE, 0.65))
    ctx.beginPath()
    ctx.arc(cx, cy, Rc, a0, a0 + sweep)
    ctx.stroke()
    ctx.fillStyle = css(YELLOW)
    ctx.beginPath()
    ctx.arc(cx, cy - Rc, T / 2, 0, TAU)
    ctx.fill()
    const ex = cx + Math.cos(a0 + sweep) * Rc
    const ey = cy + Math.sin(a0 + sweep) * Rc
    ctx.fillStyle = css(arcColor(frac))
    ctx.beginPath()
    ctx.arc(ex, ey, T / 2, 0, TAU)
    ctx.fill()
    kit.noShadow(ctx)
    // Point lumineux en tête d'arc.
    ctx.fillStyle = 'rgba(255,255,255,.85)'
    ctx.beginPath()
    ctx.arc(ex, ey, T * 0.2, 0, TAU)
    ctx.fill()
  }

  // Nombre au centre.
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const numText = String(Math.round(value * p))
  const nSize = fit(f, [String(Math.round(value))], fam, Rc * 1.45, Rc * 0.95)
  ctx.font = `${nSize}px ${fam}`
  const ng = ctx.createLinearGradient(0, cy - nSize * 0.5, 0, cy + nSize * 0.5)
  ng.addColorStop(0, css(CREAM))
  ng.addColorStop(1, css(YELLOW))
  inked(f, numText, cx, cy + nSize * 0.04, ng, css(INK, 0.6), nSize * 0.06, 10 * u, 5 * u)

  // Légende sous l'anneau.
  if (legend) {
    const la = kit.easeOut((lt - 0.5) / 0.4)
    const { size: ls, lines } = block(f, legend, fam, '', w * 0.74, w * 0.052, 2)
    ctx.globalAlpha *= la
    ctx.font = `${ls}px ${fam}`
    const yTop = cy + Rc + T / 2 + 14 * u + 24 * u + 30 * u
    lines.forEach((line, j) => {
      inked(f, line, cx, yTop + ls * (j + 0.5) * 1.2 + (1 - la) * 10 * u, css(CREAM), css(INK, 0.55), ls * 0.06, 8 * u, 4 * u)
    })
  }
  ctx.restore()
}

// ---------- 10. Bulle de BD ----------

/** Corps de la bulle : rectangle très arrondi centré sur l'origine. */
function bubbleBody(ctx: Ctx, bw: number, bh: number): void {
  ctx.beginPath()
  ctx.roundRect(-bw / 2, -bh / 2, bw, bh, Math.min(bw, bh) * 0.42)
}

/** Queue de la bulle : deux courbes qui se rejoignent en pointe vers le bas, à gauche du centre. */
function bubbleTail(ctx: Ctx, bw: number, bh: number, len: number, tw: number): void {
  const bx = -bw * 0.12
  const y = bh / 2 - 6
  ctx.beginPath()
  ctx.moveTo(bx + tw, y)
  ctx.quadraticCurveTo(bx + tw * 0.2, y + len * 0.55, bx - tw * 0.9, y + len)
  ctx.quadraticCurveTo(bx - tw * 0.9, y + len * 0.4, bx - tw, y)
  ctx.closePath()
}

/** Bulle de dialogue blanche au contour épais qui apparaît avec un rebond, texte au feutre, traits d'impact. */
function drawBulle(f: FxFrame): void {
  const { ctx, w, h, lt, kit } = f
  const u = w / 1080
  const fam = kit.fonts.marker
  const { size, lines } = block(f, textOf(f, 'Miam !'), fam, '', w * 0.52, w * 0.17, 3)
  const lh = size * 1.05
  ctx.font = `${size}px ${fam}`
  const textW = lines.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0)
  const bw = Math.max(w * 0.3, Math.min(w * 0.7, textW + size * 1.1))
  const bh = lines.length * lh + size * 0.9
  const tail = size * 0.8
  const tw = size * 0.28
  const ow = 9 * u
  // Bulle + queue centrées verticalement vers 61 % de la hauteur.
  const cy = Math.max(h * 0.14 + bh / 2, Math.min(h * 0.61 - tail / 2, h * 0.78 - bh / 2 - tail))
  const k = kit.easeBack(lt / 0.5)
  const idle = kit.clamp((lt - 0.5) / 0.3)
  const scale = k * (1 + 0.025 * Math.sin(lt * 5) * idle)
  const angle = -3 + (1 - Math.min(1, k)) * -10 + Math.sin(lt * 3.2) * 1.2 * idle
  const out = kit.fadeOut(f, 0.3)

  kit.place(f, w * CX, cy, scale, angle, kit.clamp(lt / 0.1) * out, () => {
    // Contour : la forme tracée en double épaisseur, puis remplie de blanc par-dessus (seule la moitié extérieure reste).
    ctx.lineJoin = 'round'
    ctx.lineWidth = ow * 2
    ctx.strokeStyle = css(INK)
    kit.shadow(ctx, 0, 0, 'transparent')
    ctx.shadowColor = 'rgba(0,0,0,.35)'
    ctx.shadowOffsetX = 8 * u
    ctx.shadowOffsetY = 10 * u
    bubbleBody(ctx, bw, bh)
    ctx.stroke()
    bubbleTail(ctx, bw, bh, tail, tw)
    ctx.stroke()
    ctx.shadowColor = 'transparent'
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = 0
    ctx.fillStyle = '#ffffff'
    bubbleBody(ctx, bw, bh)
    ctx.fill()
    bubbleTail(ctx, bw, bh, tail, tw)
    ctx.fill()

    // Texte au feutre.
    ctx.font = `${size}px ${fam}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = css(INK)
    lines.forEach((line, j) => ctx.fillText(line, 0, -((lines.length - 1) * lh) / 2 + j * lh))

    // Traits d'impact : ils jaillissent autour de la bulle (sauf du côté de la queue), contour blanc puis encre.
    const rx = bw / 2 + ow + 18 * u
    const ry = bh / 2 + ow + 18 * u
    const rays = [-172, -144, -116, -90, -64, -36, -8, 12, 168]
    ctx.lineCap = 'round'
    rays.forEach((deg, i) => {
      const e = kit.easeOut((lt - 0.12 - kit.rnd(i, 2) * 0.1) / 0.25)
      if (e <= 0) return
      const a = deg * RAD
      const len = (42 + 30 * kit.rnd(i, 5)) * u * (0.55 + 0.45 * e) * (1 + 0.12 * Math.sin(lt * 9 + i * 1.7) * idle)
      const x1 = Math.cos(a) * rx
      const y1 = Math.sin(a) * ry
      const x2 = x1 + Math.cos(a) * len
      const y2 = y1 + Math.sin(a) * len
      for (const [lw, col] of [
        [22 * u, '#ffffff'],
        [11 * u, css(INK)],
      ] as const) {
        ctx.lineWidth = lw
        ctx.strokeStyle = col
        ctx.beginPath()
        ctx.moveTo(x1, y1)
        ctx.lineTo(x2, y2)
        ctx.stroke()
      }
    })
  })
}

// ---------- 11. Autocollant ----------

/** Autocollant en étoile dentelée, bord blanc épais et ombre, qui se colle en tournant avec un rebond ; un reflet le traverse. */
function drawAutocollant(f: FxFrame): void {
  const { ctx, w, h, lt, kit } = f
  const u = w / 1080
  const fam = kit.fonts.bold
  const R = w * 0.2
  const border = 16 * u
  const teeth = 22
  const out = kit.fadeOut(f, 0.3)

  // Il arrive « d'en haut » (grand, incliné, ombre lointaine), puis se plaque : l'ombre se resserre.
  const eb = kit.easeBack(lt / 0.65)
  const k = kit.easeOut(lt / 0.55)
  const scale = lerp(1.55, 1, eb)
  const angle = lerp(-42, -7, eb)
  const cy = h * 0.63

  kit.place(f, w * CX, cy, scale, angle, kit.clamp(lt / 0.12) * out, () => {
    // Bord blanc, avec l'ombre portée du sticker entier.
    starPath(ctx, 0, 0, R, R * 0.93, teeth)
    ctx.lineJoin = 'round'
    ctx.lineWidth = border * 2
    ctx.strokeStyle = '#ffffff'
    kit.shadow(ctx, lerp(46 * u, 12 * u, k), lerp(34 * u, 9 * u, k), 'rgba(0,0,0,.45)')
    ctx.stroke()
    ctx.fillStyle = '#ffffff'
    ctx.fill()
    kit.noShadow(ctx)

    // Corps : rouge tomate, un peu plus clair au centre.
    const body = ctx.createRadialGradient(-R * 0.25, -R * 0.3, R * 0.1, 0, 0, R)
    body.addColorStop(0, '#ff5c4a')
    body.addColorStop(1, '#cf2638')
    starPath(ctx, 0, 0, R, R * 0.93, teeth)
    ctx.fillStyle = body
    ctx.fill()

    // Liseré pointillé crème à l'intérieur.
    ctx.setLineDash([9 * u, 9 * u])
    ctx.lineWidth = 3 * u
    ctx.strokeStyle = css(CREAM, 0.75)
    ctx.beginPath()
    ctx.arc(0, 0, R * 0.8, 0, TAU)
    ctx.stroke()
    ctx.setLineDash([])

    // Texte incliné : plusieurs lignes au besoin, avec deux rangées d'étoiles.
    const { size, lines } = block(f, textOf(f, 'FAIT MAISON'), fam, '', R * 1.42, R * 0.62, 3)
    const lh = size * 1.02
    const half = (lines.length * lh) / 2
    ctx.save()
    ctx.rotate(-6 * RAD)
    ctx.font = `${size}px ${fam}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    lines.forEach((line, j) => {
      inked(f, line, 0, -half + lh * (j + 0.5), css(CREAM), 'rgba(90,0,12,.7)', size * 0.08, 6 * u, 4 * u)
    })
    const sy = Math.min(R * 0.62, half + R * 0.14)
    ctx.fillStyle = css(YELLOW)
    for (const dir of [-1, 1]) {
      for (const dx of [-0.2, 0, 0.2]) {
        starPath(ctx, dx * R, dir * sy, R * (dx ? 0.05 : 0.07), R * (dx ? 0.022 : 0.03))
        ctx.fill()
      }
    }
    ctx.restore()

    // Reflet : une bande claire oblique qui traverse l'autocollant, d'abord après la pose puis toutes les 1,8 s.
    const ph = lt >= 0.9 ? ((lt - 0.9) % 1.8) / 0.7 : 2
    if (ph >= 0 && ph <= 1) {
      ctx.save()
      starPath(ctx, 0, 0, R, R * 0.93, teeth)
      ctx.clip()
      ctx.rotate(24 * RAD)
      const bx = lerp(-R * 1.5, R * 1.5, kit.easeInOut(ph))
      const sg = ctx.createLinearGradient(bx - R * 0.2, 0, bx + R * 0.2, 0)
      sg.addColorStop(0, 'rgba(255,255,255,0)')
      sg.addColorStop(0.5, 'rgba(255,255,255,.7)')
      sg.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = sg
      ctx.fillRect(bx - R * 0.2, -R * 1.6, R * 0.4, R * 3.2)
      ctx.restore()
    }
  })
}

// ---------- 12. Appel à l'action ----------

/** Trois chevrons vers le bas qui s'allument en cascade, et un bouton arrondi qui pulse doucement. */
function drawCta(f: FxFrame): void {
  const { ctx, w, h, lt, kit } = f
  const u = w / 1080
  const fam = kit.fonts.bold
  const cx = w * CX
  const out = kit.fadeOut(f, 0.3)
  const label = textOf(f, 'Lien en bio').replace(/\s*\|\s*/g, ' ').trim()

  ctx.save()
  ctx.globalAlpha = out

  // Les chevrons : un balayage de lumière descend de l'un à l'autre, en boucle.
  const cw = w * 0.1
  const chh = h * 0.014
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (let i = 0; i < 3; i++) {
    const appear = kit.easeOut((lt - i * 0.12) / 0.35)
    if (appear <= 0) continue
    const x = (((lt * 1.3 - i * 0.22) % 1.4) + 1.4) % 1.4
    const glow = x < 0.9 ? Math.sin((Math.PI * x) / 0.9) ** 2 : 0
    const y = h * (0.575 + i * 0.035) - (1 - appear) * 22 * u
    ctx.globalAlpha = out * appear
    ctx.lineWidth = 19 * u
    ctx.strokeStyle = css(mixRgb(CREAM, YELLOW, glow), 0.4 + 0.6 * glow)
    if (glow > 0.05) kit.shadow(ctx, 22 * u * glow, 0, css(YELLOW, 0.9 * glow))
    ctx.beginPath()
    ctx.moveTo(cx - cw, y - chh)
    ctx.lineTo(cx, y + chh)
    ctx.lineTo(cx + cw, y - chh)
    ctx.stroke()
    kit.noShadow(ctx)
  }
  ctx.globalAlpha = out

  // Le bouton : texte sur une pastille jaune-orangé, avec une légère pulsation et une onde qui s'étend.
  const size = fit(f, [label], fam, w * 0.52, w * 0.075)
  ctx.font = `${size}px ${fam}`
  const tw = ctx.measureText(label).width
  const bw = Math.min(w * 0.78, Math.max(w * 0.38, tw + size * 1.7))
  const bh = size * 1.9
  const by = h * 0.71
  const kb = kit.easeBack((lt - 0.35) / 0.5)
  const pulse = 1 + 0.045 * Math.sin(lt * 6.5) * kit.clamp((lt - 0.8) / 0.3)
  kit.place(f, cx, by, kb * pulse, 0, kit.clamp((lt - 0.35) / 0.12) * out, () => {
    // Onde : un contour qui grandit en s'effaçant, une fois par seconde environ.
    const wave = (lt * 0.95) % 1
    if (lt > 0.8) {
      ctx.lineWidth = 5 * u
      ctx.strokeStyle = css(YELLOW, 0.55 * (1 - wave))
      kit.rr(ctx, -bw / 2 - wave * 26 * u, -bh / 2 - wave * 26 * u, bw + wave * 52 * u, bh + wave * 52 * u, bh / 2 + wave * 26 * u)
      ctx.stroke()
    }
    const gb = ctx.createLinearGradient(0, -bh / 2, 0, bh / 2)
    gb.addColorStop(0, '#ffe45c')
    gb.addColorStop(1, '#ffa31a')
    kit.shadow(ctx, 22 * u, 10 * u, 'rgba(0,0,0,.4)')
    kit.box(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2, '#ffbf1f')
    kit.noShadow(ctx)
    ctx.fillStyle = gb
    kit.rr(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2)
    ctx.fill()
    // Reflet en haut du bouton.
    ctx.fillStyle = 'rgba(255,255,255,.35)'
    kit.rr(ctx, -bw / 2 + bh * 0.25, -bh / 2 + bh * 0.08, bw - bh * 0.5, bh * 0.28, bh * 0.14)
    ctx.fill()
    ctx.lineWidth = 4 * u
    ctx.strokeStyle = 'rgba(255,255,255,.7)'
    kit.rr(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2)
    ctx.stroke()
    ctx.font = `${size}px ${fam}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = css(INK)
    ctx.fillText(label, 0, bh * 0.03)
  })
  ctx.restore()
}

// ---------- le pack ----------

const pack: EffectPack = {
  api: 1,
  id: 'textes-animes',
  name: 'Textes animés',
  version: '1.0.0',
  author: 'Studio vidéo vertical',
  description: 'Douze textes animés pour les commerces : bandeaux, néon, machine à écrire, compteurs, bulles et autocollants.',
  groups: [
    { id: 'titres', label: 'Titres animés' },
    { id: 'chiffres', label: 'Chiffres et barres' },
    { id: 'bulles', label: 'Bulles et autocollants' },
  ],
  effects: [
    {
      id: 'bandeau-defilant',
      label: 'Bandeau défilant',
      duration: 6,
      group: 'titres',
      layer: 3,
      person: false,
      text: { value: 'Ouvert 7j/7 • Fait maison • Produits locaux', hint: 'Phrases séparées par •' },
      draw: drawBandeau,
    },
    {
      id: 'texte-vague',
      label: 'Texte en vague',
      duration: 3.5,
      group: 'titres',
      layer: 3,
      person: false,
      text: { value: 'Bienvenue', hint: 'Un mot ou une courte phrase' },
      draw: drawVague,
    },
    {
      id: 'lettres-rebond',
      label: 'Lettres qui tombent',
      duration: 3.5,
      group: 'titres',
      layer: 3,
      person: false,
      text: { value: 'Bonjour', hint: 'Un mot : chaque lettre tombe à son tour' },
      draw: drawLettres,
    },
    {
      id: 'texte-neon',
      label: 'Texte néon',
      duration: 3.5,
      group: 'titres',
      layer: 3,
      person: false,
      text: { value: 'OUVERT', hint: 'Un mot court, de préférence en capitales' },
      draw: drawNeon,
    },
    {
      id: 'machine-a-ecrire',
      label: 'Machine à écrire',
      duration: 4,
      group: 'titres',
      layer: 3,
      person: false,
      text: { value: 'Pain frais, tous les matins.', hint: 'Une phrase courte, tapée caractère par caractère' },
      draw: drawMachine,
    },
    {
      id: 'titre-cinema',
      label: 'Titre de film',
      duration: 4,
      group: 'titres',
      layer: 3,
      person: false,
      text: { value: 'LA BOULANGERIE|Un film de quartier', hint: 'Titre, puis sous-titre' },
      draw: drawCinema,
    },
    {
      id: 'barre-progres',
      label: 'Barre de progression',
      duration: 4,
      group: 'chiffres',
      layer: 3,
      person: false,
      text: { value: 'Chargement de la bonne humeur', hint: 'Légende' },
      draw: drawBarre,
    },
    {
      id: 'compteur-chiffre',
      label: 'Compteur',
      duration: 3.5,
      group: 'chiffres',
      layer: 3,
      person: false,
      text: { value: '250|clients heureux', hint: 'Nombre, puis légende' },
      draw: drawCompteur,
    },
    {
      id: 'jauge-ronde',
      label: 'Jauge ronde',
      duration: 4,
      group: 'chiffres',
      layer: 3,
      person: false,
      text: { value: '98|% de clients satisfaits', hint: 'Valeur (0 à 100), puis légende' },
      draw: drawJauge,
    },
    {
      id: 'bulle-bd',
      label: 'Bulle de BD',
      duration: 3,
      group: 'bulles',
      layer: 3,
      person: false,
      text: { value: 'Miam !', hint: 'Une exclamation courte' },
      draw: drawBulle,
    },
    {
      id: 'autocollant',
      label: 'Autocollant',
      duration: 3,
      group: 'bulles',
      layer: 3,
      person: false,
      text: { value: 'FAIT MAISON', hint: 'Deux ou trois mots' },
      draw: drawAutocollant,
    },
    {
      id: 'fleche-cta',
      label: 'Appel à l’action',
      duration: 4,
      group: 'bulles',
      layer: 3,
      person: false,
      text: { value: 'Lien en bio', hint: 'Texte du bouton' },
      draw: drawCta,
    },
  ],
}

export default pack
