// Portage canvas de 7 effets du skill « effects » : noise, orbit, carousel-spin, fan-build, phone-fan,
// uninstall et reel-frame. Source de référence : scripts/fx.py du skill (rendu, proportions et timings).
// Les aides (facilités, polices, détourage) viennent toutes de `f.kit` : ce fichier n'importe que des types.
import type { FxFrame, PackEffect } from '../montageEffects'

// ---------- aides locales ----------

/** Taille des images de plan fournies par `f.shots` (9:16). */
const SRC_W = 270
const SRC_H = 480

type Layers = [GlobalCompositeOperation, string, number][]

/**
 * Étalonnages donnés aux répétitions d'un même plan (même ordre que `vary` du skill : vif, noir et blanc, chaud,
 * froid, cinéma), pour qu'une pile de cartes ne montre pas dix fois exactement la même image.
 */
const LOOKS: Layers[] = [
  [['saturation', '#ff0000', 0.22], ['soft-light', '#ffffff', 0.12]],
  [['saturation', '#808080', 1], ['soft-light', '#000000', 0.18]],
  [['soft-light', '#ff9a3c', 0.55]],
  [['soft-light', '#3c8aff', 0.5]],
  [['saturation', '#808080', 0.4], ['multiply', '#c3ccd2', 0.8], ['soft-light', '#0f7c86', 0.45]],
]

/** -1 pour la première apparition d'un plan (image telle quelle), puis 0, 1, 2… à chaque répétition. */
function looksOf(shots: CanvasImageSource[]): number[] {
  const seen = new Map<CanvasImageSource, number>()
  return shots.map((s) => {
    const n = seen.get(s) ?? 0
    seen.set(s, n + 1)
    return n - 1
  })
}

/** Applique un étalonnage sur le rectangle donné (à appeler dans un clip), en respectant la transparence en cours. */
function applyLook(c: CanvasRenderingContext2D, look: number, x: number, y: number, w: number, h: number): void {
  if (look < 0) return
  const layers = LOOKS[look % LOOKS.length]!
  const alpha = c.globalAlpha
  const mode = c.globalCompositeOperation
  for (const [op, color, a] of layers) {
    c.globalCompositeOperation = op
    c.globalAlpha = alpha * a
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  c.globalCompositeOperation = mode
  c.globalAlpha = alpha
}

interface CardOpts {
  /** Étalonnage (voir `looksOf`), -1 ou absent : aucun. */
  look?: number
  /** Assombrissement de 0 à 1 (cartes vues de dos dans le carrousel). */
  dark?: number
  /** Écrasement horizontal (carte vue de côté). */
  squash?: number
  /** Échelle déjà appliquée par `place` : garde l'ombre proportionnée. */
  scale?: number
  /** Rayon des coins, en part de la largeur. */
  radius?: number
}

/**
 * Carte de reel 9:16 aux coins arrondis et à l'ombre douce, centrée sur l'origine du repère courant
 * (à utiliser dans `kit.place`). Même rendu que `card()` du skill.
 */
function drawCard(f: FxFrame, src: CanvasImageSource, cw: number, o: CardOpts = {}): void {
  const { ctx, w, kit } = f
  const u = w / 1080
  const cwi = Math.max(8, Math.round(cw))
  const chi = Math.round((cwi * 16) / 9)
  const radius = cwi * (o.radius ?? 0.07)
  const sc = f.scratch(cwi, chi)
  sc.save()
  kit.rr(sc, 0, 0, cwi, chi, radius)
  sc.clip()
  sc.drawImage(src, 0, 0, cwi, chi)
  applyLook(sc, o.look ?? -1, 0, 0, cwi, chi)
  if (o.dark) {
    sc.fillStyle = `rgba(0,0,0,${o.dark})`
    sc.fillRect(0, 0, cwi, chi)
  }
  kit.rr(sc, 0, 0, cwi, chi, radius)
  sc.strokeStyle = 'rgba(0,0,0,.27)'
  sc.lineWidth = 4 * u
  sc.stroke()
  sc.restore()
  const k = o.scale ?? 1
  const sx = o.squash ?? 1
  kit.shadow(ctx, (cwi / 8) * k, (cwi / 22) * k, 'rgba(0,0,0,.59)')
  ctx.drawImage(sc.canvas, (-cwi * sx) / 2, -chi / 2, cwi * sx, chi)
  kit.noShadow(ctx)
}

// ---------- noise : des reels s'empilent derrière ta tête ----------

function drawNoise(f: FxFrame): void {
  const { w, h, kit } = f
  const n = Math.min(16, Math.max(4, Math.floor(f.d / 0.22)))
  const shots = f.shots(n)
  const looks = looksOf(shots)
  const cw = w * 0.34
  const out = kit.fadeOut(f)
  f.behind(() => {
    for (let i = 0; i < n; i++) {
      // Une carte tous les 0,22 s, posée au hasard (mais toujours au même endroit pour un même instant).
      const t0 = i * 0.22
      if (f.lt < t0) break
      const k = kit.easeBack((f.lt - t0) / 0.25)
      const x = (0.14 + 0.72 * kit.rnd(i, 1)) * w
      const y = (0.12 + 0.4 * kit.rnd(i, 2)) * h
      const angle = (kit.rnd(i, 3) - 0.5) * 14
      const s = 0.6 + 0.4 * k
      kit.place(f, x, y, s, angle, kit.clamp((f.lt - t0) / 0.08) * out, () =>
        drawCard(f, shots[i]!, cw, { look: looks[i], scale: s }),
      )
    }
  })
}

// ---------- orbit : tes reels tournent autour de ta tête ----------

function drawOrbit(f: FxFrame): void {
  const { w, h, head, kit } = f
  const count = 6
  const shots = f.shots(count)
  const looks = looksOf(shots)
  const cw = w * 0.2
  const intro = kit.easeOut(f.lt / 0.4)
  const alpha = kit.fadeOut(f, 0.25) * kit.clamp(f.lt / 0.15)
  const rx = w * 0.38 * intro
  const ry = Math.max(head.w * 1.5, h * 0.1)
  const oy = head.y + head.w * 0.9
  const items = shots
    .map((_, i) => {
      const th = (i * 2 * Math.PI) / count + f.lt * 1.9
      return { i, th, depth: Math.sin(th) }
    })
    .sort((a, b) => a.depth - b.depth)
  const paint = (list: typeof items): void => {
    for (const { i, th, depth } of list) {
      const s = (0.78 + (0.24 * (depth + 1)) / 2) * (0.5 + 0.5 * intro)
      kit.place(f, head.x + rx * Math.cos(th), oy + ry * Math.sin(th), s, 6 * Math.cos(th), alpha, () =>
        drawCard(f, shots[i]!, cw, { look: looks[i], scale: s }),
      )
    }
  }
  // En haut de l'ellipse, derrière toi ; en bas, devant (sans jamais couvrir le visage).
  const back = items.filter((it) => it.depth < 0)
  const front = items.filter((it) => it.depth >= 0)
  if (back.length) f.behind(() => paint(back))
  if (front.length) f.offFace(() => paint(front))
}

// ---------- carousel-spin : carrousel 3D qui ralentit jusqu'à l'arrêt ----------

function drawCarousel(f: FxFrame): void {
  const { ctx, w, h, head, kit } = f
  const K = kit.clamp(new Set(f.shots(12)).size, 6, 12)
  const shots = f.shots(K)
  const looks = looksOf(shots)
  const cw = w * 0.3
  const dim = kit.clamp(f.lt / 0.3) * kit.fadeOut(f, 0.25)
  const p = kit.clamp(f.lt / f.d)
  const spin = 1.1 * 2 * Math.PI * (1 - (1 - p) ** 2.4)
  const intro = kit.easeOut(f.lt / 0.45)
  const out = kit.fadeOut(f, 0.25)
  const R = w * 0.56 * intro
  const ry = h * 0.07
  const cy = head.y + head.w * 1.8
  const items = shots
    .map((_, i) => {
      const th = (i * 2 * Math.PI) / K + spin
      return { i, th, depth: Math.cos(th) }
    })
    .sort((a, b) => a.depth - b.depth)
  const paint = (list: typeof items): void => {
    for (const { i, th, depth } of list) {
      const squash = Math.max(0.06, Math.abs(depth) ** 0.6)
      const s = (0.72 + (0.34 * (depth + 1)) / 2) * (0.5 + 0.5 * intro)
      const alpha = out * kit.clamp(f.lt / 0.12) * (0.85 + 0.15 * depth)
      kit.place(f, head.x + R * Math.sin(th), cy + ry * depth, s, 0, alpha, () =>
        drawCard(f, shots[i]!, cw, { look: looks[i], dark: depth < 0 ? 0.45 : 0, squash, scale: s }),
      )
    }
  }
  f.behind(() => {
    // La pièce s'assombrit autour de toi (la personne reste lumineuse, elle est remise devant ensuite).
    if (dim > 0) {
      ctx.save()
      ctx.translate(head.x, head.y + h * 0.15)
      ctx.scale(1, (h * 0.5) / (w * 0.55))
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.55)
      for (const r of [0, 0.5, 0.707, 0.866, 1]) g.addColorStop(r, `rgba(0,0,0,${dim * (0.12 + 0.5 * r * r)})`)
      ctx.fillStyle = g
      ctx.fillRect(-w * 3, -h * 3, w * 6, h * 6)
      ctx.restore()
    }
    paint(items.filter((it) => it.depth < 0))
  })
  const front = items.filter((it) => it.depth >= 0)
  if (front.length) f.offFace(() => paint(front))
}

// ---------- fan-build : les cartes se déploient en éventail derrière la tête ----------

function drawFanBuild(f: FxFrame): void {
  const { w, head, kit } = f
  const n = 13
  const shots = f.shots(n)
  const looks = looksOf(shots)
  const cw = w * 0.15
  const ch = (cw * 16) / 9
  const al = kit.fadeOut(f)
  const R = Math.min(head.w * 2.15, w * 0.62)
  const px = head.x
  // Le haut de l'éventail ne sort pas (trop) du cadre.
  const py = Math.max(head.y + head.w * 0.1, R + ch * 0.42)
  f.behind(() => {
    for (let i = 0; i < n; i++) {
      const t0 = 0.055 * i
      if (f.lt < t0) break
      const q = kit.easeOut((f.lt - t0) / 0.3)
      // Chaque carte arrive de la gauche (-95°) et s'arrête sur sa place dans l'éventail (-62° à +62°).
      const a = -95 + (33 + (124 * i) / (n - 1)) * q
      const r = (a * Math.PI) / 180
      kit.place(f, px + R * Math.sin(r), py - R * Math.cos(r), 1, a, al, () =>
        drawCard(f, shots[i]!, cw, { look: looks[i], radius: 0.05 }),
      )
    }
  })
}

// ---------- phone-fan : quatre téléphones en éventail sous un titre ----------

function drawPhone(f: FxFrame, src: CanvasImageSource, look: number, pw: number, ph: number): void {
  const { ctx, w, kit } = f
  const u = w / 1080
  kit.shadow(ctx, 28 * u, 8 * u, 'rgba(0,0,0,.47)')
  kit.box(ctx, -pw / 2, -ph / 2, pw, ph, pw * 0.16, '#0e0e10')
  kit.noShadow(ctx)
  const bezel = 5 * u
  const sw = pw - bezel * 2
  const sh = ph - bezel * 2
  ctx.save()
  kit.rr(ctx, -sw / 2, -sh / 2, sw, sh, pw * 0.16 - bezel)
  ctx.clip()
  // L'image 9:16 est recadrée pour remplir l'écran, plus étroit.
  const want = sw / sh
  const cropW = want < SRC_W / SRC_H ? SRC_H * want : SRC_W
  const cropH = want < SRC_W / SRC_H ? SRC_H : SRC_W / want
  ctx.drawImage(src, (SRC_W - cropW) / 2, (SRC_H - cropH) / 2, cropW, cropH, -sw / 2, -sh / 2, sw, sh)
  applyLook(ctx, look, -sw / 2, -sh / 2, sw, sh)
  ctx.restore()
  kit.box(ctx, -pw * 0.14, -ph / 2 + ph * 0.025, pw * 0.28, ph * 0.02, pw * 0.03, '#000')
}

function drawPhoneFan(f: FxFrame): void {
  const { ctx, w, h, head, kit } = f
  const lines = kit.splitLines(f.text || 'Nos dernières vidéos|à ne pas rater').slice(0, 3)
  const al = kit.fadeOut(f)
  const size = kit.fitSize(ctx, lines, kit.fonts.ui, w * 0.84, w * 0.08, '800')
  const top = Math.max(h * 0.06, head.y - head.w * 1.3 - size * 1.3 * lines.length)
  const shots = f.shots(4)
  const looks = looksOf(shots)
  const pw = w * 0.23
  const ph = pw * 2
  const cx = (w / 2) * 0.5 + head.x * 0.5
  const cy = Math.min(Math.max(head.y + head.w * 1.1 + ph / 2, h * 0.62), h - ph * 0.42)
  f.offFace(() => {
    // Titre : la dernière ligne dans une boîte blanche, comme « Titre choc ».
    lines.forEach((line, j) => {
      const k = kit.clamp((f.lt - 0.05 - 0.1 * j) / 0.18)
      if (k <= 0) return
      const y = top + size * 1.3 * j
      ctx.save()
      ctx.globalAlpha = al * k
      ctx.font = `800 ${size}px ${kit.fonts.ui}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      if (j === lines.length - 1) {
        const bw = ctx.measureText(line).width + size * 0.32
        kit.box(ctx, w / 2 - bw / 2, y, bw, size * 1.22, size * 0.08, '#fff')
        ctx.fillStyle = kit.colors.ink
      } else {
        kit.shadow(ctx, size * 0.2, size * 0.05, 'rgba(0,0,0,.6)')
        ctx.fillStyle = '#fff'
      }
      ctx.fillText(line, w / 2, y + size * 0.6)
      ctx.restore()
    })
    // Téléphones : ils partent du centre puis s'écartent l'un après l'autre.
    ;[-1.5, -0.5, 0.5, 1.5].forEach((o, i) => {
      const q = kit.easeBack((f.lt - 0.2 - 0.06 * i) / 0.4)
      kit.place(
        f,
        cx + o * w * 0.19 * q,
        cy + o * o * w * 0.025 * q,
        0.9,
        o * 11 * q,
        al * kit.clamp((f.lt - 0.2) / 0.1),
        () => drawPhone(f, shots[i]!, looks[i] ?? -1, pw, ph),
      )
    })
  })
}

// ---------- uninstall : une barre de désinstallation qui fait voler l'image en éclats ----------

function drawUninstall(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const u = w / 1080
  const p = kit.clamp(f.lt / f.d)
  const g = p ** 1.6
  const frame = Math.floor(f.lt * 30)

  // 1. Les couleurs se séparent : rouge décalé à droite, bleu à gauche.
  const shift = Math.floor(g * w * 0.025)
  if (shift > 0) {
    const src = f.scratch(w, h)
    src.drawImage(ctx.canvas, 0, 0)
    ctx.save()
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, w, h)
    ctx.globalCompositeOperation = 'lighter'
    const channels: [string, number][] = [['#ff0000', shift], ['#00ff00', 0], ['#0000ff', -shift]]
    for (const [color, dx] of channels) {
      const t = f.scratch(w + 1, h)
      t.drawImage(src.canvas, dx, 0)
      if (dx) t.drawImage(src.canvas, dx - Math.sign(dx) * w, 0)
      t.globalCompositeOperation = 'multiply'
      t.fillStyle = color
      t.fillRect(0, 0, w + 1, h)
      t.globalCompositeOperation = 'source-over'
      ctx.drawImage(t.canvas, 0, 0)
    }
    ctx.restore()
  }

  // 2. Des bandes horizontales glissent sur le côté (de plus en plus nombreuses et larges).
  const bands = Math.floor(2 + g * 10)
  const strip = f.scratch(w, h)
  strip.drawImage(ctx.canvas, 0, 0)
  for (let j = 0; j < bands; j++) {
    const seed = frame * 37 + j
    const y0 = Math.floor(kit.rnd(seed, 1) * h)
    const hh = Math.min(h - y0, Math.max(2, Math.round((8 + 52 * kit.rnd(seed, 2)) * u)))
    const off = Math.round((kit.rnd(seed, 3) * 2 - 1) * g * w * 0.08)
    if (!off) continue
    ctx.drawImage(strip.canvas, 0, y0, w, hh, off, y0, w, hh)
    ctx.drawImage(strip.canvas, 0, y0, w, hh, off - Math.sign(off) * w, y0, w, hh)
  }

  // 3. À la fin, l'image se pixellise et s'éteint.
  if (p > 0.82) {
    const q = (p - 0.82) / 0.18
    const cell = 1 + Math.floor(q * 40)
    const sw = Math.max(1, Math.floor(w / cell))
    const sh = Math.max(1, Math.floor(h / cell))
    const small = f.scratch(sw, sh)
    small.imageSmoothingQuality = 'high'
    small.drawImage(ctx.canvas, 0, 0, sw, sh)
    ctx.save()
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(small.canvas, 0, 0, sw, sh, 0, 0, w, h)
    ctx.restore()
    ctx.fillStyle = `rgba(0,0,0,${0.6 * q})`
    ctx.fillRect(0, 0, w, h)
  }

  // 4. La barre de progression, au-dessus du visage.
  const bw = w * 0.7
  const bh = w * 0.2
  const prog = kit.easeInOut(p)
  const title = f.text || 'Désinstallation de la paperasse…'
  f.offFace(() => {
    kit.place(f, w / 2, h * 0.16, 0.8 + 0.2 * kit.easeBack(f.lt / 0.3), 0, kit.clamp(f.lt / 0.1), () => {
      kit.shadow(ctx, 32 * u, 8 * u, 'rgba(0,0,0,.47)')
      kit.box(ctx, -bw / 2, -bh / 2, bw, bh, 22 * u, 'rgba(245,245,247,.94)')
      kit.noShadow(ctx)
      const left = -bw / 2 + bw * 0.06
      const inner = bw * 0.88
      const size = kit.fitSize(ctx, [title], kit.fonts.ui, inner, bh * 0.18, '600')
      ctx.font = `600 ${size}px ${kit.fonts.ui}`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = kit.colors.ink
      ctx.fillText(title, left, -bh / 2 + bh * 0.28)
      kit.box(ctx, left, -bh / 2 + bh * 0.56, inner, bh * 0.14, 8 * u, '#d7d7dc')
      kit.box(ctx, left, -bh / 2 + bh * 0.56, inner * Math.max(0.03, prog), bh * 0.14, 8 * u, '#007aff')
      ctx.font = `600 ${bh * 0.13}px ${kit.fonts.ui}`
      ctx.textAlign = 'right'
      ctx.fillStyle = '#6e6e6e'
      ctx.fillText(`${Math.floor(prog * 100)} %`, -bw / 2 + bw * 0.94, -bh / 2 + bh * 0.85)
    })
  })
}

// ---------- reel-frame : ta vidéo rétrécit dans une carte de reel ----------

/** Icônes d'un reel (cœur, commentaires, partage) empilées sous `top`, centrées sur `cx`. */
function drawReelIcons(f: FxFrame, cx: number, top: number, s: number, alpha: number): void {
  const { ctx, w, kit } = f
  const u = w / 1080
  ctx.save()
  ctx.globalAlpha = alpha
  kit.shadow(ctx, 12 * u, 2 * u, 'rgba(0,0,0,.47)')
  kit.heart(ctx, cx, top + s * 0.38, s * 0.66, '#fff')
  ctx.fillStyle = '#fff'
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = Math.max(3 * u, s / 12)
  ctx.lineJoin = 'round'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `600 ${s * 0.24}px ${kit.fonts.ui}`
  ctx.fillText('26,9 k', cx, top + s * 0.95)
  ctx.beginPath()
  ctx.arc(cx, top + s * 1.6, s * 0.35, 0, Math.PI * 2)
  ctx.stroke()
  ctx.fillText('412', cx, top + s * 2.15)
  ctx.beginPath()
  ctx.moveTo(cx - s * 0.38, top + s * 2.75)
  ctx.lineTo(cx + s * 0.4, top + s * 2.45)
  ctx.lineTo(cx + s * 0.05, top + s * 3.25)
  ctx.lineTo(cx - s * 0.05, top + s * 2.88)
  ctx.closePath()
  ctx.stroke()
  ctx.restore()
}

function drawReelFrame(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const u = w / 1080
  const k = kit.easeOut(f.lt / 0.35) * kit.clamp((f.d - f.lt) / 0.3)
  if (k <= 0) return
  const s = 1 - 0.2 * k
  const iw = Math.round(w * s)
  const ih = Math.round(h * s)
  const x0 = Math.round((w - iw) / 2)
  const y0 = Math.round((h - ih) * 0.42)

  // Copie de l'image, avant de la remplacer par son fond flou.
  const copy = f.scratch(w, h)
  copy.drawImage(ctx.canvas, 0, 0)
  const blur = kit.blurred(f, 1)
  const mid = f.scratch(Math.round(w / 5), Math.round(h / 5))
  mid.drawImage(blur, 0, 0, mid.canvas.width, mid.canvas.height)
  ctx.drawImage(mid.canvas, 0, 0, w, h)
  ctx.fillStyle = `rgba(0,0,0,${0.45 * k})`
  ctx.fillRect(0, 0, w, h)

  // La vidéo, dans sa carte aux coins qui s'arrondissent.
  ctx.save()
  kit.rr(ctx, x0, y0, iw, ih, w * 0.05 * k + 1)
  ctx.clip()
  ctx.drawImage(copy.canvas, x0, y0, iw, ih)
  ctx.restore()

  const icon = w * 0.075
  drawReelIcons(f, x0 + iw - w * 0.01 - 14 * u - icon / 2, y0 + ih * 0.52 + 14 * u, icon, k)
  ctx.save()
  ctx.globalAlpha = k
  ctx.font = `600 ${w * 0.032}px ${kit.fonts.ui}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  kit.shadow(ctx, 8 * u, 2 * u, 'rgba(0,0,0,.63)')
  ctx.fillStyle = '#fff'
  ctx.fillText(f.text || '@boutique.conflans', x0 + w * 0.03, y0 + ih - w * 0.075, iw * 0.7)
  ctx.restore()
}

// ---------- le pack ----------

export const effects: PackEffect[] = [
  {
    id: 'noise',
    label: 'Pile de vidéos',
    group: 'vos-videos',
    layer: 2,
    duration: 3.5,
    person: true,
    draw: drawNoise,
  },
  {
    id: 'orbit',
    label: 'Vidéos en orbite',
    group: 'vos-videos',
    layer: 2,
    duration: 4,
    person: true,
    draw: drawOrbit,
  },
  {
    id: 'carousel-spin',
    label: 'Carrousel 3D',
    group: 'vos-videos',
    layer: 2,
    duration: 4,
    person: true,
    draw: drawCarousel,
  },
  {
    id: 'fan-build',
    label: 'Éventail de vidéos',
    group: 'vos-videos',
    layer: 2,
    duration: 3,
    person: true,
    draw: drawFanBuild,
  },
  {
    id: 'phone-fan',
    label: 'Téléphones en éventail',
    group: 'vos-videos',
    layer: 3,
    duration: 3.5,
    person: true,
    text: { value: 'Nos dernières vidéos|à ne pas rater', hint: 'Deux lignes : le titre, puis la phrase dans la boîte blanche' },
    draw: drawPhoneFan,
  },
  {
    id: 'uninstall',
    label: 'Désinstallation',
    group: 'camera',
    layer: 1,
    duration: 3,
    person: true,
    text: { value: 'Désinstallation de la paperasse…', hint: 'Le texte de la barre de progression' },
    draw: drawUninstall,
  },
  {
    id: 'reel-frame',
    label: 'Cadre de reel',
    group: 'reseaux',
    layer: 1,
    duration: 3,
    person: false,
    text: { value: '@boutique.conflans', hint: 'Ton @identifiant, en bas de la carte' },
    draw: drawReelFrame,
  },
]
