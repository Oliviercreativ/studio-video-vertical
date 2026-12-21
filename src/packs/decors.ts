// Pack « Décors » : 11 effets d'ambiance, conçus pour le Studio vidéo vertical.
// Météo et saisons (neige, bulles, cœurs, feuilles, pluie), lumières (lucioles, étoiles filantes,
// contour arc-en-ciel, cadre néon) et cadres (rideau de théâtre, polaroïd).
// Tous se dessinent devant l'image, sans détourage. Les décors plein cadre restent légers au centre :
// le visage (tiers supérieur, au centre) n'est jamais caché par une forme opaque.
// Le polaroïd reproduit l'image dans son cadre, visage compris.
// Chaque effet est une fonction pure de `f.lt`, `f.d`, `f.w` et `f.h` : le hasard vient de `f.kit.rnd`,
// et les particules sont des fonctions du temps et de leur indice (aucun état gardé d'une image à l'autre).
// Seuls des caches de dessins précalculés (sprites) sont conservés, une fois pour toutes.
import type { EffectPack, FxFrame } from '../montageEffects'

type Ctx = CanvasRenderingContext2D
type Stops = [number, string][]

const TAU = Math.PI * 2
const RAD = Math.PI / 180

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

// ---------- aides communes ----------

/** Opacité d'ensemble d'un décor : apparition douce (`fadeIn` secondes), puis sortie sur 0,3 s. */
function life(f: FxFrame, fadeIn = 0.5): number {
  return f.kit.easeInOut(f.lt / fadeIn) * f.kit.fadeOut(f, 0.3)
}

/** Facteur (0,3 à 1) qui atténue ce qui passe devant le visage : ellipse en haut au centre de l'image. */
function faceFade(f: FxFrame, x: number, y: number): number {
  const dx = (x - f.w * 0.5) / (f.w * 0.24)
  const dy = (y - f.h * 0.22) / (f.h * 0.16)
  const d = Math.min(1, Math.hypot(dx, dy))
  return 0.3 + 0.7 * d * d * (3 - 2 * d)
}

/** Sprites déjà dessinés (flocons, halos, feuilles…) : créés une seule fois, puis simplement recopiés à chaque image. */
const sprites = new Map<string, HTMLCanvasElement>()

function sprite(key: string, size: number, paint: (c: Ctx, s: number) => void): HTMLCanvasElement {
  let cv = sprites.get(key)
  if (!cv) {
    cv = document.createElement('canvas')
    cv.width = size
    cv.height = size
    paint(cv.getContext('2d')!, size)
    sprites.set(key, cv)
  }
  return cv
}

/** Disque à dégradé radial : `stops` va du centre (0) au bord (1). */
function dotSprite(key: string, stops: Stops): HTMLCanvasElement {
  return sprite(key, 96, (c, s) => {
    const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2)
    for (const [p, col] of stops) g.addColorStop(p, col)
    c.fillStyle = g
    c.fillRect(0, 0, s, s)
  })
}

/** Étoile à quatre branches aux flancs creux, remplie avec le style courant. */
function star4(ctx: Ctx, x: number, y: number, r: number, rot = 0): void {
  if (r < 0.5) return
  const c = r * 0.16
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  ctx.beginPath()
  ctx.moveTo(0, -r)
  ctx.quadraticCurveTo(c, -c, r, 0)
  ctx.quadraticCurveTo(c, c, 0, r)
  ctx.quadraticCurveTo(-c, c, -r, 0)
  ctx.quadraticCurveTo(-c, -c, 0, -r)
  ctx.fill()
  ctx.restore()
}

/** Dégradé conique (ou, sur un navigateur ancien, un dégradé en diagonale). */
function conic(ctx: Ctx, angle: number, cx: number, cy: number, stops: Stops): CanvasGradient {
  const g =
    typeof ctx.createConicGradient === 'function'
      ? ctx.createConicGradient(angle, cx, cy)
      : ctx.createLinearGradient(0, 0, cx * 2, cy * 2)
  for (const [p, col] of stops) g.addColorStop(p, col)
  return g
}

/**
 * Trace (avec le style de trait courant) un cadre arrondi.
 * `prog` < 1 ne trace que cette part du pourtour, en partant du milieu du bord haut vers les deux côtés.
 */
function strokeFrame(ctx: Ctx, x: number, y: number, W: number, H: number, r: number, prog: number): void {
  const rad = Math.max(0, Math.min(r, W / 2, H / 2))
  const per = 2 * (W - 2 * rad) + 2 * (H - 2 * rad) + TAU * rad
  ctx.beginPath()
  ctx.roundRect(x, y, W, H, rad)
  if (prog < 0.999) {
    const len = per * Math.max(0, prog)
    ctx.setLineDash([len, Math.max(0.001, per - len)])
    // le tracé d'un rectangle arrondi commence en haut à gauche : on décale le motif pour partir du milieu du bord haut
    ctx.lineDashOffset = len / 2 - (W / 2 - rad)
  } else {
    ctx.setLineDash([])
  }
  ctx.stroke()
}

// ---------- 1. Neige ----------

/** Flocon net (petit, lointain) et flocon doux, flou de profondeur de champ (grand, proche). */
const SNOW_SHARP: Stops = [
  [0, 'rgba(255,255,255,1)'],
  [0.45, 'rgba(255,255,255,0.92)'],
  [0.75, 'rgba(240,248,255,0.4)'],
  [1, 'rgba(235,245,255,0)'],
]
const SNOW_SOFT: Stops = [
  [0, 'rgba(255,255,255,0.85)'],
  [0.4, 'rgba(255,255,255,0.5)'],
  [1, 'rgba(230,242,255,0)'],
]

interface SnowLayer {
  n: number
  /** Rayon (en u). */
  r: [number, number]
  /** Durée de chute de haut en bas (s) : plus court = plus rapide. */
  fall: [number, number]
  /** Amplitude du balancement (en u). */
  sway: [number, number]
  alpha: number
  soft: boolean
  seed: number
}

/** Trois plans : fond (petits, lents), milieu, premier plan (gros, doux, rapides). */
const SNOW_LAYERS: SnowLayer[] = [
  { n: 60, r: [4, 8], fall: [11, 15], sway: [8, 22], alpha: 0.6, soft: false, seed: 11 },
  { n: 40, r: [8, 14], fall: [6.5, 9], sway: [16, 44], alpha: 0.88, soft: false, seed: 23 },
  { n: 14, r: [22, 40], fall: [3.8, 5.2], sway: [26, 70], alpha: 0.7, soft: true, seed: 37 },
]

function drawNeige(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const { rnd } = kit
  const u = w / 1080
  const a = life(f)
  ctx.save()

  // Voile bleuté qui monte du bas de l'image.
  const veil = h * 0.5 * kit.easeOut(f.lt / 1.8)
  if (veil > 2) {
    const g = ctx.createLinearGradient(0, h, 0, h - veil)
    g.addColorStop(0, 'rgba(150,190,240,0.36)')
    g.addColorStop(0.5, 'rgba(175,210,248,0.14)')
    g.addColorStop(1, 'rgba(190,220,250,0)')
    ctx.globalAlpha = a
    ctx.fillStyle = g
    ctx.fillRect(0, h - veil, w, veil)
  }

  for (const L of SNOW_LAYERS) {
    const img = dotSprite(L.soft ? 'neige-doux' : 'neige-net', L.soft ? SNOW_SOFT : SNOW_SHARP)
    for (let i = 0; i < L.n; i++) {
      // Chaque flocon boucle sur sa propre durée de chute ; à chaque passage il repart d'une nouvelle abscisse.
      const fall = lerp(L.fall[0], L.fall[1], rnd(i, L.seed + 1))
      const cyc = f.lt / fall + rnd(i, L.seed + 2)
      const c = Math.floor(cyc)
      const p = cyc - c
      const r = u * lerp(L.r[0], L.r[1], rnd(i, L.seed + 3))
      const x0 = (-0.12 + 1.1 * rnd(i + 97 * c, L.seed + 4)) * w
      const sway = u * lerp(L.sway[0], L.sway[1], rnd(i, L.seed + 5))
      const wobble = f.lt * lerp(0.8, 1.8, rnd(i, L.seed + 6)) + rnd(i, L.seed + 7) * TAU
      // Légère dérive vers la droite en tombant, et oscillation de part et d'autre.
      const x = x0 + p * h * 0.1 + sway * Math.sin(wobble)
      const y = -r + p * (h + 2 * r)
      let al = L.alpha * lerp(0.65, 1, rnd(i, L.seed + 8)) * a
      if (L.soft) al *= faceFade(f, x, y)
      ctx.globalAlpha = al
      ctx.drawImage(img, x - r, y - r, 2 * r, 2 * r)
    }
  }
  ctx.restore()
}

// ---------- 2. Bulles de savon ----------

const BUBBLE_COUNT = 24
/** Durée de l'éclatement (s). */
const POP_TIME = 0.3

/** Une bulle : corps presque transparent, liseré irisé et fin trait de lumière au bord. Le rayon visible vaut 0,47 de la largeur. */
function bubbleSprite(): HTMLCanvasElement {
  return sprite('bulle', 256, (c, s) => {
    const m = s / 2
    const R = s * 0.47
    const body = c.createRadialGradient(m + R * 0.1, m + R * 0.1, R * 0.1, m, m, R)
    body.addColorStop(0, 'rgba(200,230,255,0.02)')
    body.addColorStop(0.62, 'rgba(190,225,255,0.07)')
    body.addColorStop(0.88, 'rgba(230,245,255,0.22)')
    body.addColorStop(1, 'rgba(255,255,255,0.34)')
    c.fillStyle = body
    c.beginPath()
    c.arc(m, m, R, 0, TAU)
    c.fill()
    // Liseré irisé : rose, jaune, vert, bleu, violet.
    c.strokeStyle = conic(c, 0, m, m, [
      [0, 'rgba(255,130,200,0.6)'],
      [0.2, 'rgba(255,225,120,0.5)'],
      [0.4, 'rgba(120,255,190,0.5)'],
      [0.6, 'rgba(110,200,255,0.6)'],
      [0.8, 'rgba(190,140,255,0.55)'],
      [1, 'rgba(255,130,200,0.6)'],
    ])
    c.lineWidth = R * 0.085
    c.beginPath()
    c.arc(m, m, R * 0.94, 0, TAU)
    c.stroke()
    // Fin trait blanc tout au bord.
    c.strokeStyle = 'rgba(255,255,255,0.55)'
    c.lineWidth = R * 0.02
    c.beginPath()
    c.arc(m, m, R * 0.995, 0, TAU)
    c.stroke()
    // Croissant de lumière traversée, en bas à droite.
    c.strokeStyle = 'rgba(150,225,255,0.4)'
    c.lineWidth = R * 0.07
    c.lineCap = 'round'
    c.beginPath()
    c.arc(m, m, R * 0.8, 0.15 * Math.PI, 0.45 * Math.PI)
    c.stroke()
  })
}

function drawBulles(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const { rnd } = kit
  const u = w / 1080
  const a = life(f)
  const body = bubbleSprite()
  ctx.save()
  ctx.lineCap = 'round'
  for (let i = 0; i < BUBBLE_COUNT; i++) {
    // Cycle d'une bulle : montée depuis le bas, éclatement à une hauteur tirée au hasard, puis pause.
    const cross = lerp(5, 8.5, rnd(i, 1)) // secondes pour traverser toute l'image
    const cycle = cross * 1.1
    const tt = f.lt + (rnd(i, 2) - 0.4) * cycle * 1.1 // certaines sont déjà en route, d'autres naissent plus tard
    if (tt < 0) continue
    const c = Math.floor(tt / cycle)
    const t = tt - c * cycle
    const k = i + 61 * c
    const speed = h / cross
    const y0 = h * 1.08
    const popAt = lerp(0.16, 0.72, rnd(k, 3)) * h
    const rise = (y0 - popAt) / speed
    if (t > rise + POP_TIME) continue

    const s = Math.min(t, rise) // temps de montée écoulé (figé pendant l'éclatement)
    const g = s / rise
    const r0 = u * lerp(24, 92, Math.pow(rnd(i, 4), 1.5))
    const r = r0 * (1 + 0.22 * g) // elle grossit en montant
    const phase = rnd(i, 6) * TAU
    const x =
      (0.1 + 0.8 * rnd(k, 7)) * w +
      u * lerp(16, 46, rnd(i, 5)) * Math.sin(s * lerp(1, 2.1, rnd(i, 8)) + phase) +
      (rnd(k, 9) - 0.5) * 0.14 * w * g
    const y = y0 - speed * s

    if (t < rise) {
      // Montée : sprite légèrement déformé, puis reflets blancs (qui ne tournent pas avec le liseré).
      const wob = 0.05 * Math.sin(t * 3.1 + phase)
      ctx.globalAlpha = a * kit.easeOut(t / 0.45)
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(1 + wob, 1 - wob)
      ctx.save()
      ctx.rotate(rnd(i, 10) * TAU)
      const D = r / 0.47
      ctx.drawImage(body, -D / 2, -D / 2, D, D)
      ctx.restore()
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'
      ctx.lineWidth = r * 0.09
      ctx.beginPath()
      ctx.arc(0, 0, r * 0.8, 1.12 * Math.PI, 1.4 * Math.PI)
      ctx.stroke()
      ctx.fillStyle = 'rgba(255,255,255,0.75)'
      ctx.beginPath()
      ctx.ellipse(-r * 0.46, -r * 0.5, r * 0.07, r * 0.045, -0.9, 0, TAU)
      ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,0.35)'
      ctx.beginPath()
      ctx.arc(r * 0.45, r * 0.42, r * 0.05, 0, TAU)
      ctx.fill()
      ctx.restore()
    } else {
      // Éclatement : un anneau qui s'étend et s'efface, un second plus fin et irisé, quelques gouttelettes.
      const q = (t - rise) / POP_TIME
      const e = kit.easeOut(q)
      ctx.globalAlpha = a * (1 - q)
      ctx.strokeStyle = 'rgba(240,250,255,1)'
      ctx.lineWidth = u * (4.5 * (1 - q) + 0.8)
      ctx.beginPath()
      ctx.arc(x, y, r * (1 + 0.5 * e), 0, TAU)
      ctx.stroke()
      ctx.strokeStyle = 'rgba(255,170,220,1)'
      ctx.lineWidth = u * (2 * (1 - q) + 0.5)
      ctx.beginPath()
      ctx.arc(x, y, r * (1 + 0.28 * e), 0, TAU)
      ctx.stroke()
      ctx.fillStyle = 'rgba(235,248,255,1)'
      for (let j = 0; j < 7; j++) {
        const ang = phase + (j * TAU) / 7
        const dist = r * (0.9 + 0.8 * e)
        ctx.beginPath()
        ctx.arc(x + Math.cos(ang) * dist, y + Math.sin(ang) * dist, u * 2.6 * (1 - q), 0, TAU)
        ctx.fill()
      }
    }
  }
  ctx.restore()
}

// ---------- 3. Cœurs qui montent ----------

const HEART_COLORS = [
  { fill: '#ff5c8d', halo: 'rgba(255,92,141,0.26)' }, // rose
  { fill: '#e5173f', halo: 'rgba(229,23,63,0.26)' }, // rouge
  { fill: '#ff7e6b', halo: 'rgba(255,126,107,0.26)' }, // corail
  { fill: '#ffa3c4', halo: 'rgba(255,163,196,0.26)' }, // rose pâle
  { fill: '#f0328a', halo: 'rgba(240,50,138,0.26)' }, // fuchsia
]
const HEART_COUNT = 24

function drawCoeurs(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const { rnd, clamp } = kit
  const u = w / 1080
  const a = life(f, 0.3)
  for (let i = 0; i < HEART_COUNT; i++) {
    const T = lerp(3.4, 5.4, rnd(i, 1)) // durée de la montée
    const tt = f.lt + (rnd(i, 2) - 0.3) * T * 1.1 // départs étalés : certains cœurs sont déjà en route
    if (tt < 0) continue
    const cyc = tt / T
    const c = Math.floor(cyc)
    const p = cyc - c
    const k = i + 53 * c
    const size = u * lerp(44, 128, Math.pow(rnd(i, 3), 1.3))
    // Ondulation : un ou deux aller-retours de part et d'autre de la trajectoire pendant la montée.
    const x =
      (0.07 + 0.82 * rnd(k, 4)) * w +
      u * lerp(24, 70, rnd(i, 5)) * Math.sin(p * TAU * lerp(1.2, 2.4, rnd(i, 6)) + rnd(i, 7) * TAU)
    const y = h * (1.06 - 0.96 * p)
    // Apparition au bas, puis estompage dans la seconde moitié de la montée (donc léger devant le visage).
    const fade = kit.easeOut(p / 0.08) * (1 - Math.pow(clamp((p - 0.45) / 0.47), 1.3))
    const al = 0.95 * fade * a * faceFade(f, x, y)
    if (al < 0.01) continue
    const angle = (rnd(i, 8) - 0.5) * 16 + 20 * Math.sin(p * TAU * 1.1 + rnd(i, 9) * TAU)
    const beat = 1 + 0.05 * Math.sin(f.lt * 9 + rnd(i, 10) * TAU)
    const col = HEART_COLORS[Math.floor(rnd(i, 11) * HEART_COLORS.length)]!
    kit.place(f, x, y, kit.easeBack(p / 0.1) * beat, angle, al, () => {
      kit.heart(ctx, 0, 0, size * 1.2, col.halo)
      kit.heart(ctx, 0, 0, size, col.fill)
      // Petit reflet sur le lobe gauche.
      ctx.fillStyle = 'rgba(255,255,255,0.4)'
      ctx.beginPath()
      ctx.ellipse(-size * 0.27, -size * 0.2, size * 0.1, size * 0.05, -0.9, 0, TAU)
      ctx.fill()
    })
  }
}

// ---------- 4. Feuilles d'automne ----------

const LEAF_COLORS = [
  { dark: '#8c2f0e', mid: '#d4561a', light: '#f08a2c' }, // orange
  { dark: '#6e2410', mid: '#b4401b', light: '#d9692f' }, // rouille
  { dark: '#a1620a', mid: '#e0a21a', light: '#f6cf4a' }, // jaune
  { dark: '#7a2a0c', mid: '#c4511a', light: '#e88a3a' }, // orange brûlé
  { dark: '#8a4a0a', mid: '#c98a1c', light: '#e9b94a' }, // ocre
]
const LEAF_COUNT = 18

/** Flanc droit d'une feuille lobée : [contrôle x, contrôle y, point x, point y], de la pointe vers la base (en longueurs de feuille). */
const LOBED: [number, number, number, number][] = [
  [0.3, -0.46, 0.11, -0.3],
  [0.52, -0.31, 0.11, -0.12],
  [0.64, -0.02, 0.12, 0.08],
  [0.54, 0.2, 0.09, 0.26],
  [0.22, 0.36, 0, 0.42],
]

/** Contour d'une feuille de longueur `L`, centré sur l'origine, pointe en haut. Forme 0 : lobée ; forme 1 : ovale pointue. */
function leafPath(c: Ctx, L: number, shape: 0 | 1): void {
  c.beginPath()
  c.moveTo(0, -0.5 * L)
  if (shape === 0) {
    for (const [cx, cy, x, y] of LOBED) c.quadraticCurveTo(cx * L, cy * L, x * L, y * L)
    // Retour par le flanc gauche, symétrique.
    for (let i = LOBED.length - 1; i >= 0; i--) {
      const [cx, cy] = LOBED[i]!
      const prev = i > 0 ? LOBED[i - 1]! : [0, 0, 0, -0.5]
      c.quadraticCurveTo(-cx * L, cy * L, -prev[2]! * L, prev[3]! * L)
    }
  } else {
    c.bezierCurveTo(0.12 * L, -0.4 * L, 0.46 * L, -0.2 * L, 0.38 * L, 0.1 * L)
    c.bezierCurveTo(0.33 * L, 0.3 * L, 0.12 * L, 0.4 * L, 0, 0.42 * L)
    c.bezierCurveTo(-0.12 * L, 0.4 * L, -0.33 * L, 0.3 * L, -0.38 * L, 0.1 * L)
    c.bezierCurveTo(-0.46 * L, -0.2 * L, -0.12 * L, -0.4 * L, 0, -0.5 * L)
  }
  c.closePath()
}

/** Une feuille prête à poser : dégradé, bord, demi-feuille éclairée, nervure, nervures latérales et queue. `back` : le revers, plus terne. */
function leafSprite(shape: 0 | 1, ci: number, back: boolean): HTMLCanvasElement {
  return sprite(`feuille-${shape}-${ci}-${back ? 'dos' : 'face'}`, 192, (c, s) => {
    const L = s * 0.78
    const col = LEAF_COLORS[ci]!
    c.translate(s / 2, s / 2)
    leafPath(c, L, shape)
    const g = c.createLinearGradient(0, L * 0.45, 0, -L * 0.5)
    g.addColorStop(0, back ? '#5a3a24' : col.dark)
    g.addColorStop(0.5, back ? '#8a5a38' : col.mid)
    g.addColorStop(1, back ? '#a87348' : col.light)
    c.fillStyle = g
    c.fill()
    c.lineJoin = 'round'
    c.lineWidth = L * 0.014
    c.strokeStyle = 'rgba(70,25,5,0.55)'
    c.stroke()
    // Demi-feuille éclairée.
    c.save()
    leafPath(c, L, shape)
    c.clip()
    c.fillStyle = 'rgba(255,236,190,0.12)'
    c.fillRect(-L, -L, L, 2 * L)
    c.restore()
    // Nervures.
    c.lineCap = 'round'
    c.strokeStyle = back ? 'rgba(255,230,190,0.28)' : 'rgba(80,28,8,0.6)'
    c.lineWidth = L * 0.022
    c.beginPath()
    c.moveTo(0, L * 0.4)
    c.lineTo(0, -L * 0.36)
    c.stroke()
    c.lineWidth = L * 0.013
    for (let k = 0; k < 4; k++) {
      const y = L * (0.28 - 0.17 * k)
      for (const side of [-1, 1]) {
        c.beginPath()
        c.moveTo(0, y)
        c.quadraticCurveTo(side * L * 0.12, y - L * 0.02, side * L * 0.3 * (1 - k * 0.12), y - L * 0.14)
        c.stroke()
      }
    }
    // Queue.
    c.strokeStyle = '#5a3414'
    c.lineWidth = L * 0.03
    c.beginPath()
    c.moveTo(0, L * 0.4)
    c.lineTo(L * 0.02, L * 0.49)
    c.stroke()
  })
}

function drawFeuilles(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const { rnd } = kit
  const u = w / 1080
  const a = life(f)
  ctx.save()
  for (let i = 0; i < LEAF_COUNT; i++) {
    // Les grandes sont proches : elles tombent plus vite. Chaque feuille boucle sur sa durée, à une nouvelle abscisse.
    const near = rnd(i, 4)
    const fall = lerp(8.5, 5, near)
    const cyc = f.lt / fall + rnd(i, 1)
    const c = Math.floor(cyc)
    const p = cyc - c
    const k = i + 71 * c
    const size = u * lerp(70, 150, near)
    const om = lerp(1.3, 2.1, rnd(i, 5)) // rythme du balancement
    const ph = rnd(i, 6) * TAU
    const sway = u * lerp(55, 130, rnd(i, 8))
    // Chute en pendule : la feuille glisse d'un côté, puis de l'autre, en penchant dans le sens du mouvement.
    const x = (0.05 + 0.9 * rnd(k, 2)) * w + sway * Math.sin(om * f.lt + ph) + 0.25 * sway * Math.sin(2.7 * om * f.lt + 2 * ph) + 0.06 * w * p
    const y = -size + p * (h + 2 * size) + u * 14 * Math.sin(2 * om * f.lt + ph)
    const spin = (rnd(i, 10) - 0.5) * 70
    const rot = rnd(i, 9) * TAU + (spin * f.lt + 38 * Math.cos(om * f.lt + ph)) * RAD
    // Fausse rotation 3D : la feuille se retourne (face, puis revers) en écrasant sa largeur.
    const flip = Math.cos(f.lt * lerp(1.8, 3.6, rnd(i, 11)) + ph)
    const sx = Math.max(0.08, Math.abs(flip))
    const al = lerp(0.8, 1, near) * a * faceFade(f, x, y)
    if (al < 0.01) continue
    const shape = rnd(i, 12) < 0.5 ? 0 : 1
    const img = leafSprite(shape, Math.floor(rnd(i, 13) * LEAF_COLORS.length), flip < 0)
    const D = size * (192 / (192 * 0.78))
    ctx.globalAlpha = al
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(rot)
    ctx.scale(sx, 1)
    ctx.drawImage(img, -D / 2, -D / 2, D, D)
    ctx.restore()
  }
  ctx.restore()
}

// ---------- 5. Pluie fine ----------

interface RainLayer {
  n: number
  /** Longueur d'un trait (en u). */
  len: [number, number]
  /** Épaisseur (en u). */
  width: number
  /** Durée de chute (s). */
  fall: [number, number]
  alpha: number
  seed: number
}

/** Deux plans : fond (traits courts, fins, lents) et premier plan (longs, plus épais, rapides). */
const RAIN_LAYERS: RainLayer[] = [
  { n: 70, len: [38, 70], width: 1.6, fall: [0.85, 1.25], alpha: 0.3, seed: 5 },
  { n: 46, len: [110, 190], width: 2.6, fall: [0.5, 0.75], alpha: 0.45, seed: 17 },
]
/** Inclinaison : décalage horizontal par pixel de chute (la pluie file vers la gauche). */
const RAIN_SLANT = 0.2
const SPLASH_COUNT = 20
/** Durée d'une éclaboussure (s). */
const SPLASH_TIME = 0.34

function drawPluie(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const { rnd } = kit
  const u = w / 1080
  const a = life(f, 0.4)

  // Voile gris-bleu, léger.
  kit.grade(f, [['multiply', '#b4c3d4', 0.5], ['soft-light', '#5f7f9f', 0.3]], a)

  ctx.save()
  ctx.lineCap = 'round'
  ctx.strokeStyle = 'rgb(222,234,248)'
  for (const L of RAIN_LAYERS) {
    ctx.globalAlpha = L.alpha * a
    ctx.lineWidth = u * L.width
    ctx.beginPath()
    for (let i = 0; i < L.n; i++) {
      const fall = lerp(L.fall[0], L.fall[1], rnd(i, L.seed + 1))
      const cyc = f.lt / fall + rnd(i, L.seed + 2)
      const c = Math.floor(cyc)
      const p = cyc - c
      const len = u * lerp(L.len[0], L.len[1], rnd(i, L.seed + 3))
      // Abscisse en haut de l'image, tirée à chaque passage : la pluie ne se répète pas.
      const top = rnd(i + 83 * c, L.seed + 4) * (w + RAIN_SLANT * (h + len))
      const hy = p * (h + len) // pointe du trait (le trait entre par le haut et sort par le bas)
      const hx = top - RAIN_SLANT * hy
      ctx.moveTo(hx + RAIN_SLANT * len, hy - len)
      ctx.lineTo(hx, hy)
    }
    ctx.stroke()
  }

  // Éclaboussures au sol : demi-anneau aplati qui s'étend, et deux gouttelettes qui sautent.
  ctx.lineWidth = u * 1.8
  ctx.strokeStyle = 'rgb(228,240,255)'
  ctx.fillStyle = 'rgb(228,240,255)'
  for (let i = 0; i < SPLASH_COUNT; i++) {
    const per = lerp(0.5, 0.9, rnd(i, 41))
    const cyc = f.lt / per + rnd(i, 42)
    const c = Math.floor(cyc)
    const q = ((cyc - c) * per) / SPLASH_TIME
    if (q >= 1) continue
    const k = i + 71 * c
    const depth = rnd(k, 44) // 0 : loin, 1 : proche
    const sx = (0.04 + 0.92 * rnd(k, 43)) * w
    const sy = h * (0.8 + 0.18 * depth)
    const sz = u * lerp(0.7, 1.35, depth)
    const rx = sz * (8 + 24 * kit.easeOut(q))
    ctx.globalAlpha = a * 0.55 * (1 - q)
    ctx.lineWidth = sz * 1.8
    ctx.beginPath()
    ctx.ellipse(sx, sy, rx, rx * 0.3, 0, Math.PI, TAU)
    ctx.stroke()
    for (const side of [-1, 1]) {
      const jump = sz * 30 * Math.sin(Math.PI * q) * (0.6 + 0.4 * rnd(k, 45 + side))
      ctx.beginPath()
      ctx.arc(sx + side * rx * 0.55, sy - jump, sz * 1.8 * (1 - q), 0, TAU)
      ctx.fill()
    }
  }
  ctx.restore()
}

// ---------- 6. Lucioles ----------

const FIREFLY_COUNT = 36
/** Point lumineux jaune-vert : cœur très clair, halo qui s'éteint doucement. */
const FIREFLY_STOPS: Stops = [
  [0, 'rgba(255,255,225,1)'],
  [0.06, 'rgba(255,255,200,0.95)'],
  [0.16, 'rgba(225,255,110,0.72)'],
  [0.42, 'rgba(170,240,60,0.26)'],
  [1, 'rgba(120,200,30,0)'],
]

function drawLucioles(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const { rnd } = kit
  const u = w / 1080
  const a = life(f, 0.6)

  // Début de soirée : l'image s'assombrit un peu, ce qui fait ressortir les lueurs.
  kit.grade(f, [['multiply', '#8697a4', 0.28]], a)
  kit.vignette(f, 0.32 * a)

  const glow = dotSprite('luciole', FIREFLY_STOPS)
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  for (let i = 0; i < FIREFLY_COUNT; i++) {
    // Trajectoire de Lissajous lente autour d'un point d'ancrage (plutôt dans la moitié basse).
    const cx = (0.05 + 0.9 * rnd(i, 1)) * w
    const cy = (0.2 + 0.72 * Math.sqrt(rnd(i, 2))) * h
    const x =
      cx +
      u * lerp(50, 170, rnd(i, 3)) * Math.sin(f.lt * lerp(0.18, 0.5, rnd(i, 6)) + rnd(i, 7) * TAU) +
      u * 4 * Math.sin(f.lt * 3.3 + i)
    const y =
      cy +
      u * lerp(40, 130, rnd(i, 4)) * Math.sin(f.lt * lerp(0.15, 0.45, rnd(i, 8)) + rnd(i, 9) * TAU) +
      u * 4 * Math.cos(f.lt * 2.9 + i * 1.7)
    // Pulsation à un rythme propre à chaque luciole.
    const pulse = 0.5 + 0.5 * Math.sin(f.lt * lerp(1.2, 3.4, rnd(i, 10)) + rnd(i, 11) * TAU)
    const b = 0.1 + 0.9 * Math.pow(pulse, 2.2)
    const R = u * lerp(44, 100, rnd(i, 12)) * (0.7 + 0.5 * b)
    const appear = kit.easeOut((f.lt - rnd(i, 13) * 0.8) / 0.5) // allumage échelonné
    ctx.globalAlpha = a * b * appear * faceFade(f, x, y)
    ctx.drawImage(glow, x - R, y - R, 2 * R, 2 * R)
  }
  ctx.restore()
}

// ---------- 7. Étoiles filantes ----------

const STAR_GLOW: Stops = [
  [0, 'rgba(255,255,255,1)'],
  [0.12, 'rgba(235,245,255,0.8)'],
  [0.4, 'rgba(170,205,255,0.22)'],
  [1, 'rgba(140,180,255,0)'],
]
const SHOOTER_COUNT = 6
const TWINKLE_COUNT = 14

function drawEtoilesFilantes(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const { rnd, clamp } = kit
  const u = w / 1080
  const a = life(f, 0.4)
  const halo = dotSprite('etoile-halo', STAR_GLOW)
  ctx.save()

  // Ciel de nuit, léger, en haut de l'image.
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.6)
  sky.addColorStop(0, 'rgba(10,18,52,0.34)')
  sky.addColorStop(1, 'rgba(10,18,52,0)')
  ctx.globalAlpha = a
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, h * 0.6)

  // Petites étoiles qui scintillent, repoussées sur les côtés du visage.
  for (let i = 0; i < TWINKLE_COUNT; i++) {
    let x = (0.05 + 0.9 * rnd(i, 21)) * w
    const y = (0.04 + 0.4 * rnd(i, 22)) * h
    if (Math.abs(x - w / 2) < w * 0.2 && y > h * 0.07 && y < h * 0.4) {
      x = x < w / 2 ? lerp(0.05, 0.28, rnd(i, 23)) * w : lerp(0.72, 0.95, rnd(i, 23)) * w
    }
    const tw = Math.max(0, Math.sin(f.lt * lerp(2.2, 5, rnd(i, 24)) + rnd(i, 25) * TAU))
    const k = tw * tw
    const appear = kit.easeOut((f.lt - rnd(i, 27) * 0.6) / 0.4)
    const r = u * lerp(10, 22, rnd(i, 26)) * (0.25 + 0.75 * k)
    ctx.globalAlpha = a * appear * (0.35 + 0.65 * k)
    ctx.drawImage(halo, x - r * 2.2, y - r * 2.2, r * 4.4, r * 4.4)
    ctx.fillStyle = 'rgb(255,255,255)'
    star4(ctx, x, y, r, 0)
    star4(ctx, x, y, r * 0.55, Math.PI / 4)
  }

  // Traînées. Le programme se répète toutes les ~3 s si l'effet est allongé, et se resserre s'il est raccourci.
  const cycles = Math.max(1, Math.round(f.d / 3))
  const span = f.d / cycles
  const c = Math.min(cycles - 1, Math.floor(f.lt / span))
  const tc = f.lt - c * span
  const dur = Math.min(0.95, span * 0.3)
  for (let j = 0; j < SHOOTER_COUNT; j++) {
    const key = j + 29 * c
    const t0 = span * (0.03 + 0.6 * (j / (SHOOTER_COUNT - 1))) + span * 0.04 * rnd(key, 1)
    const q = (tc - t0) / (dur * lerp(0.85, 1.15, rnd(key, 2)))
    if (q < 0 || q > 1) continue
    const dir = rnd(key, 3) > 0.75 ? -1 : 1 // la plupart filent vers la gauche, quelques-unes vers la droite
    const ang = lerp(22, 38, rnd(key, 4)) * RAD
    const travel = w * lerp(0.7, 1.1, rnd(key, 5))
    const sx = dir > 0 ? w * lerp(0.5, 1.1, rnd(key, 6)) : w * lerp(-0.1, 0.5, rnd(key, 6))
    const sy = h * lerp(0.03, 0.3, rnd(key, 7))
    const vx = -dir * Math.cos(ang)
    const vy = Math.sin(ang)
    const pos = 1 - Math.pow(1 - q, 1.7) // elle ralentit en fin de course
    const hx = sx + vx * travel * pos
    const hy = sy + vy * travel * pos
    const out = clamp((q - 0.7) / 0.3)
    const len = u * lerp(240, 420, rnd(key, 8)) * clamp(q / 0.15) * (1 - out * out)
    const alpha = a * clamp(q / 0.08) * (1 - out)
    const tx = hx - vx * len
    const ty = hy - vy * len
    const wide = u * 7
    const nx = -vy
    const ny = vx

    const g = ctx.createLinearGradient(hx, hy, tx, ty)
    g.addColorStop(0, 'rgba(255,255,255,0.95)')
    g.addColorStop(0.3, 'rgba(190,220,255,0.5)')
    g.addColorStop(1, 'rgba(140,180,255,0)')
    ctx.globalAlpha = alpha
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(hx + nx * wide, hy + ny * wide)
    ctx.lineTo(tx, ty)
    ctx.lineTo(hx - nx * wide, hy - ny * wide)
    ctx.closePath()
    ctx.fill()
    // Cœur de la traînée, plus fin et plus clair.
    ctx.strokeStyle = g
    ctx.lineWidth = u * 2.4
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(hx, hy)
    ctx.lineTo(tx, ty)
    ctx.stroke()
    // Tête : halo, point blanc et étincelle.
    const R = u * 34
    ctx.drawImage(halo, hx - R, hy - R, 2 * R, 2 * R)
    ctx.fillStyle = 'rgb(255,255,255)'
    ctx.beginPath()
    ctx.arc(hx, hy, u * 5.5, 0, TAU)
    ctx.fill()
    star4(ctx, hx, hy, u * 26 * (1 - 0.5 * q), 0)
  }
  ctx.restore()
}

// ---------- 8. Contour arc-en-ciel ----------

/** Tour complet de teintes : la dernière couleur reprend la première pour que le dégradé conique se referme sans couture. */
const RAINBOW: Stops = Array.from({ length: 9 }, (_, k) => [k / 8, `hsl(${k * 45},96%,58%)`] as [number, string])
/** Passes de lueur, de la plus large (très transparente) au trait lui-même : [multiple de l'épaisseur, opacité]. */
const RAINBOW_PASSES: [number, number][] = [
  [2.8, 0.09],
  [2, 0.14],
  [1.45, 0.24],
  [1, 0.98],
]

function drawContourArc(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const u = w / 1080
  const a = kit.fadeOut(f, 0.3)
  // Le contour se dessine depuis le milieu du bord haut, vers les deux côtés.
  const prog = kit.easeInOut(f.lt / Math.min(1.1, f.d * 0.35))
  if (prog <= 0.002) return
  const lw = u * 26
  const inset = u * 18 + lw / 2
  const R = u * 84
  const x = inset
  const y = inset
  const W = w - 2 * inset
  const H = h - 2 * inset
  const grad = conic(ctx, (f.lt / 3.2) * TAU, w / 2, h / 2, RAINBOW)

  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = grad
  for (const [m, al] of RAINBOW_PASSES) {
    ctx.lineWidth = lw * m
    ctx.globalAlpha = a * al * kit.clamp(prog * 20)
    strokeFrame(ctx, x, y, W, H, R, prog)
  }
  // Reflet blanc le long du tube, côté intérieur.
  const s = lw * 0.22
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'
  ctx.lineWidth = u * 3
  ctx.globalAlpha = a * kit.clamp(prog * 20)
  strokeFrame(ctx, x + s, y + s, W - 2 * s, H - 2 * s, R - s, prog)
  ctx.restore()
}

/** Raccourcit une ligne (police déjà réglée) pour qu'elle tienne dans `maxW`, en finissant par « … » si elle est coupée. */
function clipLine(ctx: Ctx, line: string, maxW: number): string {
  if (ctx.measureText(line).width <= maxW) return line
  let s = line
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) s = s.slice(0, -1)
  return `${s.trimEnd()}…`
}

// ---------- 9. Cadre néon ----------

/** Lueur d'un tube : [multiple de l'épaisseur, opacité], des traits de plus en plus larges et transparents. */
const NEON_GLOW: [number, number][] = [
  [9, 0.04],
  [6.5, 0.06],
  [4.6, 0.1],
  [3.2, 0.17],
  [2.2, 0.3],
  [1.5, 0.55],
]

/**
 * Intensité d'un tube pendant l'allumage : `s` va de 0 à 1.
 * Trois allumages hésitants (le dernier tient), puis un très léger ronronnement.
 */
function flicker(s: number, lt: number): number {
  let k = 1
  if (s < 0.12) k = 0
  else if (s < 0.2) k = 0.75
  else if (s < 0.32) k = 0.03
  else if (s < 0.44) k = 0.9
  else if (s < 0.52) k = 0.06
  else if (s < 0.63) k = 1
  else if (s < 0.67) k = 0.45
  return k * (0.975 + 0.025 * Math.sin(lt * 47))
}

/** Tubes allumés déjà dessinés, par taille et par couleur : lueur, cœur et filament ne dépendent que de la taille. */
const litTubes = new Map<string, HTMLCanvasElement>()

/** Marge autour du tracé : la lueur la plus large déborde de la moitié de son épaisseur. */
const neonPad = (lw: number): number => Math.ceil(lw * 5)

/** Tube allumé à pleine intensité (lueur en traits superposés, cœur coloré, filament blanc), dessiné une fois par taille. */
function litTube(frame: [number, number, number, number, number], lw: number, halo: string, core: string, filament: string): HTMLCanvasElement {
  const [, , W, H, r] = frame
  const pad = neonPad(lw)
  const key = `${halo}|${Math.round(W)}x${Math.round(H)}|${Math.round(lw * 10)}|${Math.round(r)}`
  let cv = litTubes.get(key)
  if (!cv) {
    if (litTubes.size >= 8) litTubes.clear() // quelques tailles (aperçu, export) suffisent ; pas de croissance sans fin
    cv = document.createElement('canvas')
    cv.width = Math.ceil(W + 2 * pad)
    cv.height = Math.ceil(H + 2 * pad)
    const c = cv.getContext('2d')!
    c.lineCap = 'round'
    c.lineJoin = 'round'
    c.strokeStyle = halo
    for (const [m, al] of NEON_GLOW) {
      c.lineWidth = lw * m
      c.globalAlpha = al
      strokeFrame(c, pad, pad, W, H, r, 1)
    }
    c.globalAlpha = 1
    c.strokeStyle = core
    c.lineWidth = lw
    strokeFrame(c, pad, pad, W, H, r, 1)
    c.strokeStyle = filament
    c.lineWidth = lw * 0.34
    strokeFrame(c, pad, pad, W, H, r, 1)
    litTubes.set(key, cv)
  }
  return cv
}

/** Un tube de néon : tube éteint, puis (selon l'intensité `k`) le tube allumé recopié depuis son dessin en cache. */
function neonTube(
  ctx: Ctx,
  frame: [number, number, number, number, number],
  lw: number,
  halo: string,
  core: string,
  filament: string,
  k: number,
  a: number,
): void {
  const [x, y, W, H, r] = frame
  // Tube de verre éteint (visible tant que le néon n'est pas allumé).
  ctx.globalAlpha = a * (1 - 0.85 * k) * 0.8
  ctx.strokeStyle = 'rgb(58,50,70)'
  ctx.lineWidth = lw
  strokeFrame(ctx, x, y, W, H, r, 1)
  if (k <= 0.01) return
  const pad = neonPad(lw)
  ctx.globalAlpha = a * Math.min(1, k)
  ctx.drawImage(litTube(frame, lw, halo, core, filament), x - pad, y - pad)
}

function drawCadreNeon(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const u = w / 1080
  const a = kit.fadeOut(f, 0.3)
  const ignite = Math.min(1.4, f.d * 0.4)
  // Le cyan s'allume un tout petit peu après le rose.
  const kPink = flicker(f.lt / ignite, f.lt)
  const kCyan = flicker(f.lt / ignite - 0.06, f.lt + 1)
  const lw = u * 8
  const m = u * 44
  const gap = u * 40

  // L'image s'assombrit un peu : le néon ressort aussi sur une scène claire.
  const lit = Math.max(kPink, kCyan)
  kit.grade(f, [['multiply', '#7d7896', 0.4]], a * lit)
  kit.vignette(f, 0.3 * a * lit)
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  neonTube(ctx, [m, m, w - 2 * m, h - 2 * m, u * 96], lw, '#ff2d95', '#ff5fb0', '#ffe3f1', kPink, a)
  neonTube(ctx, [m + gap, m + gap, w - 2 * (m + gap), h - 2 * (m + gap), u * 56], lw, '#12d8ff', '#3fe9ff', '#e6fdff', kCyan, a)
  ctx.restore()
}

// ---------- 10. Rideau de théâtre ----------

const FOLD_COUNT = 9
const lerpInt = (a: number, b: number, l: number): number => Math.round(lerp(a, b, l))

/** Petit hasard fixe pour dessiner les plis au chargement (la boîte à outils n'existe pas encore à ce moment). */
function fixedRnd(i: number): number {
  const x = Math.sin(i * 91.7 + 13.3) * 43758.5453
  return x - Math.floor(x)
}

/** Teinte du tissu : creux d'un pli (0, rouge sombre) à crête éclairée (1, rouge satiné). */
function curtainShade(l: number): string {
  return `rgb(${lerpInt(58, 214, l)},${lerpInt(5, 46, l)},${lerpInt(14, 66, l)})`
}

/** Dégradé d'un rideau, du bord extérieur au bord intérieur : des plis de largeurs inégales, creux sombres et crêtes claires. */
const CURTAIN_STOPS: Stops = (() => {
  const widths = Array.from({ length: FOLD_COUNT }, (_, i) => 0.7 + 0.6 * fixedRnd(i))
  const total = widths.reduce((s, v) => s + v, 0)
  const out: Stops = []
  let x = 0
  for (let i = 0; i < FOLD_COUNT; i++) {
    const wi = widths[i]! / total
    const bright = 0.8 + 0.2 * fixedRnd(i + 40)
    for (let m = 0; m <= 6; m++) {
      const s = m / 6
      out.push([Math.min(1, x + wi * s), curtainShade(Math.pow(Math.sin(Math.PI * s), 0.9) * bright)])
    }
    x += wi
  }
  return out
})()

/** Un rideau, côté gauche (le droit est son reflet). `edge` : bord intérieur en haut ; il se resserre en s'ouvrant. */
function drawCurtainSide(f: FxFrame, edge: number, pinch: number, flare: number, open: number): void {
  const { ctx, w, h, kit } = f
  const u = w / 1080
  const pad = w * 0.05
  const trace = (): void => {
    ctx.beginPath()
    ctx.moveTo(-pad, 0)
    ctx.lineTo(edge, 0)
    // Le bord intérieur se pince vers le haut et s'évase en bas, comme un rideau retenu par un cordon.
    ctx.quadraticCurveTo(edge - pinch, h * 0.55, edge + flare, h)
    ctx.lineTo(-pad, h)
    ctx.closePath()
  }
  const g = ctx.createLinearGradient(0, 0, edge + flare, 0)
  for (const [p, col] of CURTAIN_STOPS) g.addColorStop(p, col)
  trace()
  kit.shadow(ctx, u * 22, 0, 'rgba(0,0,0,0.5)')
  ctx.fillStyle = g
  ctx.fill()
  kit.noShadow(ctx)

  // Le tissu s'assombrit sous la cantonnière et traîne au sol.
  ctx.save()
  ctx.clip()
  const v = ctx.createLinearGradient(0, 0, 0, h)
  v.addColorStop(0, 'rgba(20,0,4,0.45)')
  v.addColorStop(0.14, 'rgba(20,0,4,0)')
  v.addColorStop(0.7, 'rgba(20,0,4,0)')
  v.addColorStop(1, 'rgba(20,0,4,0.4)')
  ctx.fillStyle = v
  ctx.fillRect(-pad, 0, edge + flare + pad, h)
  ctx.restore()
  // Tranche du rideau.
  ctx.strokeStyle = 'rgba(25,0,6,0.55)'
  ctx.lineWidth = u * 3
  ctx.stroke()

  // Cordon doré qui retient le rideau une fois ouvert, avec son gland.
  if (open > 0.05) {
    const cy = h * 0.6
    const ex = edge - 0.49 * pinch + 0.34 * flare
    ctx.save()
    ctx.globalAlpha = open
    ctx.lineCap = 'round'
    ctx.strokeStyle = '#d9a828'
    ctx.lineWidth = u * 9
    ctx.beginPath()
    ctx.moveTo(-pad, cy - u * 6)
    ctx.quadraticCurveTo(ex / 2, cy + u * 16, ex, cy)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(255,238,170,0.7)'
    ctx.lineWidth = u * 2.5
    ctx.stroke()
    ctx.fillStyle = '#e0b13a'
    ctx.beginPath()
    ctx.arc(ex, cy + u * 4, u * 9, 0, TAU)
    ctx.fill()
    kit.box(ctx, ex - u * 6, cy + u * 10, u * 12, u * 44, u * 6, '#c99a2b')
    ctx.restore()
  }
}

/** Festons : demi-arcs qui pendent entre les `n + 1` points de `x = w` à `x = 0`. */
function festoons(ctx: Ctx, w: number, y0: number, depth: number, n: number, dy: number): void {
  for (let i = 0; i < n; i++) {
    const xa = w - (i * w) / n
    const xb = w - ((i + 1) * w) / n
    ctx.quadraticCurveTo((xa + xb) / 2, y0 + 2 * depth + dy, xb, y0 + dy)
  }
}

/** Cantonnière dorée : bandeau, bord en festons, galon et glands. `lift` la remonte hors du cadre à la sortie. */
function drawPelmet(f: FxFrame, lift: number): void {
  const { ctx, w, h, kit } = f
  const u = w / 1080
  const band = h * 0.042
  const depth = h * 0.024
  const n = 6
  ctx.save()
  ctx.translate(0, -lift)
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(w, 0)
  ctx.lineTo(w, band)
  festoons(ctx, w, band, depth, n, 0)
  ctx.closePath()
  const g = ctx.createLinearGradient(0, 0, 0, band + depth)
  g.addColorStop(0, '#f7e3a0')
  g.addColorStop(0.35, '#d9a928')
  g.addColorStop(0.75, '#a97812')
  g.addColorStop(1, '#7b550d')
  kit.shadow(ctx, u * 20, u * 8, 'rgba(0,0,0,0.5)')
  ctx.fillStyle = g
  ctx.fill()
  kit.noShadow(ctx)

  // Galon : un trait sombre sur le bord, un fin liseré clair un peu au-dessus, et une rangée de clous dorés.
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#6b4a0b'
  ctx.lineWidth = u * 3
  ctx.beginPath()
  ctx.moveTo(w, band)
  festoons(ctx, w, band, depth, n, 0)
  ctx.stroke()
  ctx.strokeStyle = 'rgba(255,240,180,0.75)'
  ctx.lineWidth = u * 2
  ctx.beginPath()
  ctx.moveTo(w, band - u * 12)
  festoons(ctx, w, band, depth, n, -u * 12)
  ctx.stroke()
  ctx.fillStyle = 'rgba(255,244,190,0.9)'
  for (let i = 0; i < 18; i++) {
    ctx.beginPath()
    ctx.arc(((i + 0.5) * w) / 18, band * 0.42, u * 4.5, 0, TAU)
    ctx.fill()
  }
  // Glands aux jonctions des festons.
  for (let i = 1; i < n; i++) {
    const x = w - (i * w) / n
    ctx.fillStyle = '#e8bf4a'
    ctx.beginPath()
    ctx.arc(x, band + u * 4, u * 9, 0, TAU)
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(x - u * 7, band + u * 10)
    ctx.lineTo(x + u * 7, band + u * 10)
    ctx.lineTo(x + u * 4, band + u * 52)
    ctx.lineTo(x - u * 4, band + u * 52)
    ctx.closePath()
    ctx.fillStyle = '#c99a2b'
    ctx.fill()
  }
  ctx.restore()
}

function drawRideau(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const u = w / 1080
  const a = kit.clamp(f.lt / 0.15)
  // Ils partent d'un quart de la largeur (le centre, donc le visage, reste toujours dégagé), s'écartent vers les bords,
  // y restent, puis sortent sur la fin.
  const openDur = Math.min(1.2, f.d * 0.34)
  const open0 = Math.min(0.35, f.d * 0.1)
  const o = kit.easeInOut((f.lt - open0) / openDur)
  const outDur = Math.min(0.45, f.d * 0.15)
  const e = kit.easeInOut((f.lt - (f.d - outDur)) / outDur)
  const rest = w * 0.15
  const edge = lerp(w * 0.25, rest, o)
  const pinch = o * w * 0.04
  const flare = o * w * 0.02
  const away = e * (edge + flare + w * 0.06)

  ctx.save()
  ctx.globalAlpha = a
  // Rideau gauche.
  ctx.save()
  ctx.translate(-away, 0)
  drawCurtainSide(f, edge, pinch, flare, o)
  ctx.restore()
  // Rideau droit : le même, en miroir.
  ctx.save()
  ctx.translate(w + away, 0)
  ctx.scale(-1, 1)
  drawCurtainSide(f, edge, pinch, flare, o)
  ctx.restore()
  drawPelmet(f, e * (h * 0.066 + u * 70))
  ctx.restore()
}

// ---------- 11. Polaroïd ----------

function drawPolaroid(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const u = w / 1080
  const fade = kit.fadeOut(f, 0.3)
  const slideT = kit.clamp(f.lt / 0.8)

  // Dimensions du cadre : tout se déduit de la largeur de l'image.
  const cw = w * 0.7
  const side = cw * 0.07
  const pw = Math.round(cw - 2 * side)
  const ph = Math.round(pw * 1.16)
  const band = cw * 0.27
  const ch = side + ph + band

  // 1) Copie de l'image courante (plan et caméra), prise avant de la recouvrir : toute la largeur, recadrée en hauteur.
  const cropH = Math.min(h, (w * ph) / pw)
  const cropY = Math.min(h - cropH, h * 0.05)
  const snap = f.scratch(pw, ph)
  snap.drawImage(ctx.canvas, 0, cropY, w, cropH, 0, 0, pw, ph)

  // 2) Fond : l'image floutée et assombrie.
  const blur = kit.blurred(f, 0.9)
  ctx.save()
  ctx.globalAlpha = kit.easeInOut(f.lt / 0.3) * fade
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(blur, 0, 0, w, h)
  ctx.fillStyle = 'rgba(20,14,10,0.5)'
  ctx.fillRect(0, 0, w, h)
  ctx.restore()

  // 3) Le cadre glisse depuis le bas, rebondit, puis se pose légèrement incliné.
  const cx = w * 0.48
  const cy = h * 0.46 + (1 - kit.easeBack(slideT)) * h * 0.75 + (1 - fade) * u * 50
  const tilt = -3 + (1 - slideT) * 10
  const alpha = kit.clamp(f.lt / 0.12) * fade

  kit.place(f, cx, cy, 0.94 + 0.06 * fade, tilt, alpha, () => {
    // Papier, avec son ombre portée.
    kit.shadow(ctx, u * 38, u * 20, 'rgba(0,0,0,0.5)')
    kit.box(ctx, -cw / 2, -ch / 2, cw, ch, u * 10, '#fbfaf5')
    kit.noShadow(ctx)
    const paper = ctx.createLinearGradient(0, -ch / 2, 0, ch / 2)
    paper.addColorStop(0, 'rgba(255,255,255,0.7)')
    paper.addColorStop(1, 'rgba(228,220,200,0.35)')
    ctx.fillStyle = paper
    ctx.beginPath()
    ctx.roundRect(-cw / 2, -ch / 2, cw, ch, u * 10)
    ctx.fill()

    // La photo : l'image du montage, légèrement réchauffée, avec vignettage et reflet.
    const px = -pw / 2
    const py = -ch / 2 + side
    ctx.save()
    ctx.beginPath()
    ctx.rect(px, py, pw, ph)
    ctx.clip()
    ctx.drawImage(snap.canvas, px, py, pw, ph)
    ctx.fillStyle = 'rgba(255,220,170,0.1)'
    ctx.fillRect(px, py, pw, ph)
    const vig = ctx.createRadialGradient(0, py + ph / 2, pw * 0.35, 0, py + ph / 2, pw * 0.85)
    vig.addColorStop(0, 'rgba(30,15,0,0)')
    vig.addColorStop(1, 'rgba(30,15,0,0.25)')
    ctx.fillStyle = vig
    ctx.fillRect(px, py, pw, ph)
    const gloss = ctx.createLinearGradient(px, py, px + pw * 0.8, py + ph * 0.6)
    gloss.addColorStop(0, 'rgba(255,255,255,0.18)')
    gloss.addColorStop(0.45, 'rgba(255,255,255,0)')
    ctx.fillStyle = gloss
    ctx.fillRect(px, py, pw, ph)
    ctx.restore()
    ctx.strokeStyle = 'rgba(0,0,0,0.15)'
    ctx.lineWidth = u * 2
    ctx.strokeRect(px, py, pw, ph)

    // Bande de ruban adhésif au sommet.
    ctx.save()
    ctx.translate(cw * 0.1, -ch / 2)
    ctx.rotate(-3 * RAD)
    kit.shadow(ctx, u * 6, u * 2, 'rgba(0,0,0,0.25)')
    kit.box(ctx, -cw * 0.15, -u * 22, cw * 0.3, u * 44, u * 3, 'rgba(255,226,140,0.78)')
    ctx.restore()

    // Légende au feutre, qui s'écrit de gauche à droite une fois le cadre posé.
    const raw = kit.splitLines(f.text).slice(0, 2)
    if (!raw.length) return
    const maxW = cw * 0.86
    const size = kit.fitSize(ctx, raw, kit.fonts.marker, maxW, cw * (raw.length > 1 ? 0.092 : 0.118))
    // Une légende trop longue pour tenir même à la plus petite taille est coupée proprement, avec « … ».
    ctx.font = `${size}px ${kit.fonts.marker}`
    const lines = raw.map((line) => clipLine(ctx, line, maxW))
    const lineH = size * 1.1
    const cyText = ch / 2 - band / 2 + size * 0.04
    const rev = kit.easeInOut((f.lt - 0.6) / 0.9)
    ctx.save()
    ctx.rotate(-1.4 * RAD)
    ctx.beginPath()
    ctx.rect(-maxW / 2 - u * 12, cyText - band / 2, (maxW + u * 24) * rev, band)
    ctx.clip()
    ctx.font = `${size}px ${kit.fonts.marker}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#233159'
    let widest = 0
    lines.forEach((line, i) => {
      const y = cyText + (i - (lines.length - 1) / 2) * lineH
      ctx.fillText(line, 0, y)
      widest = Math.max(widest, ctx.measureText(line).width)
    })
    ctx.restore()
    // Petit soulignement ondulé, tracé au feutre juste après la légende.
    const underline = kit.easeInOut((f.lt - 1.3) / 0.5)
    if (underline > 0 && widest > 0) {
      const y0 = cyText + (lines.length * lineH) / 2 + size * 0.02
      const pts: [number, number][] = Array.from({ length: 24 }, (_, i) => {
        const t = i / 23
        return [(t - 0.5) * widest * 0.8, y0 + Math.sin(t * 9) * u * 2.5 - t * u * 4]
      })
      ctx.save()
      ctx.rotate(-1.4 * RAD)
      ctx.strokeStyle = '#233159'
      ctx.lineWidth = u * 3.4
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      kit.handPath(ctx, pts, underline)
      ctx.restore()
    }
  })
}

// ---------- le pack ----------

const pack: EffectPack = {
  api: 1,
  id: 'decors',
  name: 'Décors',
  version: '1.0.0',
  author: 'Studio vidéo vertical',
  description: 'Neige, pluie, bulles, lucioles, étoiles filantes, cadres lumineux, rideau de théâtre et photo instantanée.',
  groups: [
    { id: 'saisons', label: 'Météo et saisons' },
    { id: 'lumieres', label: 'Lumières' },
    { id: 'cadres', label: 'Cadres' },
  ],
  effects: [
    { id: 'neige', label: 'Neige', duration: 5, group: 'saisons', layer: 3, person: false, draw: drawNeige },
    { id: 'bulles', label: 'Bulles de savon', duration: 5, group: 'saisons', layer: 3, person: false, draw: drawBulles },
    { id: 'coeurs', label: 'Cœurs qui montent', duration: 4, group: 'saisons', layer: 3, person: false, draw: drawCoeurs },
    { id: 'feuilles', label: 'Feuilles d’automne', duration: 5, group: 'saisons', layer: 3, person: false, draw: drawFeuilles },
    { id: 'pluie', label: 'Pluie fine', duration: 5, group: 'saisons', layer: 3, person: false, draw: drawPluie },
    { id: 'lucioles', label: 'Lucioles', duration: 5, group: 'lumieres', layer: 3, person: false, draw: drawLucioles },
    { id: 'etoiles-filantes', label: 'Étoiles filantes', duration: 3, group: 'lumieres', layer: 3, person: false, draw: drawEtoilesFilantes },
    { id: 'contour-arc', label: 'Contour arc-en-ciel', duration: 4, group: 'lumieres', layer: 3, person: false, draw: drawContourArc },
    { id: 'cadre-neon', label: 'Cadre néon', duration: 3.5, group: 'lumieres', layer: 3, person: false, draw: drawCadreNeon },
    { id: 'rideau', label: 'Rideau de théâtre', duration: 3.5, group: 'cadres', layer: 3, person: false, draw: drawRideau },
    {
      id: 'polaroid',
      label: 'Polaroïd',
      duration: 4,
      group: 'cadres',
      layer: 3,
      person: false,
      text: { value: 'Souvenir de Conflans', hint: 'Légende écrite au feutre' },
      draw: drawPolaroid,
    },
  ],
}

export default pack
