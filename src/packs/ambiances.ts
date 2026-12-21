// Pack « Ambiances » : 9 retouches d'image (vieux film, cassette VHS, glitch, fuite de lumière, heure dorée,
// format cinéma, pixellisation, ondulation, miroir) et 2 mouvements de caméra (battement, tremblement).
// Tous retouchent l'image déjà dessinée sur `f.ctx` (ou ajoutent un voile ou une texture par-dessus) : aucun
// ne demande le détourage, et le visage (tiers supérieur, centré) n'est jamais couvert par du texte ou une forme opaque.
// Chaque effet est une fonction pure de `f.lt` et `f.d` : l'aperçu peut sauter dans le temps. Les seuls états gardés
// sont des caches de petits canvas (grain, lignes de balayage, halo), indépendants de l'image en cours.
import type { EffectPack, FxFrame } from '../montageEffects'

type RGB = [number, number, number]

const TAU = Math.PI * 2
const RAD = Math.PI / 180

// ---------- aides communes ----------

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
/** Partie fractionnaire, toujours entre 0 et 1 (même pour un nombre négatif). */
const frac = (x: number): number => x - Math.floor(x)
const pad2 = (n: number): string => String(n).padStart(2, '0')
const rgba = (c: RGB, a: number): string => `rgba(${c[0]},${c[1]},${c[2]},${a})`

/** Entrée douce sur `tin` secondes, sortie douce sur `tout` secondes : 0 → 1 → 0. */
function envelope(f: FxFrame, tin = 0.4, tout = 0.3): number {
  const { easeOut, easeInOut, fadeOut } = f.kit
  return easeOut(f.lt / tin) * easeInOut(fadeOut(f, tout))
}

// Les mouvements de caméra n'ont pas accès à `f.kit` : voici les mêmes petites aides, écrites ici.
const clampUnit = (x: number): number => Math.max(0, Math.min(1, x))
const smooth = (x: number): number => {
  const v = clampUnit(x)
  return v * v * (3 - 2 * v)
}
const easeOutCam = (x: number): number => 1 - (1 - clampUnit(x)) ** 3
/** Même nombre « aléatoire » stable que `kit.rnd`. */
function rnd(i: number, seed: number): number {
  const x = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453
  return x - Math.floor(x)
}

// ---------- caches de petits canvas (indépendants de l'image) ----------

const NOISE = 128
const noiseTiles: (HTMLCanvasElement | undefined)[] = []

/** Une dalle de bruit : points clairs et sombres, dont la transparence varie. Quatre variantes, créées à la demande. */
function noiseTile(f: FxFrame, i: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  let tile = noiseTiles[i]
  if (!tile) {
    tile = document.createElement('canvas')
    tile.width = NOISE
    tile.height = NOISE
    const c = tile.getContext('2d')
    if (!c) return null
    const img = c.createImageData(NOISE, NOISE)
    for (let p = 0; p < NOISE * NOISE; p++) {
      const v = f.kit.rnd(p, 100 + i * 7)
      const c8 = v > 0.5 ? 255 : 0
      img.data[p * 4] = c8
      img.data[p * 4 + 1] = c8
      img.data[p * 4 + 2] = c8
      img.data[p * 4 + 3] = Math.round((Math.abs(v - 0.5) * 2) ** 1.4 * 255) // les points extrêmes sont les plus marqués
    }
    c.putImageData(img, 0, 0)
    noiseTiles[i] = tile
  }
  return tile
}

/** Grain de pellicule : une dalle de bruit, décalée au hasard à chaque `step`, étirée de `scale`. */
function grain(f: FxFrame, step: number, alpha: number, scale: number): void {
  if (alpha <= 0.002) return
  const { ctx, w, h, kit } = f
  const tile = noiseTile(f, Math.floor(kit.rnd(step, 17) * 4) % 4)
  const pattern = tile ? ctx.createPattern(tile, 'repeat') : null
  if (!pattern) return
  const ox = kit.rnd(step, 18) * NOISE * scale
  const oy = kit.rnd(step, 19) * NOISE * scale
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.translate(-ox, -oy)
  ctx.scale(scale, scale)
  ctx.fillStyle = pattern
  ctx.fillRect(ox / scale, oy / scale, w / scale + 1, h / scale + 1)
  ctx.restore()
}

const scanTiles = new Map<number, HTMLCanvasElement>()

/** Lignes de balayage : une ligne sombre tous les `period` pixels, décalées de `offset`. */
function scanlines(f: FxFrame, period: number, alpha: number, offset: number): void {
  if (alpha <= 0.002 || typeof document === 'undefined') return
  const { ctx, w, h } = f
  const p = Math.max(2, Math.round(period))
  let tile = scanTiles.get(p)
  if (!tile) {
    tile = document.createElement('canvas')
    tile.width = 2
    tile.height = p
    const c = tile.getContext('2d')
    if (!c) return
    c.fillStyle = '#000'
    c.fillRect(0, 0, 2, Math.max(1, Math.round(p * 0.45)))
    scanTiles.set(p, tile)
  }
  const pattern = ctx.createPattern(tile, 'repeat')
  if (!pattern) return
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.translate(0, offset % p)
  ctx.fillStyle = pattern
  ctx.fillRect(0, -p, w, h + p * 2)
  ctx.restore()
}

let glowTile: HTMLCanvasElement | null = null

/** Petit halo rond, doux et chaud : une poussière de lumière. */
function glowSprite(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  if (!glowTile) {
    glowTile = document.createElement('canvas')
    glowTile.width = 48
    glowTile.height = 48
    const c = glowTile.getContext('2d')
    if (!c) return null
    const g = c.createRadialGradient(24, 24, 0, 24, 24, 24)
    g.addColorStop(0, 'rgba(255,244,214,1)')
    g.addColorStop(0.25, 'rgba(255,224,160,0.6)')
    g.addColorStop(1, 'rgba(255,200,120,0)')
    c.fillStyle = g
    c.fillRect(0, 0, 48, 48)
  }
  return glowTile
}

/**
 * Voile doux (halos, rayons) : on le peint sur un petit canvas au quart de la taille, puis on l'étale sur l'image.
 * Seize fois moins de pixels à remplir, et comme ces voiles n'ont pas de contours nets, cela ne se voit pas.
 * `paint` dessine avec les coordonnées de l'image complète (0 à `f.w`, 0 à `f.h`).
 */
function softLayer(f: FxFrame, mode: GlobalCompositeOperation, paint: (s: CanvasRenderingContext2D) => void): void {
  const { ctx, w, h } = f
  const s = f.scratch(Math.max(2, Math.round(w / 4)), Math.max(2, Math.round(h / 4)))
  s.save()
  s.scale(s.canvas.width / w, s.canvas.height / h)
  paint(s)
  s.restore()
  ctx.save()
  ctx.globalCompositeOperation = mode
  ctx.drawImage(s.canvas, 0, 0, w, h)
  ctx.restore()
}

/**
 * Sépare les canaux : le rouge est décalé de (-dx, -dy) par rapport au cyan (vert + bleu).
 * À décalage nul, l'image est rendue à l'identique ; sur les contours, une frange rouge d'un côté et cyan de l'autre.
 */
function splitChannels(f: FxFrame, dx: number, dy = 0): void {
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return
  const { ctx, w, h } = f
  // La copie ne garde que le rouge (multiplication par du rouge pur).
  const s = f.scratch(w, h)
  s.save()
  s.drawImage(ctx.canvas, 0, 0)
  s.globalCompositeOperation = 'multiply'
  s.fillStyle = '#ff0000'
  s.fillRect(0, 0, w, h)
  s.restore()
  // L'image garde le vert et le bleu, puis on y rajoute le rouge décalé (addition).
  ctx.save()
  ctx.globalCompositeOperation = 'multiply'
  ctx.fillStyle = '#00ffff'
  ctx.fillRect(0, 0, w, h)
  ctx.globalCompositeOperation = 'lighter'
  ctx.drawImage(s.canvas, -dx, -dy)
  // La copie décalée ne couvre pas tout le cadre : sans suite, une bande resterait cyan pur sur le bord opposé.
  // Ce bord reprend donc la dernière colonne (ou ligne) de la copie, étirée sur la largeur manquante.
  if (dx > 0) ctx.drawImage(s.canvas, w - 1, 0, 1, h, w - dx, -dy, dx, h)
  else if (dx < 0) ctx.drawImage(s.canvas, 0, 0, 1, h, 0, -dy, -dx, h)
  if (dy > 0) ctx.drawImage(s.canvas, 0, h - 1, w, 1, -dx, h - dy, w, dy)
  else if (dy < 0) ctx.drawImage(s.canvas, 0, 0, w, 1, -dx, 0, w, -dy)
  ctx.restore()
}

// ---------- 1. Vieux film ----------

/** Pellicule ancienne : sépia léger, vignette, grain à 12 images/s, rayures par à-coups, poussières, scintillement. */
function drawVieuxFilm(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const u = w / 1080
  const env = envelope(f, 0.5, 0.3)
  if (env <= 0.002) return
  const step = Math.floor(f.lt * 12) // numéro de l'image du film : tout change 12 fois par seconde
  const flick = (kit.rnd(Math.floor(f.lt * 24), 3) - 0.5) * 2 // scintillement, de -1 à 1

  // Teinte sépia légère, avec des noirs un peu délavés.
  kit.grade(
    f,
    [
      ['color', '#a07a4c', 0.42],
      ['multiply', '#f3e3c4', 0.3],
      ['screen', '#2b1d10', 0.1],
    ],
    env,
  )

  // Scintillement de la lampe du projecteur : un voile clair ou sombre, très léger.
  ctx.save()
  ctx.globalCompositeOperation = flick > 0 ? 'screen' : 'multiply'
  ctx.globalAlpha = Math.abs(flick) * 0.09 * env
  ctx.fillStyle = flick > 0 ? '#fff1d6' : '#000'
  ctx.fillRect(0, 0, w, h)
  ctx.restore()

  kit.vignette(f, (0.5 + flick * 0.06) * env)
  grain(f, step, 0.34 * env, 1.3 * u)

  ctx.save()
  ctx.lineCap = 'round'

  // Rayures verticales : trois couloirs, chacun s'allume par à-coups (une fenêtre d'environ 0,17 s à la fois).
  for (let j = 0; j < 3; j++) {
    const id = Math.floor(f.lt * 6 + j * 0.37) * 3 + j
    if (kit.rnd(id, 41) < 0.5) continue
    const x = kit.rnd(id, 42) * w
    const top = kit.rnd(id, 43) * h * 0.35
    const len = h * (0.45 + kit.rnd(id, 44) * 0.55)
    const sway = (kit.rnd(id, 45) - 0.5) * 6 * u
    ctx.globalAlpha = (0.2 + kit.rnd(id, 46) * 0.25) * env
    ctx.strokeStyle = kit.rnd(id, 47) > 0.3 ? '#fff6e2' : '#1b1208'
    ctx.lineWidth = (0.9 + kit.rnd(id, 48) * 1.3) * u
    ctx.beginPath()
    ctx.moveTo(x, top)
    ctx.bezierCurveTo(x + sway, top + len * 0.33, x - sway, top + len * 0.66, x + sway * 0.4, top + len)
    ctx.stroke()
  }

  // Poussières : des taches sombres ou claires qui changent à chaque image du film.
  ctx.globalAlpha = env
  for (let i = 0; i < 22; i++) {
    const id = step * 31 + i
    if (kit.rnd(id, 51) < 0.45) continue
    const r = (0.8 + kit.rnd(id, 54) ** 2 * 3.2) * u
    ctx.fillStyle = kit.rnd(id, 55) > 0.35 ? 'rgba(20,12,6,0.75)' : 'rgba(255,246,224,0.7)'
    ctx.beginPath()
    ctx.ellipse(kit.rnd(id, 52) * w, kit.rnd(id, 53) * h, r, r * (0.6 + kit.rnd(id, 56) * 0.8), kit.rnd(id, 57) * Math.PI, 0, TAU)
    ctx.fill()
  }

  // Quelques poils : de petits traits courbes.
  ctx.strokeStyle = 'rgba(25,16,8,0.6)'
  ctx.lineWidth = 1.1 * u
  for (let i = 0; i < 3; i++) {
    const id = step * 17 + i
    if (kit.rnd(id, 58) < 0.5) continue
    const x = kit.rnd(id, 59) * w
    const y = kit.rnd(id, 60) * h
    const len = (14 + kit.rnd(id, 61) * 40) * u
    const a = kit.rnd(id, 62) * TAU
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.quadraticCurveTo(
      x + Math.cos(a) * len * 0.5 + (kit.rnd(id, 63) - 0.5) * len * 0.5,
      y + Math.sin(a) * len * 0.5 + (kit.rnd(id, 64) - 0.5) * len * 0.5,
      x + Math.cos(a) * len,
      y + Math.sin(a) * len,
    )
    ctx.stroke()
  }
  ctx.restore()
}

// ---------- 2. Cassette VHS ----------

/** Bande de parasites qui monte lentement : l'image y est décalée par rangées, voilée de blanc et rayée de traits. */
function trackingBand(f: FxFrame, frame: number, env: number): void {
  const { ctx, w, h, kit } = f
  const u = w / 1080
  const bh = Math.round(h * 0.075)
  const yc = h * (1.08 - 1.16 * frac(f.lt / 4.5 + 0.12)) // traverse l'image de bas en haut en 4,5 s
  const y0 = Math.max(0, Math.round(yc - bh / 2))
  const y1 = Math.min(h, Math.round(yc + bh / 2))
  const hh = y1 - y0
  if (hh < 2) return

  // L'image de la bande, découpée en rangées décalées latéralement (avec retour de l'autre côté).
  const s = f.scratch(w, bh)
  s.drawImage(ctx.canvas, 0, y0, w, hh, 0, 0, w, hh)
  const rows = 6
  const rh = hh / rows
  for (let k = 0; k < rows; k++) {
    const shift = (kit.rnd(frame * 7 + k, 64) - 0.5) * 2 * 26 * u * env
    ctx.drawImage(s.canvas, 0, k * rh, w, rh, shift, y0 + k * rh, w, rh)
    ctx.drawImage(s.canvas, 0, k * rh, w, rh, shift - Math.sign(shift) * w, y0 + k * rh, w, rh)
  }

  ctx.save()
  // Voile clair, plus intense au milieu de la bande.
  const haze = ctx.createLinearGradient(0, y0 - bh * 0.3, 0, y1 + bh * 0.3)
  haze.addColorStop(0, 'rgba(255,255,255,0)')
  haze.addColorStop(0.5, 'rgba(255,255,255,0.2)')
  haze.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.globalAlpha = env
  ctx.fillStyle = haze
  ctx.fillRect(0, y0 - bh * 0.3, w, hh + bh * 0.6)
  // Traits de parasites, clairs ou sombres, qui changent à chaque image.
  for (let i = 0; i < 16; i++) {
    const id = frame * 16 + i
    const x = kit.rnd(id, 65) * w
    const len = (0.03 + kit.rnd(id, 66) ** 2 * 0.3) * w
    ctx.fillStyle = kit.rnd(id, 69) > 0.35 ? `rgba(255,255,255,${0.3 + kit.rnd(id, 70) * 0.5})` : 'rgba(0,0,0,0.5)'
    ctx.fillRect(x, y0 + kit.rnd(id, 67) * hh, len, (1 + kit.rnd(id, 68) * 2) * u)
  }
  ctx.restore()
}

/** Texte de l'affichage de magnétoscope : blanc, avec une frange rouge et une frange cyan. */
function vhsText(f: FxFrame, text: string, x: number, y: number, align: CanvasTextAlign, size: number, alpha: number): void {
  const { ctx, kit } = f
  const u = f.w / 1080
  ctx.save()
  ctx.font = `bold ${size}px ${kit.fonts.mono}`
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.globalAlpha = alpha
  ctx.globalCompositeOperation = 'lighter'
  ctx.fillStyle = 'rgba(255,40,60,0.7)'
  ctx.fillText(text, x - 2.2 * u, y)
  ctx.fillStyle = 'rgba(40,200,255,0.7)'
  ctx.fillText(text, x + 2.2 * u, y)
  ctx.globalCompositeOperation = 'source-over'
  kit.shadow(ctx, 8 * u, 0, 'rgba(0,0,0,0.65)')
  ctx.fillStyle = '#f4f4ee'
  ctx.fillText(text, x, y)
  ctx.restore()
}

/** Lecture d'une cassette : balayage, parasites, franges de couleur, mot « ▶ LECTURE » et compteur de bande. */
function drawCassette(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const u = w / 1080
  const env = envelope(f, 0.35, 0.3)
  if (env <= 0.002) return
  const frame = Math.floor(f.lt * 30)

  // Couleurs de bande magnétique : noirs relevés, une pointe de bleu.
  kit.grade(
    f,
    [
      ['screen', '#16102a', 0.12],
      ['overlay', '#5b6cff', 0.1],
    ],
    env,
  )
  // Décalage rouge / cyan, de quelques pixels, qui vibre un peu.
  splitChannels(f, (3 + kit.rnd(frame, 61) * 2.5) * u * env)
  trackingBand(f, frame, env)
  grain(f, frame, 0.13 * env, 1.6 * u)
  scanlines(f, 4 * u, 0.17 * env, f.lt * 24 * u)

  // Affichage en haut à gauche : triangle de lecture et mot saisi (court, pour rester loin du visage).
  const label = (kit.splitLines(f.text)[0] ?? 'LECTURE').toUpperCase().slice(0, 14)
  const size = kit.fitSize(ctx, [label], kit.fonts.mono, w * 0.22, w * 0.05, 'bold')
  const x0 = w * 0.06
  const y = h * 0.155
  // Au tout début de la lecture, l'affichage clignote avant de se stabiliser.
  const on = f.lt > 0.35 || kit.rnd(frame, 62) > 0.4 ? env : 0
  if (on > 0) {
    const tri = size * 0.8
    ctx.save()
    ctx.globalAlpha = on
    kit.shadow(ctx, 8 * u, 0, 'rgba(0,0,0,0.65)')
    ctx.fillStyle = '#f4f4ee'
    ctx.beginPath()
    ctx.moveTo(x0, y - tri / 2)
    ctx.lineTo(x0, y + tri / 2)
    ctx.lineTo(x0 + tri * 0.9, y)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
    vhsText(f, label, x0 + tri * 1.35, y, 'left', size, on)
  }

  // Compteur de bande en bas à droite de la zone lisible : minutes, secondes, images (25 par seconde).
  const t = f.lt
  const counter = `${pad2(Math.floor(t / 60))}:${pad2(Math.floor(t % 60))}:${pad2(Math.floor(frac(t) * 25))}`
  vhsText(f, counter, w * 0.86, h * 0.755, 'right', w * 0.05, env)
}

// ---------- 3. Glitch ----------

/** Glitch : par à-coups, des bandes de l'image glissent de côté, et le rouge se sépare du cyan. */
function drawGlitch(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const u = w / 1080
  const p = kit.clamp(f.lt / f.d)
  const power = Math.sin(Math.PI * p) ** 0.9 // l'intensité monte, puis redescend
  if (power <= 0.01) return
  const STEP = 0.15
  const k = Math.floor(f.lt / STEP)
  const phase = (f.lt - k * STEP) / STEP // avancement dans l'à-coup, de 0 à 1
  const hit = kit.rnd(k, 71) < 0.25 + 0.65 * power && phase < 0.75
  const strength = hit ? power * (0.55 + 0.45 * kit.rnd(k, 72)) : power * 0.1

  if (hit) {
    // Bandes horizontales décalées : la part qui sort du cadre réapparaît de l'autre côté.
    const s = f.scratch(w, h)
    s.drawImage(ctx.canvas, 0, 0)
    const n = 2 + Math.floor(kit.rnd(k, 73) * (2 + 2 * power))
    for (let i = 0; i < n; i++) {
      const id = k * 8 + i
      const bh = h * (0.012 + kit.rnd(id, 74) ** 2 * 0.09)
      const y = kit.clamp(0.06 + kit.rnd(id, 75) * 0.86, 0, 1) * h - bh / 2
      const dx = (kit.rnd(id, 76) - 0.5) * 2 * w * 0.11 * power
      ctx.drawImage(s.canvas, 0, y, w, bh, dx, y, w, bh)
      ctx.drawImage(s.canvas, 0, y, w, bh, dx - Math.sign(dx) * w, y, w, bh)
    }
  }

  // Séparation du rouge et du cyan sur toute l'image (légère entre deux à-coups).
  splitChannels(f, w * 0.018 * strength * (hit ? 0.6 + kit.rnd(k, 77) : 1), hit ? (kit.rnd(k, 78) - 0.5) * 0.004 * w : 0)

  if (hit) {
    ctx.save()
    // Barres de couleur et traits clairs qui clignotent.
    ctx.globalCompositeOperation = 'screen'
    for (let i = 0; i < 3; i++) {
      const id = k * 5 + i
      ctx.globalAlpha = (0.15 + kit.rnd(id, 79) * 0.2) * power
      ctx.fillStyle = i === 1 ? '#ff2d95' : '#00e5ff'
      const bw = w * (0.2 + kit.rnd(id, 80) * 0.5)
      ctx.fillRect(kit.rnd(id, 81) * (w - bw), h * (0.08 + kit.rnd(id, 82) * 0.84), bw, h * (0.004 + kit.rnd(id, 83) * 0.014))
    }
    ctx.globalAlpha = 0.5 * power
    ctx.fillStyle = '#fff'
    for (let i = 0; i < 4; i++) {
      const id = k * 6 + i
      ctx.fillRect(kit.rnd(id, 84) * w * 0.6, h * (0.05 + kit.rnd(id, 85) * 0.9), w * (0.1 + kit.rnd(id, 86) * 0.4), 1.5 * u)
    }
    // Éclair de luminosité au début de l'à-coup.
    if (phase < 0.15) {
      ctx.globalAlpha = 0.1 * power
      ctx.fillRect(0, 0, w, h)
    }
    ctx.restore()
  }
}

// ---------- 4. Fuite de lumière ----------

interface Halo {
  rgb: RGB
  /** Hauteur du centre (part de la hauteur de l'image). */
  y: number
  /** Retard au départ (part de la durée). */
  delay: number
  /** Rayons horizontal (part de la largeur) et vertical (part de la hauteur). */
  rx: number
  ry: number
}

const HALOS: Halo[] = [
  { rgb: [255, 128, 32], y: 0.34, delay: 0, rx: 0.62, ry: 0.5 }, // orange
  { rgb: [255, 64, 120], y: 0.62, delay: 0.1, rx: 0.55, ry: 0.46 }, // rose
  { rgb: [255, 214, 70], y: 0.48, delay: 0.2, rx: 0.5, ry: 0.58 }, // jaune
]

/** Fuite de lumière : de grands halos orange, rose et jaune balaient le cadre, avec un pic de lumière au milieu. */
function drawFuiteLumiere(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const p = kit.clamp(f.lt / f.d)
  const peak = Math.sin(Math.PI * p) ** 1.2 // le pic de luminosité est au milieu de l'effet
  const out = kit.easeInOut(kit.fadeOut(f, 0.3))
  if (peak * out <= 0.003) return

  // Halos et liserés : peints en petit (voiles très doux), puis étalés sur l'image.
  softLayer(f, 'screen', (s) => {
    s.globalCompositeOperation = 'screen'
    HALOS.forEach((halo, i) => {
      const q = kit.clamp((p - halo.delay) / 0.78) // avancement de ce halo sur son trajet
      const x = w * lerp(-0.4, 1.4, lerp(q, kit.easeInOut(q), 0.5))
      const y = h * (halo.y + 0.07 * Math.sin(p * TAU * 0.8 + i * 2.1))
      const a = Math.sin(Math.PI * q) ** 0.7 * (0.55 + 0.45 * peak) * out // le halo apparaît puis s'efface en route
      if (a <= 0.003) return
      // Un cercle de rayon 1, étiré en ellipse par la transformation.
      s.save()
      s.translate(x, y)
      s.scale(halo.rx * w, halo.ry * h)
      const g = s.createRadialGradient(0, 0, 0, 0, 0, 1)
      g.addColorStop(0, rgba(halo.rgb, 0.95))
      g.addColorStop(0.35, rgba(halo.rgb, 0.55))
      g.addColorStop(0.7, rgba(halo.rgb, 0.18))
      g.addColorStop(1, rgba(halo.rgb, 0))
      s.globalAlpha = kit.clamp(a)
      s.fillStyle = g
      s.fillRect(-1, -1, 2, 2)
      s.restore()
      // Un liseré lumineux vertical, de la couleur du halo éclaircie, qui l'accompagne.
      const tint: RGB = [lerp(halo.rgb[0], 255, 0.5), lerp(halo.rgb[1], 255, 0.5), lerp(halo.rgb[2], 255, 0.5)].map(Math.round) as RGB
      const streak = s.createLinearGradient(x - w * 0.05, 0, x + w * 0.05, 0)
      streak.addColorStop(0, rgba(tint, 0))
      streak.addColorStop(0.5, rgba(tint, 0.5))
      streak.addColorStop(1, rgba(tint, 0))
      s.globalAlpha = kit.clamp(a * 0.45 * peak)
      s.fillStyle = streak
      s.fillRect(x - w * 0.05, 0, w * 0.1, h)
    })
  })
  // Éclat général, au plus fort de l'effet.
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  ctx.globalAlpha = 0.22 * peak ** 2 * out
  ctx.fillStyle = '#ffcf8a'
  ctx.fillRect(0, 0, w, h)
  ctx.restore()
}

// ---------- 5. Heure dorée ----------

/** Soleil bas : voile chaud, rayons obliques partant du coin haut gauche, poussières de lumière qui flottent. */
function drawHeureDoree(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const u = w / 1080
  const env = envelope(f, 0.7, 0.4)
  if (env <= 0.002) return

  kit.grade(
    f,
    [
      ['soft-light', '#ffb04a', 0.6],
      ['overlay', '#ff9340', 0.16],
      ['multiply', '#ffe6bf', 0.14],
    ],
    env,
  )

  // Lueur du coin et rayons : peints en petit (voiles très doux), puis étalés sur l'image.
  softLayer(f, 'screen', (s) => {
    s.globalCompositeOperation = 'screen'
    const ox = -0.06 * w
    const oy = -0.04 * h
    const glow = s.createRadialGradient(ox, oy, 0, ox, oy, w * 0.8)
    glow.addColorStop(0, 'rgba(255,214,150,0.55)')
    glow.addColorStop(1, 'rgba(255,214,150,0)')
    s.globalAlpha = env
    s.fillStyle = glow
    s.fillRect(0, 0, w, h * 0.7)

    // Rayons : des triangles dont la pointe est dans le coin, éclairés par un seul dégradé qui s'éteint avec la distance.
    const len = Math.hypot(w, h) * 1.15
    const beam = s.createRadialGradient(ox, oy, 0, ox, oy, len)
    beam.addColorStop(0, 'rgba(255,236,170,0.95)')
    beam.addColorStop(0.45, 'rgba(255,214,140,0.45)')
    beam.addColorStop(1, 'rgba(255,200,120,0)')
    s.fillStyle = beam
    const rays = 7
    for (let i = 0; i < rays; i++) {
      const a = (lerp(24, 84, i / (rays - 1)) + Math.sin(f.lt * 0.5 + i * 1.3) * 1.4) * RAD // les rayons se balancent doucement
      const half = (2.2 + kit.rnd(i, 81) * 2.6) * RAD
      const alpha = (0.1 + kit.rnd(i, 82) * 0.07) * (0.65 + 0.35 * Math.sin(f.lt * 0.8 + i * 1.9)) * env
      // Un rayon net, entouré d'un halo plus large et plus pâle.
      for (const [spread, k] of [[1, 1], [2.3, 0.45]] as const) {
        s.globalAlpha = alpha * k
        s.beginPath()
        s.moveTo(ox, oy)
        s.lineTo(ox + Math.cos(a - half * spread) * len, oy + Math.sin(a - half * spread) * len)
        s.lineTo(ox + Math.cos(a + half * spread) * len, oy + Math.sin(a + half * spread) * len)
        s.closePath()
        s.fill()
      }
    }
  })

  // Poussières lumineuses : elles montent lentement en dérivant de côté, et scintillent.
  const sprite = glowSprite()
  if (sprite) {
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    for (let i = 0; i < 34; i++) {
      const y = h * (1 - frac(kit.rnd(i, 92) + f.lt * (0.015 + kit.rnd(i, 91) * 0.04)))
      const x = w * kit.rnd(i, 93) + Math.sin(f.lt * (0.6 + kit.rnd(i, 94)) + kit.rnd(i, 95) * TAU) * 0.018 * w
      const r = (3 + kit.rnd(i, 96) ** 2 * 12) * u
      const twinkle = kit.clamp(0.45 + 0.55 * Math.sin(f.lt * (1.2 + kit.rnd(i, 97) * 1.8) + kit.rnd(i, 98) * TAU))
      ctx.globalAlpha = twinkle * (0.35 + kit.rnd(i, 99) * 0.5) * Math.sin((Math.PI * y) / h) * env
      ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2)
    }
    ctx.restore()
  }
}

// ---------- 6. Format cinéma ----------

/** Format cinéma : deux bandes noires entrent du haut et du bas, la vignette et l'étalonnage se posent doucement. */
function drawCinema(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const u = w / 1080
  const k = Math.min(kit.easeOut(f.lt / 0.8), kit.easeInOut(kit.fadeOut(f, 0.45)))
  if (k <= 0.002) return

  // Étalonnage discret : une pointe de bleu-vert dans les ombres.
  kit.grade(f, [['overlay', '#1f5f78', 0.16]], k)
  kit.vignette(f, 0.38 * k)

  const bar = h * 0.12 * k
  const soft = h * 0.02
  ctx.save()
  // Ombre douce sous chaque bande, pour qu'elles paraissent posées sur l'image.
  const top = ctx.createLinearGradient(0, bar, 0, bar + soft)
  top.addColorStop(0, 'rgba(0,0,0,0.4)')
  top.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = top
  ctx.fillRect(0, bar, w, soft)
  const bottom = ctx.createLinearGradient(0, h - bar, 0, h - bar - soft)
  bottom.addColorStop(0, 'rgba(0,0,0,0.4)')
  bottom.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = bottom
  ctx.fillRect(0, h - bar - soft, w, soft)
  // Les bandes, avec un filet clair très discret sur leur bord intérieur.
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, w, bar)
  ctx.fillRect(0, h - bar, w, bar)
  ctx.fillStyle = 'rgba(255,255,255,0.1)'
  ctx.fillRect(0, bar - 1.5 * u, w, 1.5 * u)
  ctx.fillRect(0, h - bar, w, 1.5 * u)
  ctx.restore()
}

// ---------- 7. Pixellisation ----------

/** Tailles de gros pixels, en pixels d'une image de 1080 de large : peu de tailles différentes, donc peu de canvas de travail. */
const PIXEL_BLOCKS = [3, 5, 8, 12, 18, 26, 38, 54, 76, 100]

/** Pixellisation : l'image se pixellise par paliers de plus en plus gros, puis se re-précise. */
function drawPixels(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const u = w / 1080
  const p = kit.clamp(f.lt / f.d)
  const level = kit.easeInOut(1 - Math.abs(2 * p - 1)) // 0 → 1 → 0
  if (level < 0.06) return
  const n = PIXEL_BLOCKS.length
  const bi = Math.min(n - 1, Math.floor(level * n))
  const block = (PIXEL_BLOCKS[bi] ?? 3) * u
  const cw = Math.max(2, Math.round(w / block))
  const ch = Math.max(2, Math.round(h / block))

  // Réduction (en deux temps quand elle est forte, pour que chaque gros pixel soit une vraie moyenne), puis agrandissement net.
  let source: CanvasImageSource = ctx.canvas
  if (cw < w / 6) {
    const mid = f.scratch(Math.round(w / 4), Math.round(h / 4))
    mid.save()
    mid.imageSmoothingQuality = 'high'
    mid.drawImage(ctx.canvas, 0, 0, mid.canvas.width, mid.canvas.height)
    mid.restore()
    source = mid.canvas
  }
  const small = f.scratch(cw, ch)
  small.save()
  small.imageSmoothingQuality = 'high'
  small.drawImage(source, 0, 0, cw, ch)
  small.restore()
  ctx.save()
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(small.canvas, 0, 0, cw, ch, 0, 0, w, h)
  // Quand les pixels sont gros, un quadrillage très pâle souligne la grille.
  if (bi >= 4) {
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'
    ctx.lineWidth = Math.max(1, u)
    ctx.beginPath()
    for (let i = 1; i < cw; i++) {
      const x = Math.round((i * w) / cw)
      ctx.moveTo(x, 0)
      ctx.lineTo(x, h)
    }
    for (let j = 1; j < ch; j++) {
      const y = Math.round((j * h) / ch)
      ctx.moveTo(0, y)
      ctx.lineTo(w, y)
    }
    ctx.stroke()
  }
  ctx.restore()
}

// ---------- 8. Ondulation ----------

/** Ondulation : l'image ondule comme sous l'eau, par fines tranches décalées d'un sinus qui progresse dans le temps. */
function drawOndulation(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const u = w / 1080
  const env = Math.min(kit.easeInOut(f.lt / 0.7), kit.easeInOut(kit.fadeOut(f, 0.4)))
  const amp = w * 0.015 * env // amplitude de l'onde, en pixels
  if (amp < 0.3) return

  // Teinte d'eau, très légère.
  kit.grade(
    f,
    [
      ['overlay', '#3fa7c9', 0.2],
      ['multiply', '#d8f1f7', 0.1],
    ],
    env,
  )

  // La copie de l'image est découpée en tranches, redessinées chacune avec son décalage. Un léger agrandissement
  // de l'ensemble (de la même valeur que l'amplitude) évite d'avoir des bords vides sur les côtés.
  const s = f.scratch(w, h)
  s.drawImage(ctx.canvas, 0, 0)
  const slice = Math.max(2, Math.round(7 * u))
  const zoom = 1 + (2 * amp) / w
  const cy = h / 2
  const kA = TAU / (h * 0.17) // grande onde : 17 % de la hauteur
  const kB = TAU / (h * 0.07) // petite onde par-dessus
  for (let y = 0; y < h; y += slice) {
    const sh = Math.min(slice, h - y)
    const yc = y + sh / 2
    const dx = amp * (0.7 * Math.sin(yc * kA - f.lt * TAU * 0.8) + 0.3 * Math.sin(yc * kB + f.lt * TAU * 1.3))
    ctx.drawImage(s.canvas, 0, y, w, sh, dx - amp, cy + (y - cy) * zoom, w * zoom, sh * zoom + 0.8)
  }

  // Reflets d'eau : quelques lignes ondulantes, très pâles.
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (let j = 0; j < 5; j++) {
    const y0 = h * (0.2 + 0.14 * j + 0.02 * Math.sin(f.lt * 0.9 + j))
    ctx.strokeStyle = `rgba(210,245,255,${0.12 * env})`
    ctx.lineWidth = (4 + (j % 3) * 2.5) * u
    ctx.beginPath()
    for (let i = 0; i <= 24; i++) {
      const x = (w * i) / 24
      const y = y0 + Math.sin((x / w) * TAU * 1.6 + f.lt * 2.2 + j * 1.7) * h * 0.011
      if (i) ctx.lineTo(x, y)
      else ctx.moveTo(x, y)
    }
    ctx.stroke()
  }
  ctx.restore()
}

// ---------- 9. Miroir ----------

/** Miroir : la moitié gauche se reflète sur la moitié droite, à partir du centre vers les bords, le long d'une ligne claire. */
function drawMiroir(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const u = w / 1080
  const cx = w / 2
  const open = Math.min(kit.easeOut(f.lt / 0.9), kit.easeInOut(kit.fadeOut(f, 0.45))) // ouverture, de 0 (fermé) à 1 (tout)
  const rw = cx * open
  if (rw < 1) return

  // Moitié gauche de l'image, puis retournée sur la bande [centre, centre + rw] de la moitié droite.
  const half = Math.ceil(cx)
  const s = f.scratch(half, h)
  s.drawImage(ctx.canvas, 0, 0, half, h, 0, 0, half, h)
  ctx.save()
  ctx.translate(w, 0)
  ctx.scale(-1, 1) // x devient w - x : le côté gauche se retrouve à droite
  ctx.drawImage(s.canvas, cx - rw, 0, rw, h, cx - rw, 0, rw, h)
  ctx.restore()

  ctx.save()
  // Reflet de lumière sur la partie reflétée, plus fort près de la ligne.
  const sheen = ctx.createLinearGradient(cx, 0, cx + rw, 0)
  sheen.addColorStop(0, 'rgba(255,255,255,0.14)')
  sheen.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.globalCompositeOperation = 'screen'
  ctx.fillStyle = sheen
  ctx.fillRect(cx, 0, rw, h)

  // Halo, puis ligne claire au centre : elle grandit depuis le milieu de l'image.
  const reach = h * kit.easeOut(f.lt / 0.6) * kit.easeInOut(kit.fadeOut(f, 0.45))
  const aura = ctx.createLinearGradient(cx - w * 0.05, 0, cx + w * 0.05, 0)
  aura.addColorStop(0, 'rgba(255,255,255,0)')
  aura.addColorStop(0.5, 'rgba(255,255,255,0.26)')
  aura.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = aura
  ctx.fillRect(cx - w * 0.05, (h - reach) / 2, w * 0.1, reach)
  ctx.globalCompositeOperation = 'source-over'
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'
  ctx.lineWidth = 2.5 * u
  ctx.lineCap = 'round'
  kit.shadow(ctx, 14 * u, 0, 'rgba(255,255,255,0.9)')
  ctx.beginPath()
  ctx.moveTo(cx, (h - reach) / 2)
  ctx.lineTo(cx, (h + reach) / 2)
  ctx.stroke()
  // Une étincelle parcourt la ligne.
  const sy = h * frac(f.lt * 0.55)
  if (Math.abs(sy - h / 2) < reach / 2) {
    ctx.fillStyle = '#fff'
    ctx.beginPath()
    ctx.arc(cx, sy, 4.5 * u, 0, TAU)
    ctx.fill()
  }
  ctx.restore()
}

// ---------- 10. Battement (caméra) ----------

/** Un battement de cœur : montée sèche (12 % de la période), retour doux. Trois battements sur la durée, de 0 à 1. */
function heartbeat(lt: number, d: number): number {
  const period = d / 3
  const index = Math.min(2, Math.floor(lt / period))
  const p = frac(lt / period)
  const strength = [1, 0.95, 0.85][index] ?? 1 // le dernier battement est un peu plus doux
  if (p < 0.12) return easeOutCam(p / 0.12) * strength
  return (1 - smooth((p - 0.12) / 0.88)) ** 1.35 * strength
}

/** Zoom de 1 à environ 1,08 : le cadre reste centré (la tête estimée est au tiers supérieur de l'image de départ). */
function cameraBattement(lt: number, d: number): { zoom: number; headAt: number } {
  const zoom = 1 + 0.08 * heartbeat(lt, d)
  return { zoom, headAt: 0.5 - 0.17 * zoom }
}

// ---------- 11. Tremblement (caméra) ----------

/** Bruit lissé entre -1 et 1 : une valeur tirée `rate` fois par seconde, adoucie entre deux tirages. */
function wobble(t: number, rate: number, seed: number): number {
  const x = t * rate
  const i = Math.floor(x)
  return lerp(rnd(i, seed) * 2 - 1, rnd(i + 1, seed) * 2 - 1, smooth(x - i))
}

/**
 * Secousse qui s'amortit : zoom d'environ 1,06 posé d'un coup, puis rendu doucement ; la secousse (horizontale par `dx`,
 * verticale par `headAt`) perd en force au fil du temps, et ne dépasse jamais la marge que le zoom laisse de chaque côté.
 */
function cameraTremblement(lt: number, d: number): { zoom: number; headAt: number; dx: number } {
  const zoom = 1 + 0.06 * easeOutCam(lt / 0.06) * smooth((d - lt) / 0.4)
  const margin = ((zoom - 1) / (2 * zoom)) * 0.95 // part de la largeur (et de la hauteur) disponible de chaque côté
  const damp = Math.exp((-3 * lt) / d)
  const nx = Math.max(-1, Math.min(1, (0.7 * wobble(lt, 24, 5) + 0.3 * wobble(lt, 53, 6)) * 1.3))
  const ny = Math.max(-1, Math.min(1, (0.7 * wobble(lt, 22, 7) + 0.3 * wobble(lt, 47, 8)) * 1.3))
  return { zoom, headAt: 0.5 - 0.17 * zoom + ny * margin * zoom * damp, dx: nx * margin * damp }
}

// ---------- le pack ----------

const pack: EffectPack = {
  api: 1,
  id: 'ambiances',
  name: 'Ambiances',
  version: '1.0.0',
  author: 'Studio vidéo vertical',
  description: 'Neuf ambiances d’image (vieux film, cassette, glitch, lumière…) et deux mouvements de caméra.',
  groups: [
    { id: 'looks', label: 'Ambiances' },
    { id: 'mouvement', label: 'Mouvement de caméra' },
  ],
  effects: [
    { id: 'vieux-film', label: 'Vieux film', duration: 4, group: 'looks', layer: 1, person: false, draw: drawVieuxFilm },
    {
      id: 'cassette',
      label: 'Cassette VHS',
      duration: 4,
      group: 'looks',
      layer: 1,
      person: false,
      text: { value: 'LECTURE', hint: 'Mot affiché en haut à gauche' },
      draw: drawCassette,
    },
    { id: 'glitch-rvb', label: 'Glitch', duration: 1.5, group: 'looks', layer: 1, person: false, draw: drawGlitch },
    { id: 'fuite-lumiere', label: 'Fuite de lumière', duration: 3, group: 'looks', layer: 1, person: false, draw: drawFuiteLumiere },
    { id: 'heure-doree', label: 'Heure dorée', duration: 4, group: 'looks', layer: 1, person: false, draw: drawHeureDoree },
    { id: 'cinema-bandes', label: 'Format cinéma', duration: 4, group: 'looks', layer: 1, person: false, draw: drawCinema },
    { id: 'pixels', label: 'Pixellisation', duration: 2, group: 'looks', layer: 1, person: false, draw: drawPixels },
    { id: 'ondulation', label: 'Ondulation', duration: 3, group: 'looks', layer: 1, person: false, draw: drawOndulation },
    { id: 'miroir', label: 'Miroir', duration: 3, group: 'looks', layer: 1, person: false, draw: drawMiroir },
    {
      id: 'battement',
      label: 'Battement',
      duration: 3,
      group: 'mouvement',
      layer: 0,
      person: false,
      camera: cameraBattement,
    },
    {
      id: 'tremblement',
      label: 'Tremblement',
      duration: 1.2,
      group: 'mouvement',
      layer: 0,
      person: false,
      camera: cameraTremblement,
    },
  ],
}

export default pack
