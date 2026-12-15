// Pack « Effets du skill », lot B : portage canvas de sept effets du skill « effects »
// (profile-wall, place-in-grid, broll-split, check-pills, rabbit-hole, dot-reveal, wave-trim).
// Source : fx.py du skill (MIT, Vibha Ramprakash). Seuls des types sont importés du Studio : tout le reste passe par `f.kit`.
import type { FxFrame, PackEffect } from '../montageEffects'

type Ctx = CanvasRenderingContext2D

const TAU = Math.PI * 2
const INK = '#101012'
const BLUE = '#0a84ff'

// ---------- aides locales ----------

/** Canvas de travail mis en cache par nom et par taille (vidé à chaque appel). Sert aux copies et aux flous. */
const pool = new Map<string, Ctx>()

function work(key: string, width: number, height: number, readback = false): Ctx {
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  const id = `${key}|${w}x${h}`
  let found = pool.get(id)
  if (!found) {
    if (pool.size > 20) pool.clear()
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const g = canvas.getContext('2d', readback ? { willReadFrequently: true } : undefined)
    if (!g) throw new Error('Canvas 2D indisponible')
    found = g
    pool.set(id, found)
  }
  found.setTransform(1, 0, 0, 1, 0, 0)
  found.globalAlpha = 1
  found.globalCompositeOperation = 'source-over'
  found.clearRect(0, 0, w, h)
  return found
}

/** Taille native d'une image (canvas, image, vidéo, bitmap). */
function srcSize(s: CanvasImageSource): [number, number] {
  const a = s as unknown as Record<string, number | undefined>
  return [a.videoWidth || a.naturalWidth || a.displayWidth || a.width || 270, a.videoHeight || a.naturalHeight || a.displayHeight || a.height || 480]
}

/** Remplit le rectangle avec l'image, recadrée en « cover ». `fy` : part de l'excédent coupée en haut (0,5 = centré). */
function cover(ctx: Ctx, img: CanvasImageSource, x: number, y: number, w: number, h: number, fy = 0.5): void {
  const [iw, ih] = srcSize(img)
  const s = Math.max(w / iw, h / ih)
  const vw = w / s
  const vh = h / s
  ctx.drawImage(img, (iw - vw) / 2, (ih - vh) * fy, vw, vh, x, y, w, h)
}

/** Part du temps écoulée depuis `t0`, avec rebond : 0 avant `t0`. */
const pop = (f: FxFrame, t0: number, dur = 0.3): number => (f.lt > t0 ? f.kit.easeBack((f.lt - t0) / dur) : 0)

/** Chaque vignette a son propre étalonnage, pour qu'un tas de plans ressemble à des vidéos différentes. */
type Look = 'pop' | 'bw' | 'warm' | 'cool' | 'moody'
const LOOKS: Look[] = ['pop', 'bw', 'warm', 'cool', 'moody']
const LOOK_LAYERS: Record<Look, [GlobalCompositeOperation, string, number][]> = {
  pop: [['saturation', '#ff2200', 0.3]],
  bw: [['saturation', '#808080', 1]],
  warm: [['multiply', '#ffe2b8', 0.55]],
  cool: [['multiply', '#c9defa', 0.55]],
  moody: [
    ['saturation', '#808080', 0.4],
    ['multiply', '#d3dde2', 0.5],
  ],
}
const lookAt = (i: number): Look => LOOKS[i % LOOKS.length] ?? 'pop'

/** Étalonne le rectangle (dans le clip courant) selon le « look ». */
function applyLook(ctx: Ctx, look: Look, x: number, y: number, w: number, h: number): void {
  const base = ctx.globalAlpha
  ctx.save()
  for (const [mode, color, a] of LOOK_LAYERS[look]) {
    ctx.globalCompositeOperation = mode
    ctx.globalAlpha = base * a
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  ctx.restore()
}

/** Une vignette arrondie remplie par un plan (recadrage « cover », léger décalage vers le haut comme dans le skill). */
function tileImage(f: FxFrame, img: CanvasImageSource, x: number, y: number, w: number, h: number, r: number, look: Look | null): void {
  const { ctx, kit } = f
  ctx.save()
  kit.rr(ctx, x, y, w, h, r)
  ctx.clip()
  cover(ctx, img, x, y, w, h, 0.3)
  if (look) applyLook(ctx, look, x, y, w, h)
  ctx.restore()
}

/** Pastille ronde découpée dans ton propre visage (prise sur l'image en cours, à appeler avant de dessiner l'effet). */
function faceChip(f: FxFrame, size: number): CanvasImageSource {
  const s = Math.max(2, Math.round(size))
  const g = work('chip', s, s)
  const r = f.head.w * 0.9
  g.save()
  g.beginPath()
  g.arc(s / 2, s / 2, s / 2, 0, TAU)
  g.clip()
  g.drawImage(f.ctx.canvas, f.head.x - r, f.head.y - r * 1.05, r * 2, r * 2, 0, 0, s, s)
  g.restore()
  return g.canvas
}

/** Compteur qui monte : « 197000 » → « 197 000 », « 4,8K » → « 4,8K ». `k` va de 0 à 1. */
function countUp(raw: string, k: number): string {
  const m = /^\s*([\d\s\u00a0.,]*\d)\s*(.*)$/.exec(raw)
  if (!m) return raw
  const digits = (m[1] ?? '').replace(/[\s\u00a0]/g, '').replace(',', '.')
  const dot = digits.indexOf('.')
  const dp = dot < 0 ? 0 : digits.length - dot - 1
  const value = (parseFloat(digits) || 0) * k
  const [int = '0', dec = ''] = value.toFixed(dp).split('.')
  return `${int.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')}${dec ? `,${dec}` : ''}${m[2] ?? ''}`
}

/** Curseur de souris dont la pointe est en (x, y). */
function drawCursor(f: FxFrame, x: number, y: number, s: number): void {
  const { ctx, kit } = f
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
  kit.shadow(ctx, s * 0.12, s * 0.06, 'rgba(0,0,0,.45)')
  ctx.fillStyle = '#fff'
  ctx.fill()
  kit.noShadow(ctx)
  ctx.lineWidth = Math.max(2, s / 14)
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#000'
  ctx.stroke()
  ctx.restore()
}

/** Compteur de vues en bas d'une vignette de profil : dégradé sombre, petit « lecture » et nombre. */
function viewsBadge(f: FxFrame, x: number, y: number, w: number, h: number, views: string): void {
  const { ctx, kit } = f
  const k = w / 660
  const band = h * 0.28
  const g = ctx.createLinearGradient(0, y + h - band, 0, y + h)
  g.addColorStop(0, 'rgba(0,0,0,0)')
  g.addColorStop(1, 'rgba(0,0,0,.75)')
  ctx.fillStyle = g
  ctx.fillRect(x, y + h - band, w, band)
  const ih = 56 * k
  const ix = x + 34 * k
  const cy = y + h - 92 * k + ih / 2
  ctx.fillStyle = '#fff'
  ctx.strokeStyle = '#fff'
  ctx.lineJoin = 'round'
  ctx.lineWidth = ih * 0.14
  ctx.beginPath()
  ctx.moveTo(ix + ih * 0.07, cy - ih * 0.4)
  ctx.lineTo(ix + ih * 0.72, cy)
  ctx.lineTo(ix + ih * 0.07, cy + ih * 0.4)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  const tx = ix + ih * 0.95 + 14 * k
  ctx.font = `800 ${58 * k}px ${kit.fonts.ui}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(views, tx, cy, Math.max(10, x + w - tx - 12 * k))
}

// ---------- mur de profil (profile-wall) ----------

const WALL_TEXT = '197000|vues|@chezmarie|Ta vidéo la plus vue'

/** Ta grille de vidéos remplit le mur derrière toi, pendant qu'un compteur monte dans une carte de verre. */
function drawProfileWall(f: FxFrame): void {
  const { ctx, w, h, head, kit } = f
  const u = w / 1080
  const [count = '197000', label = 'vues', name = '@chezmarie', sub = 'Ta vidéo la plus vue'] = kit.splitLines(f.text || WALL_TEXT)
  const al = kit.fadeOut(f)
  const cw = w * 0.76
  const chh = w * 0.25
  // L'avatar est pris avant que le mur ne recouvre l'image.
  const chip = faceChip(f, chh * 0.3)

  // Le mur : onglets et grille 4 x 2, derrière la personne.
  const pw = w * 0.92
  const ph = h * 0.36
  f.behind(() => {
    kit.place(f, w / 2, h * 0.14 + ph / 2, 0.94 + 0.06 * kit.easeOut(f.lt / 0.35), 0, al * kit.clamp(f.lt / 0.15), () => {
      const left = -pw / 2
      const top = -ph / 2
      kit.shadow(ctx, 26 * u, 10 * u, 'rgba(0,0,0,.45)')
      kit.box(ctx, left, top, pw, ph, w * 0.035, 'rgba(16,16,18,.94)')
      kit.noShadow(ctx)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = `500 ${w * 0.032}px ${kit.fonts.ui}`
      ;['Posts', 'Reels', 'Identifié'].forEach((tab, j) => {
        const x = left + pw * (0.2 + 0.3 * j)
        ctx.fillStyle = j === 1 ? '#fff' : '#828288'
        ctx.fillText(tab, x, top + ph * 0.06)
        if (j === 1) ctx.fillRect(x - pw * 0.08, top + ph * 0.1, pw * 0.16, Math.max(3, 4 * u))
      })
      const cell = pw * 0.225
      const gap = pw * 0.012
      const ch = cell * 1.25
      const gx = left + (pw - (4 * cell + 3 * gap)) / 2
      const gy = top + ph * 0.14
      const shots = f.shots(8)
      for (let i = 0; i < 8; i++) {
        const img = shots[i]
        if (!img) continue
        tileImage(f, img, gx + (i % 4) * (cell + gap), gy + Math.floor(i / 4) * (ch + gap), cell, ch, cell / 12, null)
      }
    })
  })

  // La carte de verre : compteur, avatar, nom et bouton « Suivre » qui bascule en « Suivi ».
  const a2 = al * kit.clamp((f.lt - 0.05) / 0.12)
  if (a2 <= 0) return
  const cy = Math.min(h * 0.78 - chh / 2, head.y + head.w * 2.6)
  const slide = (1 - kit.easeOut((f.lt - 0.05) / 0.3)) * h * 0.1
  const n = kit.easeOut((f.lt - 0.2) / 0.8)
  const swap = kit.clamp((f.lt - 1.15) / 0.2)
  const on = f.lt >= f.d * 0.7
  f.offFace(() => {
    const bl = kit.blurred(f, 0.3)
    kit.place(f, w / 2, cy + slide, 1, 0, a2, () => {
      kit.glass(f, bl, cw, chh, chh * 0.18, 0.5)
      const left = -cw / 2
      const top = -chh / 2
      const base = ctx.globalAlpha
      ctx.fillStyle = '#fff'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = `800 ${chh * 0.3}px ${kit.fonts.ui}`
      if (swap < 1) {
        ctx.globalAlpha = base * (1 - swap)
        ctx.fillText(countUp(count, n), 0, top + chh * 0.33, cw * 0.9)
      }
      if (swap > 0) {
        ctx.globalAlpha = base * swap
        ctx.fillText(label, 0, top + chh * 0.33, cw * 0.9)
      }
      ctx.globalAlpha = base
      ctx.drawImage(chip, left + chh * 0.14, top + chh * 0.58, chh * 0.3, chh * 0.3)
      const textMax = cw - chh * 1.55
      ctx.textAlign = 'left'
      ctx.fillStyle = '#fff'
      ctx.font = `800 ${chh * 0.09}px ${kit.fonts.ui}`
      ctx.fillText(name, left + chh * 0.52, top + chh * 0.68, textMax)
      ctx.fillStyle = '#aaaab0'
      ctx.font = `500 ${chh * 0.075}px ${kit.fonts.ui}`
      ctx.fillText(sub, left + chh * 0.52, top + chh * 0.8, textMax)
      const bx = left + cw - chh * 0.95
      const by = top + chh * 0.62
      const bw = chh * 0.81
      const bh = chh * 0.24
      kit.box(ctx, bx, by, bw, bh, chh * 0.12, on ? '#3c3c42' : '#fff')
      ctx.textAlign = 'center'
      ctx.fillStyle = on ? '#fff' : INK
      ctx.font = `800 ${chh * 0.08}px ${kit.fonts.ui}`
      ctx.fillText(on ? 'Suivi' : 'Suivre', bx + bw / 2, by + bh / 2, bw * 0.9)
    })
  })
}

// ---------- tu entres dans la grille (place-in-grid) ----------

const GRID_VIEWS = '2,4 M|847 K|1,2 M|312 K|3,4 M|596 K|268 K|1,8 M|3,1 M'

/** Une vignette de la grille de profil : plan, compteur de vues en bas, liseré clair. */
function gridTile(f: FxFrame, img: CanvasImageSource, x: number, y: number, w: number, h: number, r: number, views: string | null, look: Look | null, viewsAlpha = 1, edge = 1): void {
  const { ctx, kit } = f
  tileImage(f, img, x, y, w, h, r, look)
  if (views && viewsAlpha > 0) {
    ctx.save()
    kit.rr(ctx, x, y, w, h, r)
    ctx.clip()
    ctx.globalAlpha *= viewsAlpha
    viewsBadge(f, x, y, w, h, views)
    ctx.restore()
  }
  const lw = Math.max(1, (4 * w) / 660)
  ctx.save()
  kit.rr(ctx, x + lw / 2, y + lw / 2, w - lw, h - lw, Math.max(0, r - lw / 2))
  ctx.strokeStyle = `rgba(255,255,255,${0.59 * edge})`
  ctx.lineWidth = lw
  ctx.stroke()
  ctx.restore()
}

/** Tu rétrécis dans la tuile centrale de ta grille 3 x 3, sur un fond de verre dépoli, puis huit vidéos apparaissent autour. */
function drawPlaceInGrid(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const u = w / 1080
  const views = kit.splitLines(f.text || GRID_VIEWS)
  const view = (i: number): string => views[i % Math.max(1, views.length)] ?? ''
  const gap = (33 * w) / 2160
  const margin = (68 * w) / 2160
  const tw = (w - 2 * margin - 2 * gap) / 3
  const th = (tw * 16) / 9
  const top = (h - (3 * th + 2 * gap)) / 2
  const r = (28 * w) / 2160
  const slot = (i: number): [number, number] => [margin + (i % 3) * (tw + gap), top + Math.floor(i / 3) * (th + gap)]

  // Ton image, mise de côté ; elle devient la tuile du centre.
  const me = f.scratch(w, h)
  me.drawImage(ctx.canvas, 0, 0)

  // Fond de verre dépoli : l'image réduite, floutée par paliers, un peu plus vive et voilée de crème.
  const a = work('grid-a', w / 8, h / 8)
  const b = work('grid-b', w / 32, h / 32)
  a.imageSmoothingQuality = 'high'
  a.drawImage(me.canvas, 0, 0, a.canvas.width, a.canvas.height)
  b.imageSmoothingQuality = 'high'
  b.drawImage(a.canvas, 0, 0, b.canvas.width, b.canvas.height)
  a.clearRect(0, 0, a.canvas.width, a.canvas.height)
  a.drawImage(b.canvas, 0, 0, a.canvas.width, a.canvas.height)
  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(a.canvas, 0, 0, w, h)
  ctx.globalCompositeOperation = 'saturation'
  ctx.globalAlpha = 0.12
  ctx.fillStyle = '#ff0000'
  ctx.fillRect(0, 0, w, h)
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 0.37
  ctx.fillStyle = '#fff8ee'
  ctx.fillRect(0, 0, w, h)
  ctx.restore()

  // Les huit autres vidéos, une par une, dans cet ordre.
  const shots = f.shots(8)
  const order = [1, 5, 7, 3, 2, 8, 6, 0]
  order.forEach((s, j) => {
    const k = kit.clamp((f.lt - 0.47 - j / 30) / 0.1)
    const img = shots[j]
    if (k <= 0 || !img) return
    const [x, y] = slot(s)
    kit.place(f, x + tw / 2, y + th / 2, 0.82 + 0.18 * kit.easeBack(k), 0, kit.clamp(k * 2), () => {
      gridTile(f, img, -tw / 2, -th / 2, tw, th, r, view(j), lookAt(j))
    })
  })

  // Toi : le plan plein cadre rétrécit jusqu'à la tuile du centre.
  const p = kit.easeInOut(f.lt / 0.45)
  const [mx, my] = slot(4)
  gridTile(f, me.canvas, mx * p, my * p, w + (tw - w) * p, h + (th - h) * p, r * p, view(8), null, kit.clamp((p - 0.9) / 0.1), kit.clamp(p / 0.3))
  if (p > 0.9) {
    const lw = 8 * u
    ctx.save()
    ctx.globalAlpha = kit.clamp((p - 0.9) / 0.1)
    kit.rr(ctx, mx - 2 * u + lw / 2, my - 2 * u + lw / 2, tw + 4 * u - lw, th + 4 * u - lw, r + 2 * u - lw / 2)
    ctx.strokeStyle = kit.colors.orange
    ctx.lineWidth = lw
    ctx.stroke()
    ctx.restore()
  }

  // Fondu de sortie vers l'image d'origine.
  const out = kit.fadeOut(f)
  if (out < 1) {
    ctx.save()
    ctx.globalAlpha = 1 - out
    ctx.drawImage(me.canvas, 0, 0)
    ctx.restore()
  }
}

// ---------- écran partagé (broll-split) ----------

/** L'image glisse vers le bas, une vidéo (b-roll) descend en haut, une étiquette de prix se colle dessus. */
function drawBrollSplit(f: FxFrame): void {
  const { ctx, w, h, head, kit } = f
  const u = w / 1080
  const k = kit.easeOut(f.lt / 0.3) * kit.clamp((f.d - f.lt) / 0.2)
  if (k <= 0.001) return
  const al = kit.fadeOut(f)

  // Toute l'image (et toi) descend : ton visage vise 72 % de la hauteur.
  const dy = (h * 0.72 - head.y) * k
  const me = f.scratch(w, h)
  me.drawImage(ctx.canvas, 0, 0)
  if (dy > 0.5) ctx.drawImage(me.canvas, 0, 0, w, 1, 0, 0, w, dy)
  else if (dy < -0.5) ctx.drawImage(me.canvas, 0, h - 1, w, 1, 0, h + dy, w, -dy)
  ctx.drawImage(me.canvas, 0, dy)

  // Le b-roll : moitié haute, légère poussée lente, on voit d'abord son bas puis tout le plan.
  const panelH = h * 0.5
  const sh = Math.floor(panelH * k)
  if (sh > 2) {
    const img = f.shots(1)[0]
    if (img) {
      const z = 1 + 0.06 * kit.clamp(f.lt / f.d)
      const [iw, ih] = srcSize(img)
      const s = Math.max((w * z) / iw, (panelH * z) / ih)
      const vw = w / s
      const vh = panelH / s
      const sx = (iw - vw) / 2
      const sy = (ih - vh) * 0.35
      ctx.drawImage(img, sx, sy + vh * (1 - sh / panelH), vw, (vh * sh) / panelH, 0, 0, w, sh)
    }
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, sh - 3 * u, w, 6 * u)
  }

  // L'étiquette de prix (pointe à gauche, petit trou), un peu penchée.
  const label = kit.splitLines(f.text)[0] ?? 'Menu à 12 €'
  const size = kit.fitSize(ctx, [label], kit.fonts.ui, w * 0.46, w * 0.06, '800')
  ctx.font = `800 ${size}px ${kit.fonts.ui}`
  const textW = ctx.measureText(label).width
  const tagH = size * 1.55
  const n = tagH * 0.5
  const tagW = n * 1.05 + size * 0.2 + textW + size * 0.55
  const cx = Math.min(w * 0.66, w * 0.86 - tagW / 2)
  kit.place(f, cx, h * 0.39 * k, 0.5 + 0.5 * pop(f, 0.3), -8, al * kit.clamp((f.lt - 0.3) / 0.08), () => {
    const x0 = -tagW / 2
    const y0 = -tagH / 2
    ctx.beginPath()
    ctx.moveTo(x0, 0)
    ctx.lineTo(x0 + n, y0)
    ctx.lineTo(x0 + tagW, y0)
    ctx.lineTo(x0 + tagW, y0 + tagH)
    ctx.lineTo(x0 + n, y0 + tagH)
    ctx.closePath()
    kit.shadow(ctx, 14 * u, 7 * u, 'rgba(0,0,0,.45)')
    ctx.fillStyle = '#fff'
    ctx.fill()
    kit.noShadow(ctx)
    ctx.fillStyle = '#c8c8cd'
    ctx.beginPath()
    ctx.arc(x0 + n * 0.71, 0, n * 0.16, 0, TAU)
    ctx.fill()
    ctx.fillStyle = INK
    ctx.font = `800 ${size}px ${kit.fonts.ui}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, x0 + n * 1.05 + size * 0.2, size * 0.03)
  })
}

// ---------- pastilles cochées (check-pills) ----------

/** Position des pastilles autour de la tête : (décalage horizontal en largeurs de tête, rang de 2 à 3,45). */
const PILL_SPOTS: [number, number][] = [
  [-0.95, 2.35],
  [0.55, 2],
  [-0.35, 2.95],
  [0.95, 2.75],
  [0.1, 3.45],
  [-1.1, 3.3],
]

/** Une carte blanche : pastille corail, titre et grille 3 x 3 de vidéos (la dernière rangée est coupée par le bas). */
function paintBoard(f: FxFrame, shots: CanvasImageSource[], i0: number, title: string, bw: number, bh: number): void {
  const { ctx, kit } = f
  const u = f.w / 1080
  const left = -bw / 2
  const top = -bh / 2
  kit.shadow(ctx, 18 * u, 8 * u, 'rgba(0,0,0,.3)')
  kit.box(ctx, left, top, bw, bh, bw * 0.07, '#fff')
  kit.noShadow(ctx)
  ctx.fillStyle = '#ffa08c'
  ctx.beginPath()
  ctx.arc(left + bw * 0.105, top + bw * 0.1, bw * 0.045, 0, TAU)
  ctx.fill()
  ctx.fillStyle = INK
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.font = `800 ${bw * 0.06}px ${kit.fonts.ui}`
  ctx.fillText(title, left + bw * 0.19, top + bw * 0.1, bw * 0.72)
  const cell = bw * 0.28
  const gap = bw * 0.025
  const ch = cell * 1.25
  const gx = left + (bw - (3 * cell + 2 * gap)) / 2
  const gy = top + bw * 0.2
  ctx.save()
  kit.rr(ctx, left, top, bw, bh, bw * 0.07)
  ctx.clip()
  for (let i = 0; i < 9; i++) {
    const img = shots[i0 + i]
    if (!img) continue
    tileImage(f, img, gx + (i % 3) * (cell + gap), gy + Math.floor(i / 3) * (ch + gap), cell, ch, Math.max(4, cell / 12), lookAt(i0 + i))
  }
  ctx.restore()
}

/** Pièce à carreaux, deux cartes de vidéos épinglées derrière toi et des pastilles bleues qu'un curseur coche une à une. */
function drawCheckPills(f: FxFrame): void {
  const { ctx, w, h, head, kit } = f
  const u = w / 1080
  const names = kit.splitLines(f.text || 'Vitrine|Nouveautés|Promos|Avis').slice(0, 6)
  const k = kit.clamp(f.lt / 0.15)
  const al = kit.fadeOut(f)
  const bw = w * 0.38
  const bh = bw * 1.12
  const by = Math.max(h * 0.14 + bh / 2, head.y - head.w * 0.9)
  const shots = f.shots(12)

  f.behind(() => {
    ctx.save()
    ctx.globalAlpha = k
    ctx.fillStyle = '#eef1f5'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#dbdfe6'
    ctx.lineWidth = Math.max(1, 1.2 * u)
    const st = Math.max(20 * u, w / 20)
    ctx.beginPath()
    for (let x = 0; x < w; x += st) {
      ctx.moveTo(x, 0)
      ctx.lineTo(x, h)
    }
    for (let y = 0; y < h; y += st) {
      ctx.moveTo(0, y)
      ctx.lineTo(w, y)
    }
    ctx.stroke()
    ctx.restore()
    kit.place(f, w * 0.23, by, 0.6 + 0.4 * pop(f, 0), -8, al * kit.clamp(f.lt / 0.1), () => paintBoard(f, shots, 0, 'Mes vidéos', bw, bh))
    kit.place(f, w * 0.7, by - w * 0.02, 0.6 + 0.4 * pop(f, 0.1), 8, al * kit.clamp((f.lt - 0.1) / 0.1), () =>
      paintBoard(f, shots, 3, 'Les plus vues', bw, bh),
    )
  })
  if (!names.length || al <= 0) return

  // Pastilles : rangées sous la tête, dans la zone lisible.
  const ph = w * 0.078
  const yBot = h * 0.78 - ph / 2
  const yTop = Math.min(Math.max(h * 0.3, head.y + head.w * 1.45), h * 0.78 - ph * 4)
  ctx.font = `800 ${ph * 0.42}px ${kit.fonts.ui}`
  const pills = names.map((name, i) => {
    const [sx, sy] = PILL_SPOTS[i % PILL_SPOTS.length] ?? [0, 2]
    const textW = ctx.measureText(name).width
    const full = textW + ph * 0.92
    return {
      name,
      textW,
      t0: 0.22 + 0.2 * i,
      x: kit.clamp(head.x + sx * head.w * 1.6, w * 0.04 + full / 2, w * 0.86 - full / 2),
      y: yTop + ((sy - 2) / 1.45) * (yBot - yTop),
    }
  })
  f.offFace(() => {
    for (const p of pills) {
      if (f.lt < p.t0) continue
      const clicked = f.lt >= p.t0 + 0.12
      const pw = p.textW + ph * (clicked ? 0.92 : 0.52)
      const squash = 1 - 0.1 * Math.sin(Math.PI * kit.clamp((f.lt - p.t0 - 0.12) / 0.2))
      kit.place(f, p.x, p.y, (0.5 + 0.5 * pop(f, p.t0, 0.25)) * squash, 0, al, () => {
        kit.shadow(ctx, 12 * u, 6 * u, 'rgba(0,0,0,.35)')
        kit.box(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2, BLUE)
        kit.noShadow(ctx)
        ctx.fillStyle = '#fff'
        ctx.textAlign = 'left'
        ctx.textBaseline = 'middle'
        ctx.font = `800 ${ph * 0.42}px ${kit.fonts.ui}`
        ctx.fillText(p.name, -pw / 2 + ph * 0.27, ph * 0.02)
        if (clicked) kit.tickMark(ctx, pw / 2 - ph * 0.55, -ph / 2 + ph * 0.33, ph * 0.33, Math.max(3 * u, ph * 0.066))
      })
    }
    // Le curseur : il va de pastille en pastille.
    const first = pills[0]
    if (!first || f.lt <= first.t0 - 0.1) return
    let seen = 0
    pills.forEach((p, i) => {
      if (p.t0 <= f.lt + 0.1) seen = i + 1
    })
    const cur = pills[seen - 1]
    if (!cur) return
    const prev = seen > 1 ? pills[seen - 2] : undefined
    const px = prev ? prev.x : w * 0.9
    const py = prev ? prev.y : h * 0.95
    const q = kit.easeInOut((f.lt - (cur.t0 - 0.12)) / 0.2)
    ctx.save()
    ctx.globalAlpha = al
    drawCursor(f, px + (cur.x - px) * q + ph * 0.3, py + (cur.y - py) * q + ph * 0.1, w * 0.055)
    ctx.restore()
  })
}

// ---------- terrier du lapin (rabbit-hole) ----------

/** L'image se creuse sur elle-même en tournant, autour de ta tête ; tu restes devant. */
function drawRabbitHole(f: FxFrame): void {
  const { ctx, w, h, head, kit } = f
  const k = kit.easeOut(f.lt / 0.4) * kit.clamp((f.d - f.lt) / 0.3)
  if (k <= 0.001) return
  const ratio = 0.62
  const spin = 10
  const z = (f.lt * 0.8) % 1
  const edge = Math.max(4, w / 120)
  f.behind(() => {
    const src = f.scratch(w, h)
    src.drawImage(ctx.canvas, 0, 0)
    for (let lev = 1; lev <= 6; lev++) {
      const s = ratio ** (lev - z * k)
      if (s < 0.03) break
      const ang = (lev - z) * spin * k
      ctx.save()
      ctx.globalAlpha = k
      ctx.imageSmoothingQuality = 'medium'
      ctx.translate(head.x, head.y)
      ctx.rotate((-ang * Math.PI) / 180)
      ctx.scale(s, s)
      ctx.translate(-head.x, -head.y)
      ctx.drawImage(src.canvas, 0, 0, w, h)
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, w, edge)
      ctx.fillRect(0, h - edge, w, edge)
      ctx.fillRect(0, 0, edge, h)
      ctx.fillRect(w - edge, 0, edge, h)
      ctx.restore()
    }
  })
}

// ---------- points lumineux (dot-reveal) ----------

interface DotGrid {
  cols: number
  rows: number
  cell: number
  /** Seuil d'apparition de chaque point (0 à 1), fixe pour la taille. */
  thr: Float32Array
}

const dotGrids = new Map<string, DotGrid>()

function dotGrid(w: number, h: number, rnd: (i: number, seed: number) => number): DotGrid {
  const key = `${w}x${h}`
  let found = dotGrids.get(key)
  if (!found) {
    if (dotGrids.size > 6) dotGrids.clear()
    const cols = Math.max(8, Math.round(1 / 0.017))
    const cell = w / cols
    const rows = Math.ceil(h / cell)
    const thr = new Float32Array(cols * rows)
    for (let i = 0; i < thr.length; i++) thr[i] = rnd(i, 5)
    found = { cols, rows, cell, thr }
    dotGrids.set(key, found)
  }
  return found
}

/** L'image se construit en points lumineux orange, qui prennent la couleur du plan, puis tout se fond dans l'image entière. */
function drawDotReveal(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const p = kit.clamp(f.lt / f.d)
  const { cols, rows, cell, thr } = dotGrid(w, h, kit.rnd)

  // Couleur moyenne de chaque case : réduction par paliers, puis lecture de la toute petite image.
  const mid = work('dots-mid', w / 4, h / 4)
  mid.imageSmoothingQuality = 'high'
  mid.drawImage(ctx.canvas, 0, 0, mid.canvas.width, mid.canvas.height)
  const tiny = work('dots-tiny', cols, rows, true)
  tiny.imageSmoothingQuality = 'high'
  tiny.drawImage(mid.canvas, 0, 0, cols, rows)
  const px = tiny.getImageData(0, 0, cols, rows).data

  const dots = f.scratch(w, h)
  dots.fillStyle = 'rgb(20,20,22)'
  dots.fillRect(0, 0, w, h)
  const q2 = kit.clamp((p - 0.3) / 0.35)
  const wave = f.lt * 18
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const n = j * cols + i
      const t = thr[n] ?? 0
      const on = kit.clamp((p * 1.7 - t * 0.95) / 0.3)
      if (on <= 0) continue
      const o = n * 4
      const r = px[o] ?? 0
      const g = px[o + 1] ?? 0
      const b = px[o + 2] ?? 0
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
      const rad = (0.18 + 0.32 * Math.sqrt(lum)) * cell * on
      if (rad < 0.4) continue
      // Lueur orange scintillante au début, vraie couleur de la case à la fin.
      const glow = (0.55 + 0.6 * lum) * (0.75 + 0.25 * Math.sin(t * 40 + wave))
      const cr = Math.min(255, 255 * glow * (1 - q2) + Math.min(255, r * 1.15) * q2)
      const cg = Math.min(255, 128 * glow * (1 - q2) + Math.min(255, g * 1.15) * q2)
      const cb = Math.min(255, 80 * glow * (1 - q2) + Math.min(255, b * 1.15) * q2)
      dots.fillStyle = `rgb(${cr | 0},${cg | 0},${cb | 0})`
      dots.beginPath()
      dots.arc((i + 0.5) * cell, (j + 0.5) * cell, rad, 0, TAU)
      dots.fill()
    }
  }
  // Fondu final vers l'image entière.
  const q = kit.easeInOut((p - 0.6) / 0.4)
  ctx.save()
  ctx.globalAlpha = 1 - q
  ctx.drawImage(dots.canvas, 0, 0)
  ctx.restore()
}

// ---------- silences coupés (wave-trim) ----------

/** Un panneau sombre montre ta voix ; les silences en pointillés rouges, aux deux bouts, se rétractent jusqu'à ne laisser que la parole. */
function drawWaveTrim(f: FxFrame): void {
  const { ctx, w, h, head, kit } = f
  const al = (f.lt > 0 ? kit.easeBack(f.lt / 0.2) : 0) * kit.fadeOut(f)
  if (al <= 0) return
  const p = kit.easeInOut((f.lt - 0.25) / 0.5)
  const pw = w * (0.84 - 0.4 * p)
  const ph = w * 0.2
  const ww = w * 0.3
  const cy = Math.max(h * 0.14 + ph / 2, head.y - head.w * 1.75)
  f.behind(() => {
    kit.place(f, w / 2, cy, 1, 0, al, () => {
      ctx.fillStyle = 'rgba(23,23,27,.94)'
      ctx.fillRect(-pw / 2, -ph / 2, pw, ph)
      ctx.save()
      ctx.beginPath()
      ctx.rect(-pw / 2, -ph / 2, pw, ph)
      ctx.clip()
      // Forme d'onde de parole : 60 barres, hauteurs stables (kit.rnd) sous une enveloppe qui respire.
      const bars = 60
      const step = ww / bars
      ctx.fillStyle = '#fdf6c8'
      for (let j = 0; j < bars; j++) {
        const v = (0.15 + 0.85 * kit.rnd(j, 3)) * ph * 0.36 * (0.55 + 0.45 * Math.sin(j * 0.33))
        ctx.fillRect(-ww / 2 + j * step, -v, step * 0.5, v * 2)
      }
      // Silences : pointillé rouge de chaque côté, coupé par le bord du panneau qui se resserre.
      const r = w * 0.0045
      const gap = w * 0.016
      ctx.fillStyle = kit.colors.red
      for (let sd = -1; sd <= 1; sd += 2) {
        for (let x = sd * (ww / 2 + gap); Math.abs(x) < pw / 2; x += sd * gap) {
          ctx.beginPath()
          ctx.arc(x, 0, r, 0, TAU)
          ctx.fill()
        }
      }
      ctx.restore()
    })
  })
}

// ---------- le lot ----------

export const effects: PackEffect[] = [
  {
    id: 'profile-wall',
    label: 'Mur de profil',
    duration: 3.5,
    group: 'vos-videos',
    layer: 2,
    person: true,
    text: { value: WALL_TEXT, hint: 'Compteur, légende, @identifiant, sous-titre (une ligne chacun)' },
    draw: drawProfileWall,
  },
  {
    id: 'place-in-grid',
    label: 'Dans la grille',
    duration: 3.5,
    group: 'vos-videos',
    layer: 3,
    person: false,
    text: { value: GRID_VIEWS, hint: 'Neuf compteurs de vues : le dernier est le tien, au centre de la grille' },
    draw: drawPlaceInGrid,
  },
  {
    id: 'broll-split',
    label: 'Écran partagé',
    duration: 3,
    group: 'vos-videos',
    layer: 1,
    person: true,
    text: { value: 'Menu à 12 €', hint: "Le texte de l'étiquette de prix" },
    draw: drawBrollSplit,
  },
  {
    id: 'check-pills',
    label: 'Pastilles cochées',
    duration: 3.5,
    group: 'vos-videos',
    layer: 1,
    person: true,
    text: { value: 'Vitrine|Nouveautés|Promos|Avis', hint: 'Un mot par pastille (6 au plus)' },
    draw: drawCheckPills,
  },
  {
    id: 'rabbit-hole',
    label: 'Terrier du lapin',
    duration: 3,
    group: 'camera',
    layer: 1,
    person: true,
    draw: drawRabbitHole,
  },
  {
    id: 'dot-reveal',
    label: 'Points lumineux',
    duration: 2.5,
    group: 'camera',
    layer: 1,
    person: false,
    draw: drawDotReveal,
  },
  {
    id: 'wave-trim',
    label: 'Silences coupés',
    duration: 3,
    group: 'texte',
    layer: 2,
    person: true,
    draw: drawWaveTrim,
  },
]
