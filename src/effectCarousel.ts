/**
 * Carrousel des effets : une carte par effet, avec un aperçu de l'effet sur l'image en cours du montage.
 * Les cartes visibles se dessinent une à une ; l'aperçu s'anime quand on survole ou qu'on sélectionne une carte.
 */

import { DEFAULT_CAPTION_LOOK, type ClipFit } from './montage'
import { EFFECT_GROUPS, EFFECTS, effectErrors, type EffectDef, type EffectId } from './montageEffects'
import { createRenderer, type Segmenter } from './montageRender'

export interface PreviewSource {
  source: CanvasImageSource
  width: number
  height: number
  fit: ClipFit
}

export interface CarouselOptions {
  tabs: HTMLElement
  track: HTMLElement
  prev: HTMLButtonElement
  next: HTMLButtonElement
  search: HTMLInputElement
  info: HTMLElement
  /** L'image en cours du montage, ou null s'il n'y en a pas. */
  getSource: () => PreviewSource | null
  getSegmenter: () => Segmenter | null
  /** Demande le chargement du détourage (utile aux aperçus des effets « derrière toi »). */
  wantSegmenter: () => void
  /** Ajoute l'effet au montage. */
  pick: (id: EffectId) => void
}

export interface Carousel {
  /** Reconstruit les onglets et les cartes (après le chargement d'un pack, par exemple). */
  rebuild: () => void
  /** Les images en cours ont changé : redessine les aperçus visibles. */
  invalidate: () => void
}

const PREVIEW_W = 216
const PREVIEW_H = 384
const ALL = 'tous'

interface Card {
  id: EffectId
  button: HTMLButtonElement
  ctx: CanvasRenderingContext2D
  painted: boolean
}

const fold = (s: string): string => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & Record<string, unknown> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('aria-') || key === 'role' || key === 'data-fx') node.setAttribute(key, String(value))
    else (node as unknown as Record<string, unknown>)[key] = value
  }
  node.append(...children)
  return node
}

export function createCarousel(o: CarouselOptions): Carousel {
  const shared = document.createElement('canvas')
  shared.width = PREVIEW_W
  shared.height = PREVIEW_H
  const renderer = createRenderer(shared, o.getSegmenter)
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')

  let group = ALL
  let cards: Card[] = []
  let queue: Card[] = []
  let pumping = false
  let animating: { card: Card; frame: number } | null = null
  let askedSegmenter = false
  const visible = new Set<Card>()

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const card = cards.find((c) => c.button === entry.target)
        if (!card) continue
        if (entry.isIntersecting) {
          visible.add(card)
          if (!card.painted) enqueue(card)
        } else {
          visible.delete(card)
        }
      }
    },
    { root: o.track, rootMargin: '0px 140px' },
  )

  function paint(card: Card, t?: number): void {
    const def = EFFECTS[card.id]
    if (!def) return
    const src = o.getSource()
    try {
      renderer.render({
        source: src?.source ?? null,
        sourceWidth: src?.width ?? 1,
        sourceHeight: src?.height ?? 1,
        fit: src?.fit ?? 'cover',
        t: t ?? def.duration * 0.6,
        effects: [{ id: -1, fx: def.id, start: 0, end: def.duration, text: def.text?.value ?? '' }],
        titles: [],
        captions: [],
        captionLook: DEFAULT_CAPTION_LOOK,
      })
      card.ctx.drawImage(shared, 0, 0)
      card.painted = true
    } catch (e) {
      console.warn(`[effets] aperçu de « ${def.label} » impossible :`, e)
    }
    card.button.classList.toggle('broken', effectErrors.has(card.id))
  }

  function enqueue(card: Card): void {
    if (!queue.includes(card)) queue.push(card)
    if (pumping) return
    pumping = true
    requestAnimationFrame(pump)
  }

  /** Une carte par image d'écran : le défilement reste fluide même avec beaucoup d'effets. */
  function pump(): void {
    const card = queue.shift()
    if (card && visible.has(card) && !animating) paint(card)
    if (queue.length) requestAnimationFrame(pump)
    else pumping = false
  }

  function stopAnimation(): void {
    if (!animating) return
    cancelAnimationFrame(animating.frame)
    const { card } = animating
    animating = null
    paint(card)
  }

  function startAnimation(card: Card): void {
    if (reduced.matches) return
    const def = EFFECTS[card.id]
    if (!def) return
    if (animating?.card === card) return
    stopAnimation()
    if (def.person && !o.getSegmenter() && !askedSegmenter) {
      askedSegmenter = true
      o.wantSegmenter()
    }
    const start = performance.now()
    const loop = (now: number): void => {
      const cycle = def.duration + 0.7
      const t = Math.min(def.duration - 0.001, ((now - start) / 1000) % cycle)
      paint(card, t)
      if (animating) animating.frame = requestAnimationFrame(loop)
    }
    animating = { card, frame: requestAnimationFrame(loop) }
  }

  function focusCard(card: Card | undefined): void {
    if (!card) return
    for (const c of cards) c.button.tabIndex = c === card ? 0 : -1
    card.button.focus()
    card.button.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduced.matches ? 'auto' : 'smooth' })
  }

  function shown(): EffectDef[] {
    const q = fold(o.search.value.trim())
    return Object.values(EFFECTS).filter(
      (d) => (group === ALL || d.group === group) && (!q || fold(d.label).includes(q) || fold(d.pack ?? '').includes(q)),
    )
  }

  function buildCards(): void {
    stopAnimation()
    observer.disconnect()
    visible.clear()
    queue = []
    const defs = shown()
    const order = new Map(EFFECT_GROUPS.map((g, i) => [g.id, i]))
    // Tous les effets d'un même groupe se suivent, dans l'ordre des groupes.
    defs.sort((a, b) => (order.get(a.group) ?? 99) - (order.get(b.group) ?? 99))
    cards = defs.map((def, i) => {
      const canvas = el('canvas', { width: PREVIEW_W, height: PREVIEW_H, 'aria-hidden': 'true' })
      const button = el(
        'button',
        {
          className: 'fxcard',
          type: 'button',
          title: def.pack ? `${def.label} · pack ${def.pack}` : def.label,
          'aria-label': `Ajouter l’effet ${def.label} à la position de lecture`,
          'data-fx': def.id,
          tabIndex: i === 0 ? 0 : -1,
        },
        canvas,
        el('span', { className: 'fxname', textContent: def.label }),
        el('span', { className: 'fxwarn', textContent: '⚠', title: 'Cet effet a rencontré une erreur et est ignoré.' }),
      )
      const card: Card = { id: def.id, button, ctx: canvas.getContext('2d')!, painted: false }
      button.addEventListener('click', () => o.pick(def.id))
      button.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'mouse') startAnimation(card)
      })
      button.addEventListener('pointerleave', () => {
        if (animating?.card === card) stopAnimation()
      })
      button.addEventListener('focus', () => startAnimation(card))
      button.addEventListener('blur', () => {
        if (animating?.card === card) stopAnimation()
      })
      button.addEventListener('keydown', (e) => {
        const at = cards.indexOf(card)
        const target = { ArrowRight: cards[at + 1], ArrowLeft: cards[at - 1], Home: cards[0], End: cards[cards.length - 1] }[e.key]
        if (target) {
          e.preventDefault()
          focusCard(target)
        }
      })
      return card
    })
    o.track.replaceChildren(...cards.map((c) => c.button))
    o.track.scrollLeft = 0
    for (const card of cards) observer.observe(card.button)
    o.info.textContent = cards.length
      ? `${cards.length} effet${cards.length > 1 ? 's' : ''}. Survolez pour voir l’animation, touchez pour l’ajouter.`
      : 'Aucun effet ne correspond.'
    updateArrows()
  }

  function buildTabs(): void {
    // Un groupe sans effet (par exemple un groupe du Studio que aucun pack n'utilise) n'a pas d'onglet.
    const used = new Set(Object.values(EFFECTS).map((d) => d.group))
    const groups = [{ id: ALL, label: 'Tous' }, ...EFFECT_GROUPS.filter((g) => used.has(g.id))]
    if (!groups.some((g) => g.id === group)) group = ALL
    o.tabs.replaceChildren(
      ...groups.map((g) =>
        el('button', {
          className: 'fxtab small',
          type: 'button',
          role: 'tab',
          textContent: g.label,
          'aria-selected': String(g.id === group),
          onclick: () => {
            group = g.id
            buildTabs()
            buildCards()
          },
        }),
      ),
    )
  }

  function updateArrows(): void {
    const { scrollLeft, clientWidth, scrollWidth } = o.track
    o.prev.disabled = scrollLeft <= 2
    o.next.disabled = scrollLeft + clientWidth >= scrollWidth - 2
  }

  const scrollBy = (dir: number): void =>
    o.track.scrollBy({ left: dir * o.track.clientWidth * 0.85, behavior: reduced.matches ? 'auto' : 'smooth' })
  o.prev.addEventListener('click', () => scrollBy(-1))
  o.next.addEventListener('click', () => scrollBy(1))
  o.track.addEventListener('scroll', updateArrows, { passive: true })
  o.search.addEventListener('input', buildCards)

  return {
    rebuild: () => {
      buildTabs()
      buildCards()
    },
    invalidate: () => {
      for (const card of cards) {
        card.painted = false
        card.button.classList.toggle('broken', effectErrors.has(card.id))
      }
      for (const card of visible) enqueue(card)
      updateArrows()
    },
  }
}
