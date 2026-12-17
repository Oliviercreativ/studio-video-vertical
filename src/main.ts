/**
 * Studio vidéo vertical : interface de l'artefact.
 * Le dessin, les effets, le détourage et l'export sont dans les modules montage*.ts voisins.
 */

import { captionsFromText, captionsFromWords } from './captions'
import { fixPrompt, MAX_LINE_CHARS, MAX_LINES, readFixes } from './captionFix'
import {
  clipAt,
  clipDuration,
  clipStart,
  DEFAULT_CAPTION_LOOK,
  drawSource,
  formatTimecode,
  MONTAGE_MAX_SECONDS,
  timelineDuration,
  type CaptionLook,
  type ClipFit,
  type MontageCaption,
  type MontageClip,
  type MontageSound,
  type MontageTitle,
  type TitlePosition,
  type TitleStyle,
} from './montage'
import { createCarousel, type PreviewSource } from './effectCarousel'
import { onFrames, paintStrip } from './filmstrip'
import { effectErrors, EFFECTS, setShotsSource, type EffectId, type MontageEffect } from './montageEffects'
import { loadPacks, packsStatus } from './packs'
import { exportMontage, speechAudio, type ExportResult } from './montageExport'
import { createRenderer, loadMontageFonts, loadSegmenter, type Segmenter } from './montageRender'
import { driveSounds, isSoundFile, loadSound, pauseSounds, unlockAudio } from './sounds'

interface Downloads {
  save(options: { filename: string; data: Blob }): Promise<void>
}
/** Capacité `sample` des artefacts : demande à Claude. Texte seulement, rien d'autre ne part de la page. */
interface Sample {
  (
    input: string,
    options?: { signal?: AbortSignal; modelTier?: 'quick' | 'default' | 'complex' },
  ): Promise<{ text: string; truncated?: boolean }>
}
declare global {
  interface Window {
    claude?: {
      use(name: 'downloads'): Promise<Downloads | null>
      use(name: 'sample'): Promise<Sample | null>
    }
  }
}

type SegmenterState = 'idle' | 'loading' | 'ready' | 'failed'

const state = {
  clips: [] as MontageClip[],
  titles: [] as MontageTitle[],
  captions: [] as MontageCaption[],
  captionLook: { ...DEFAULT_CAPTION_LOOK } as CaptionLook,
  effects: [] as MontageEffect[],
  /** Voix et sons ajoutés. */
  sounds: [] as MontageSound[],
  /** Niveau du son d'origine des vidéos, de 0 à 1. */
  videoVolume: 1,
  sel: null as number | null,
  /** Voix sélectionnée : « Diviser » et « Supprimer » agissent sur elle plutôt que sur le plan. */
  selSound: null as number | null,
  t: 0,
  playing: false,
  sample: true,
  safe: true,
}

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id)
  if (!el) throw new Error(`#${id} introuvable`)
  return el as T
}
const preview = $<HTMLCanvasElement>('preview')
const renderer = createRenderer(preview, () => segmenter)
const downloadsReady = window.claude ? window.claude.use('downloads').catch(() => null) : null
const sampleReady = window.claude ? window.claude.use('sample').catch(() => null) : null

let nextId = 1
let lastTick = 0
let frame = 0
let activeVideo: HTMLVideoElement | null = null
let segmenter: Segmenter | null = null
let segmenterState: SegmenterState = 'idle'
let controller: AbortController | null = null
let lastExport: (ExportResult & { url: string }) | null = null

const total = (): number => timelineDuration(state.clips)
const fmt = formatTimecode
const notify = (text: string): void => {
  $('notice').textContent = text
}

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> = {},
  ...kids: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v as EventListener)
    else if (k in e) (e as unknown as Record<string, unknown>)[k] = v
    else e.setAttribute(k, String(v))
  }
  e.append(...kids)
  return e
}

type IconName = 'play' | 'pause' | 'trash' | 'undo' | 'redo' | 'scissors' | 'mic'

/** Tracés des icônes (grille 24×24). `solid` : forme pleine, sinon simple trait. */
const ICONS: Record<IconName, { d: string; solid?: boolean }[]> = {
  play: [{ d: 'M7 4.5v15l12-7.5z', solid: true }],
  pause: [{ d: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z', solid: true }],
  trash: [
    { d: 'M4 7h16' },
    { d: 'M9 7V4.5h6V7' },
    { d: 'M6 7l1 13h10l1-13' },
    { d: 'M10 11v6M14 11v6' },
  ],
  undo: [{ d: 'M9 5l-5 5 5 5' }, { d: 'M4 10h9a5 5 0 0 1 0 10h-3' }],
  redo: [{ d: 'M15 5l5 5-5 5' }, { d: 'M20 10h-9a5 5 0 0 0 0 10h3' }],
  mic: [{ d: 'M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0z' }, { d: 'M5 11a7 7 0 0 0 14 0' }, { d: 'M12 18v3' }],
  scissors: [
    { d: 'M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0z' },
    { d: 'M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0z' },
    { d: 'M8.12 8.12L12 12' },
    { d: 'M20 4L8.12 15.88' },
    { d: 'M14.8 14.8L20 20' },
  ],
}

/** Petite icône SVG qui prend la couleur du texte du bouton. Le bouton garde son `aria-label`. */
function icon(name: IconName): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('width', '16')
  svg.setAttribute('height', '16')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '2')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  for (const part of ICONS[name]) {
    const path = document.createElementNS(ns, 'path')
    path.setAttribute('d', part.d)
    if (part.solid) path.setAttribute('fill', 'currentColor')
    svg.append(path)
  }
  return svg
}

function setPlayButton(playing: boolean): void {
  const btn = $('playBtn')
  const label = playing ? 'Mettre en pause' : 'Lire'
  btn.replaceChildren(icon(playing ? 'pause' : 'play'))
  btn.setAttribute('aria-label', label)
  btn.title = label
}

const once = (el: HTMLMediaElement, event: string): Promise<void> =>
  new Promise((ok, ko) => {
    const clean = () => {
      el.removeEventListener(event, done)
      el.removeEventListener('error', fail)
    }
    const done = () => {
      clean()
      ok()
    }
    const fail = () => {
      clean()
      ko(new Error('format illisible par ce navigateur. Convertissez en MP4 (H.264).'))
    }
    el.addEventListener(event, done)
    el.addEventListener('error', fail)
  })

// ---------- détourage ----------

function showSegmenter(): void {
  const note = $('segNote')
  note.textContent =
    segmenterState === 'loading'
      ? 'Préparation du détourage…'
      : segmenterState === 'failed'
        ? 'Détourage indisponible sur cet appareil : les effets passent devant la personne.'
        : ''
}

/** Charge le détourage au premier effet qui en a besoin. */
async function ensureSegmenter(): Promise<void> {
  if (segmenterState === 'loading' || segmenterState === 'ready') return
  segmenterState = 'loading'
  showSegmenter()
  try {
    segmenter = await loadSegmenter()
    segmenterState = 'ready'
  } catch (err) {
    console.error('[montage] détourage', err)
    segmenterState = 'failed'
  }
  showSegmenter()
  render()
}

// ---------- dessin ----------

function updateHead(): void {
  const sum = total()
  $('time').textContent = `${fmt(state.t)} / ${fmt(sum)}`
  $('head').style.left = sum ? `${(state.t / sum) * 100}%` : '0'
  const frise = $('frise')
  frise.setAttribute('aria-valuemax', String(Math.round(sum * 10) / 10))
  frise.setAttribute('aria-valuenow', String(Math.round(state.t * 10) / 10))
  frise.setAttribute('aria-valuetext', `${fmt(state.t)} sur ${fmt(sum)}`)
  const sound = selectedSound()
  $<HTMLButtonElement>('splitBtn').disabled = !state.clips.length
  $('splitLabel').textContent = sound ? 'Diviser la voix' : 'Diviser'
  $<HTMLButtonElement>('deleteBtn').disabled = !sound && !state.clips.some((c) => c.id === state.sel)
  $('deleteLabel').textContent = sound ? 'Supprimer la voix' : 'Supprimer'
}

function render(): void {
  updateHead()
  const at = clipAt(state.clips, state.t)
  const media = at?.clip.media
  const video = media instanceof HTMLVideoElement ? media : null
  if (video && video.readyState < 2) return // garde la dernière image pendant le saut
  const image = !video && media ? (media as ImageBitmap) : null
  renderer.render({
    source: media ?? null,
    sourceWidth: video ? video.videoWidth : (image?.width ?? 1),
    sourceHeight: video ? video.videoHeight : (image?.height ?? 1),
    fit: at?.clip.fit ?? 'cover',
    t: state.t,
    effects: state.effects,
    titles: state.titles,
    captions: state.captions,
    captionLook: state.captionLook,
  })
  if (!state.playing) refreshPreviews()
  if (!state.safe) return
  const ctx = preview.getContext('2d')
  if (!ctx) return
  const { width, height } = preview
  ctx.save()
  ctx.setLineDash([8, 8])
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(103,232,249,.75)'
  ctx.strokeRect(width * 0.04, height * 0.14, width * 0.82, height * 0.64)
  ctx.restore()
}

// ---------- lecture ----------

function videoAt(t: number): { video: HTMLVideoElement; target: number } | null {
  const at = clipAt(state.clips, t)
  if (!at || !(at.clip.media instanceof HTMLVideoElement)) return null
  return { video: at.clip.media, target: Math.min(at.clip.from + t - at.start, at.clip.max - 0.01) }
}

function driveVideo(): void {
  const at = videoAt(state.t)
  const video = at?.video ?? null
  if (activeVideo && activeVideo !== video) activeVideo.pause()
  activeVideo = video
  if (!at) return
  at.video.volume = state.videoVolume
  if (at.video.paused) {
    at.video.currentTime = at.target
    at.video.play().catch(() => {
      at.video.muted = true
      at.video.play().catch(() => {})
    })
  } else if (Math.abs(at.video.currentTime - at.target) > 0.3) {
    at.video.currentTime = at.target
  }
}

function tick(now: number): void {
  if (!state.playing) return
  state.t += Math.max(0, now - lastTick) / 1000
  lastTick = Math.max(now, lastTick)
  if (state.t >= total()) {
    state.t = total()
    pause()
    return
  }
  driveVideo()
  driveSounds(state.sounds, state.t)
  render()
  frame = requestAnimationFrame(tick)
}

function play(): void {
  if (!state.clips.length) return
  if (state.t >= total() - 0.05) state.t = 0
  state.playing = true
  lastTick = performance.now()
  setPlayButton(true)
  if (state.sounds.length) unlockAudio()
  driveVideo()
  driveSounds(state.sounds, state.t)
  frame = requestAnimationFrame(tick)
}

function pause(): void {
  state.playing = false
  cancelAnimationFrame(frame)
  activeVideo?.pause()
  pauseSounds(state.sounds)
  setPlayButton(false)
  render()
}

function seek(t: number): void {
  state.t = Math.min(Math.max(0, t), total())
  if (!state.playing) {
    const at = videoAt(state.t)
    if (at && Math.abs(at.video.currentTime - at.target) > 0.02) at.video.currentTime = at.target
  }
  render()
}

/** Montre un titre ou un effet : sur son début, ou là où il est déjà installé. */
function showItem(item: { start: number; end: number }): void {
  if (state.t < item.start || state.t >= item.end) seek(item.start + Math.min(1, (item.end - item.start) * 0.6))
  else render()
}

// ---------- import ----------

function thumbOf(src: CanvasImageSource, sw: number, sh: number): string {
  const c = h('canvas', { width: 72, height: 128 })
  drawSource(c.getContext('2d')!, src, sw, sh, 'cover', 72, 128)
  return c.toDataURL('image/jpeg', 0.7)
}

function shotOf(src: CanvasImageSource, sw: number, sh: number): HTMLCanvasElement {
  const c = h('canvas', { width: 270, height: 480 })
  drawSource(c.getContext('2d')!, src, sw, sh, 'cover', 270, 480)
  return c
}

async function videoClip(file: File): Promise<MontageClip> {
  const video = h('video', { playsInline: true, preload: 'auto' })
  video.src = URL.createObjectURL(file)
  await once(video, 'loadeddata')
  if (!Number.isFinite(video.duration)) {
    video.currentTime = 1e7
    await once(video, 'durationchange')
  }
  if (!video.videoWidth) throw new Error('aucune image lisible dans ce fichier.')
  video.currentTime = Math.min(0.1, video.duration / 2)
  await once(video, 'seeked')
  video.addEventListener('seeked', () => {
    if (!state.playing) render()
  })
  return {
    id: nextId++,
    kind: 'video',
    name: file.name,
    file,
    media: video,
    max: video.duration,
    from: 0,
    to: Math.min(video.duration, MONTAGE_MAX_SECONDS),
    fit: 'cover',
    thumb: thumbOf(video, video.videoWidth, video.videoHeight),
    shot: shotOf(video, video.videoWidth, video.videoHeight),
  }
}

async function imageClip(file: File): Promise<MontageClip> {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('image illisible par ce navigateur.')
  })
  return {
    id: nextId++,
    kind: 'image',
    name: file.name,
    file,
    media: image,
    max: 30,
    from: 0,
    to: 3,
    fit: 'cover',
    thumb: thumbOf(image, image.width, image.height),
    shot: shotOf(image, image.width, image.height),
  }
}

function release(clip: MontageClip): void {
  if (clip.media instanceof HTMLVideoElement) {
    if (activeVideo === clip.media) activeVideo = null
    clip.media.pause()
    URL.revokeObjectURL(clip.media.src)
  } else {
    clip.media.close()
  }
}

// ---------- historique (annuler / rétablir) ----------

/** Le montage à un instant donné. Les plans sont gardés par référence : leurs médias restent chargés. */
interface Snapshot {
  clips: { clip: MontageClip; from: number; to: number; fit: ClipFit }[]
  titles: MontageTitle[]
  captions: MontageCaption[]
  captionLook: CaptionLook
  effects: MontageEffect[]
  sounds: MontageSound[]
  videoVolume: number
  sel: number | null
  selSound: number | null
}

const HISTORY_MAX = 60
const past: Snapshot[] = []
const future: Snapshot[] = []
/** Plans dont le média est chargé. Un plan retiré reste ici tant qu'une étape de l'historique peut le ramener. */
const alive = new Set<MontageClip>()
let lastKey = ''
let lastAt = 0

const snapshot = (): Snapshot => ({
  clips: state.clips.map((clip) => ({ clip, from: clip.from, to: clip.to, fit: clip.fit })),
  titles: structuredClone(state.titles),
  captions: structuredClone(state.captions),
  captionLook: { ...state.captionLook },
  effects: structuredClone(state.effects),
  // Copie à plat : le fichier et son lecteur restent partagés.
  sounds: state.sounds.map((sound) => ({ ...sound })),
  videoVolume: state.videoVolume,
  sel: state.sel,
  selSound: state.selSound,
})

/** Libère les plans qu'aucune étape de l'historique ne peut plus ramener. */
function collect(): void {
  const used = new Set<MontageClip>(state.clips)
  for (const snap of [...past, ...future]) for (const { clip } of snap.clips) used.add(clip)
  for (const clip of alive) {
    if (used.has(clip)) continue
    alive.delete(clip)
    // Les morceaux d'une même vidéo partagent le même média : on ne le libère qu'avec le dernier.
    if (![...used].some((other) => other.media === clip.media)) release(clip)
  }
}

function historyButtons(): void {
  $<HTMLButtonElement>('undoBtn').disabled = !past.length
  $<HTMLButtonElement>('redoBtn').disabled = !future.length
}

/**
 * À appeler juste AVANT de modifier le montage. Avec une `key`, les modifications répétées du même
 * réglage en moins d'une seconde (frappe, curseur) ne comptent que pour une étape.
 */
function checkpoint(key = ''): void {
  const now = performance.now()
  const merge = key !== '' && key === lastKey && now - lastAt < 1000
  lastKey = key
  lastAt = now
  if (merge) return
  past.push(snapshot())
  future.length = 0
  if (past.length > HISTORY_MAX) past.shift()
  collect()
  historyButtons()
}

function restore(snap: Snapshot): void {
  pause()
  state.clips = snap.clips.map(({ clip, from, to, fit }) => {
    clip.from = from
    clip.to = to
    clip.fit = fit
    return clip
  })
  state.titles = structuredClone(snap.titles)
  state.captions = structuredClone(snap.captions)
  state.captionLook = { ...snap.captionLook }
  state.effects = structuredClone(snap.effects)
  state.sounds = snap.sounds.map((sound) => ({ ...sound }))
  state.videoVolume = snap.videoVolume
  state.selSound = snap.selSound
  state.sel = state.clips.some((c) => c.id === snap.sel) ? snap.sel : (state.clips[0]?.id ?? null)
  lastKey = ''
  refresh()
  historyButtons()
}

function undo(): void {
  const before = past.pop()
  if (!before) return
  future.push(snapshot())
  restore(before)
}

function redo(): void {
  const after = future.pop()
  if (!after) return
  past.push(snapshot())
  restore(after)
}

async function addFiles(files: File[]): Promise<void> {
  notify('')
  const errors: string[] = []
  let saved = false
  for (const file of files) {
    try {
      if (isSoundFile(file)) {
        // Posé à la tête de lecture, ou au début si elle est tout au bout.
        const at = !state.sample && state.t < total() - 0.5 ? Math.round(state.t * 10) / 10 : 0
        const sound = await loadSound(file, nextId++, at)
        if (!saved) {
          checkpoint()
          saved = true
        }
        state.sounds.push(sound)
        showPanel('son')
        continue
      }
      const clip = file.type.startsWith('image/') ? await imageClip(file) : await videoClip(file)
      if (state.sample) {
        // Premier import : les plans d'exemple disparaissent pour de bon, l'historique repart à zéro.
        past.length = 0
        future.length = 0
        state.clips = []
        state.titles = []
        state.captions = []
        state.sample = false
        state.t = 0
        collect()
        historyButtons()
        saved = true
      } else if (!saved) {
        checkpoint()
        saved = true
      }
      alive.add(clip)
      state.clips.push(clip)
      state.sel = clip.id
    } catch (e) {
      errors.push(`${file.name} : ${(e as Error).message}`)
    }
  }
  notify(errors.join(' '))
  refresh()
}

// ---------- plans ----------

function select(id: number, jump = true): void {
  state.sel = id
  if (jump) seek(clipStart(state.clips, id))
  renderClips()
  renderInspector()
  renderFrise()
}

function move(i: number, step: -1 | 1): void {
  checkpoint()
  const [clip] = state.clips.splice(i, 1)
  if (clip) state.clips.splice(i + step, 0, clip)
  refresh()
}

function remove(i: number): void {
  pause()
  if (!state.clips[i]) return
  checkpoint()
  const begin = timelineDuration(state.clips.slice(0, i))
  const [clip] = state.clips.splice(i, 1)
  if (!clip) return
  // Le média reste chargé : « Annuler » doit pouvoir ramener le plan (voir `collect`).
  if (clip.media instanceof HTMLVideoElement) {
    clip.media.pause()
    if (activeVideo === clip.media) activeVideo = null
  }
  ripple(begin, begin + clipDuration(clip))
  if (state.sel === clip.id) state.sel = state.clips[Math.min(i, state.clips.length - 1)]?.id ?? null
  state.t = begin
  refresh()
}

/**
 * Retire l'intervalle [a, b[ de la ligne de temps : ce qui se trouvait dedans disparaît, ce qui vient après
 * avance d'autant, et ce qui chevauche est raccourci. Titres, sous-titres et effets suivent ainsi le contenu.
 */
function ripple(a: number, b: number): void {
  const gap = b - a
  const round = (x: number): number => Math.round(x * 100) / 100
  const follow = <T extends { start: number; end: number }>(items: T[]): T[] =>
    items.flatMap((item) => {
      if (item.end <= a) return [item]
      if (item.start >= b) return [{ ...item, start: round(item.start - gap), end: round(item.end - gap) }]
      if (item.start >= a && item.end <= b) return []
      const start = Math.min(item.start, a)
      const end = item.end > b ? round(item.end - gap) : a
      return end - start >= 0.1 ? [{ ...item, start: round(start), end }] : []
    })
  state.titles = follow(state.titles)
  state.captions = follow(state.captions)
  state.effects = follow(state.effects)
  // Une voix ne se raccourcit pas toute seule : elle avance seulement si elle commençait après le passage retiré.
  state.sounds = state.sounds.map((s) => (s.start >= b - 0.01 ? { ...s, start: round(s.start - gap) } : s))
}

// ---------- couper ----------

/** Un morceau ne peut pas être plus court que cela (même seuil que les curseurs Début et Fin). */
const MIN_PIECE = 0.2

const selectedSound = (): MontageSound | undefined => state.sounds.find((s) => s.id === state.selSound)

let toolTimer = 0
/** Message court à côté des boutons de la frise. */
function toolNote(text: string): void {
  $('toolNote').textContent = text
  window.clearTimeout(toolTimer)
  toolTimer = window.setTimeout(() => ($('toolNote').textContent = ''), 4000)
}

/** Les deux morceaux doivent rester assez longs. */
const canCut = (local: number, duration: number): boolean => local >= MIN_PIECE && duration - local >= MIN_PIECE

function splitSound(sound: MontageSound): void {
  const local = state.t - sound.start
  if (!canCut(local, sound.to - sound.from)) {
    toolNote('Placez la tête de lecture à l’intérieur de la voix sélectionnée.')
    return
  }
  checkpoint()
  const media = new Audio(sound.media.src)
  const piece: MontageSound = { ...sound, id: nextId++, media, from: sound.from + local, start: state.t }
  sound.to = piece.from
  state.sounds.splice(state.sounds.indexOf(sound) + 1, 0, piece)
  state.selSound = piece.id
  refresh()
}

/** Coupe en deux ce qui est sous la tête de lecture. Rien ne bouge sur la ligne de temps. */
function split(): void {
  pause()
  toolNote('')
  const sound = selectedSound()
  if (sound) {
    splitSound(sound)
    return
  }
  const at = clipAt(state.clips, state.t)
  if (!at) return
  const { clip } = at
  const local = state.t - at.start
  if (!canCut(local, clipDuration(clip))) {
    toolNote('Trop près du bord du plan : déplacez la tête de lecture.')
    return
  }
  checkpoint()
  const index = state.clips.indexOf(clip)
  // Les deux morceaux lisent le même fichier : seule la portion gardée change. Une photo se partage sa durée.
  const video = clip.media instanceof HTMLVideoElement ? clip.media : null
  const shown = video && !video.seeking && video.readyState >= 2 ? video : null
  const piece: MontageClip = {
    ...clip,
    id: nextId++,
    ...(video ? { from: clip.from + local } : { from: 0, to: clipDuration(clip) - local }),
    thumb: shown ? thumbOf(shown, shown.videoWidth, shown.videoHeight) : clip.thumb,
    shot: shown ? shotOf(shown, shown.videoWidth, shown.videoHeight) : clip.shot,
  }
  clip.to = clip.from + local
  state.clips.splice(index + 1, 0, piece)
  alive.add(piece)
  state.sel = piece.id
  refresh()
}

/** Durée du plan, et la portion de la vidéo d'origine qu'il garde quand ce n'est pas tout. */
function clipLabel(c: MontageClip): string {
  const part = c.kind === 'video' && (c.from > 0.01 || c.to < c.max - 0.01)
  return part ? `${fmt(clipDuration(c))} · extrait ${fmt(c.from)} à ${fmt(c.to)}` : fmt(clipDuration(c))
}

function renderClips(): void {
  $('clipList').replaceChildren(
    ...state.clips.map((c, i) =>
      h(
        'div',
        {
          className: 'clip',
          tabIndex: 0,
          'aria-current': String(c.id === state.sel),
          onclick: () => {
            state.selSound = null
            select(c.id)
          },
          onkeydown: (e: KeyboardEvent) => {
            if (e.key === 'Enter' && e.target === e.currentTarget) select(c.id)
          },
        },
        h('img', { src: c.thumb, alt: '' }),
        h('div', { style: 'min-width:0' }, h('b', { textContent: c.name }), h('span', { className: 'muted', textContent: clipLabel(c) })),
        h(
          'div',
          { className: 'tools', onclick: (e: Event) => e.stopPropagation() },
          h('button', { className: 'small', textContent: '↑', title: 'Monter', 'aria-label': 'Monter', disabled: i === 0, onclick: () => move(i, -1) }),
          h('button', { className: 'small', textContent: '↓', title: 'Descendre', 'aria-label': 'Descendre', disabled: i === state.clips.length - 1, onclick: () => move(i, 1) }),
          h('button', { className: 'small icon', title: 'Retirer', 'aria-label': 'Retirer', onclick: () => remove(i) }, icon('trash')),
        ),
      ),
    ),
  )
}

function renderInspector(): void {
  const clip = state.clips.find((x) => x.id === state.sel)
  if (!clip) {
    $('inspector').replaceChildren(h('p', { className: 'muted', textContent: 'Importez un clip pour le découper.' }))
    return
  }
  const info = h('p', { className: 'muted' })
  const ranges: Partial<Record<'from' | 'to', HTMLInputElement>> = {}
  const describe = (): void => {
    info.textContent =
      clip.kind === 'video'
        ? `Garde de ${fmt(clip.from)} à ${fmt(clip.to)}, soit ${fmt(clipDuration(clip))}`
        : `Affichée ${fmt(clipDuration(clip))}`
    if (ranges.from) ranges.from.value = String(clip.from)
    if (ranges.to) ranges.to.value = String(clip.to)
  }
  const change = (edge: 'from' | 'to', value: number): void => {
    checkpoint(`clip-${clip.id}-${edge}`)
    pause()
    if (edge === 'from') clip.from = Math.min(Math.max(0, value), clip.to - 0.2)
    else clip.to = Math.max(Math.min(clip.max, value), clip.from + 0.2)
    describe()
    renderClips()
    renderFrise()
    seek(clipStart(state.clips, clip.id) + (edge === 'from' ? 0 : clipDuration(clip) - 0.04))
  }
  const range = (edge: 'from' | 'to', label: string): HTMLLabelElement => {
    const input = h('input', {
      type: 'range',
      id: `range-${edge}`,
      min: 0,
      max: clip.max,
      step: 0.05,
      oninput: (e: Event) => change(edge, Number((e.target as HTMLInputElement).value)),
    })
    ranges[edge] = input
    return h('label', {}, label, input)
  }
  const fit = h(
    'select',
    {
      id: 'fit',
      onchange: (e: Event) => {
        checkpoint()
        clip.fit = (e.target as HTMLSelectElement).value as ClipFit
        render()
      },
    },
    h('option', { value: 'cover', textContent: "Remplir l'écran (recadre)" }),
    h('option', { value: 'contain', textContent: 'Image entière (bandes noires)' }),
  )
  fit.value = clip.fit
  const here = (edge: 'from' | 'to'): HTMLButtonElement =>
    h('button', {
      className: 'small',
      textContent: edge === 'from' ? "Commencer à l'image affichée" : "Finir à l'image affichée",
      onclick: () => {
        const at = clipAt(state.clips, state.t)
        if (at && at.clip === clip) change(edge, clip.from + state.t - at.start)
        else notify("Placez d'abord la tête de lecture sur ce plan.")
      },
    })
  const parts =
    clip.kind === 'video'
      ? [range('from', 'Début'), range('to', 'Fin'), h('div', { className: 'row' }, here('from'), here('to'))]
      : [range('to', 'Durée')]
  const tip =
    clip.kind === 'video'
      ? [h('p', { className: 'muted', textContent: 'Pour retirer un passage : « Diviser » au début, « Diviser » à la fin, puis « Supprimer » sur le morceau du milieu.' })]
      : []
  $('inspector').replaceChildren(h('div', { className: 'card' }, ...parts, h('label', {}, 'Cadrage ', fit), info, ...tip))
  describe()
}

// ---------- titres et effets ----------

/** Début proposé pour un ajout : la tête de lecture, sans dépasser la fin. */
function placement(length: number): { start: number; end: number } {
  const sum = total()
  const start = Math.min(state.t, Math.max(0, sum - Math.min(length, 1)))
  return { start: Math.round(start * 10) / 10, end: Math.round(Math.min(start + length, sum) * 10) / 10 }
}

const numberField = (
  label: string,
  item: { start: number; end: number },
  key: 'start' | 'end',
  after: () => void,
): HTMLLabelElement =>
  h(
    'label',
    {},
    label,
    h('input', {
      type: 'number',
      min: 0,
      step: 0.1,
      value: item[key].toFixed(1),
      onchange: (e: Event) => {
        checkpoint()
        item[key] = Math.max(0, Number((e.target as HTMLInputElement).value) || 0)
        if (item.end <= item.start) item.end = item.start + 0.5
        after()
      },
    }),
  )

function renderTitles(): void {
  $('titleList').replaceChildren(
    ...state.titles.map((title) => {
      const choice = <T extends string>(key: 'position' | 'style', label: string, options: [T, string][]): HTMLSelectElement => {
        const select = h(
          'select',
          {
            'aria-label': label,
            onchange: (e: Event) => {
              checkpoint()
              ;(title as unknown as Record<string, string>)[key] = (e.target as HTMLSelectElement).value
              showItem(title)
            },
          },
          ...options.map(([value, textContent]) => h('option', { value, textContent })),
        )
        select.value = title[key]
        return select
      }
      return h(
        'div',
        { className: 'card' },
        h('textarea', {
          rows: 2,
          value: title.text,
          'aria-label': 'Texte du titre',
          oninput: (e: Event) => {
            checkpoint(`title-${title.id}-text`)
            title.text = (e.target as HTMLTextAreaElement).value
            showItem(title)
            renderFrise()
          },
        }),
        h(
          'div',
          { className: 'row' },
          numberField('De ', title, 'start', () => {
            renderTitles()
            renderFrise()
            seek(title.start)
          }),
          numberField('à ', title, 'end', () => {
            renderTitles()
            renderFrise()
            showItem(title)
          }),
          h('span', { className: 'muted', textContent: 'secondes' }),
        ),
        h(
          'div',
          { className: 'row' },
          choice<TitlePosition>('position', 'Position', [['haut', 'En haut'], ['milieu', 'Au milieu'], ['bas', 'En bas']]),
          choice<TitleStyle>('style', 'Style', [['bandeau', 'Bandeau'], ['etiquette', 'Étiquette'], ['contour', 'Contour']]),
          h(
            'button',
            {
              className: 'small icon',
              title: 'Supprimer le titre',
              'aria-label': 'Supprimer le titre',
              onclick: () => {
                checkpoint()
                state.titles = state.titles.filter((t) => t.id !== title.id)
                renderTitles()
                renderFrise()
                render()
              },
            },
            icon('trash'),
          ),
        ),
      )
    }),
  )
}

function addTitle(): void {
  checkpoint()
  state.titles.push({ id: nextId++, text: 'Votre titre', ...placement(3), position: 'bas', style: 'bandeau' })
  renderTitles()
  renderFrise()
  seek(state.titles[state.titles.length - 1]!.start)
}

// ---------- voix et sons ----------

const percent = (v: number): string => `${Math.round(v * 100)} %`

/** Curseur de volume : `set` écrit la valeur, l'historique ne garde qu'une étape par geste. */
function volumeSlider(label: string, value: number, max: number, key: string, set: (v: number) => void): HTMLLabelElement {
  const shown = h('span', { className: 'muted', textContent: percent(value) })
  const input = h('input', {
    type: 'range',
    min: 0,
    max: max * 100,
    step: 5,
    'aria-label': label,
    oninput: (e: Event) => {
      checkpoint(key)
      const v = Number((e.target as HTMLInputElement).value) / 100
      set(v)
      shown.textContent = percent(v)
    },
  })
  input.value = String(Math.round(value * 100))
  return h('label', {}, h('span', { className: 'row between' }, label, shown), input)
}

function removeSound(sound: MontageSound): void {
  checkpoint()
  // ponytail : le fichier reste en mémoire jusqu'à la fermeture de la page, pour que « Annuler » le ramène.
  sound.media.pause()
  state.sounds = state.sounds.filter((s) => s.id !== sound.id)
  if (state.selSound === sound.id) state.selSound = null
  refresh()
}

function moveSound(sound: MontageSound, start: number): void {
  sound.start = Math.round(Math.min(Math.max(0, start), Math.max(0, total() - MIN_PIECE)) * 10) / 10
}

function renderSounds(): void {
  setCount('countSons', state.sounds.length)
  $('videoVolume').replaceChildren(
    volumeSlider('Son des vidéos', state.videoVolume, 1, 'video-volume', (v) => {
      state.videoVolume = v
      if (activeVideo) activeVideo.volume = v
    }),
  )
  $('soundList').replaceChildren(
    ...state.sounds.map((sound) => {
      const duration = sound.to - sound.from
      const over = sound.start + duration > total() + 0.05
      return h(
        'div',
        {
          className: 'card',
          'aria-current': String(sound.id === state.selSound),
          onpointerdown: (e: Event) => {
            if (state.selSound === sound.id) return
            state.selSound = sound.id
            for (const card of $('soundList').children) card.setAttribute('aria-current', 'false')
            ;(e.currentTarget as HTMLElement).setAttribute('aria-current', 'true')
            renderFrise()
          },
        },
        h(
          'div',
          { className: 'row between' },
          h('b', { className: 'soundname', textContent: sound.name, title: sound.name }),
          h('button', { className: 'small icon', title: 'Retirer', 'aria-label': `Retirer le son ${sound.name}`, onclick: () => removeSound(sound) }, icon('trash')),
        ),
        volumeSlider('Volume', sound.volume, 2, `sound-${sound.id}-volume`, (v) => (sound.volume = v)),
        h(
          'div',
          { className: 'row' },
          h(
            'label',
            {},
            'Commence à (s) ',
            h('input', {
              type: 'number',
              min: 0,
              step: 0.1,
              value: sound.start.toFixed(1),
              onchange: (e: Event) => {
                checkpoint()
                pause()
                moveSound(sound, Number((e.target as HTMLInputElement).value) || 0)
                refresh()
              },
            }),
          ),
          h('button', {
            className: 'small',
            textContent: 'Placer à la lecture',
            onclick: () => {
              checkpoint()
              pause()
              moveSound(sound, state.t)
              refresh()
            },
          }),
        ),
        h('p', { className: 'muted', textContent: `Dure ${fmt(duration)}.${over ? ' Dépasse la fin de la vidéo : ce qui dépasse sera coupé.' : ''}` }),
      )
    }),
  )
}

// ---------- sous-titres ----------

const byStart = (a: { start: number }, b: { start: number }): number => a.start - b.start

function renderCaptions(): void {
  setCount('countCaptions', state.captions.length)
  $<HTMLButtonElement>('fixBtn').disabled = !state.captions.length
  const look = $('captionLook')
  if (!state.captions.length) look.replaceChildren()
  else {
    const choice = <T extends string>(key: keyof CaptionLook, label: string, options: [T, string][]): HTMLSelectElement => {
      const select = h(
        'select',
        {
          'aria-label': label,
          onchange: (e: Event) => {
            checkpoint('caption-look')
            ;(state.captionLook as unknown as Record<string, string>)[key] = (e.target as HTMLSelectElement).value
            render()
          },
        },
        ...options.map(([value, textContent]) => h('option', { value, textContent })),
      )
      select.value = state.captionLook[key]
      return select
    }
    look.replaceChildren(
      choice<TitlePosition>('position', 'Position des sous-titres', [['haut', 'En haut'], ['milieu', 'Au milieu'], ['bas', 'En bas']]),
      choice<TitleStyle>('style', 'Style des sous-titres', [['contour', 'Contour'], ['bandeau', 'Bandeau'], ['etiquette', 'Étiquette']]),
      h(
        'button',
        {
          className: 'small icon',
          title: 'Effacer tous les sous-titres',
          'aria-label': 'Effacer tous les sous-titres',
          onclick: () => {
            checkpoint()
            state.captions = []
            captionNote('')
            renderCaptions()
            renderFrise()
            render()
          },
        },
        icon('trash'),
      ),
    )
  }
  $('captionList').replaceChildren(
    ...state.captions.map((caption) =>
      h(
        'div',
        { className: 'card' },
        h('textarea', {
          rows: 2,
          value: caption.text,
          'aria-label': 'Texte du sous-titre',
          onfocus: () => showItem(caption),
          oninput: (e: Event) => {
            checkpoint(`caption-${caption.id}-text`)
            caption.text = (e.target as HTMLTextAreaElement).value
            showItem(caption)
            renderFrise()
          },
        }),
        h(
          'div',
          { className: 'row' },
          numberField('De ', caption, 'start', () => {
            state.captions.sort(byStart)
            renderCaptions()
            renderFrise()
            seek(caption.start)
          }),
          numberField('à ', caption, 'end', () => {
            renderCaptions()
            renderFrise()
            showItem(caption)
          }),
          h(
            'button',
            {
              className: 'small icon',
              title: 'Supprimer le sous-titre',
              'aria-label': 'Supprimer le sous-titre',
              onclick: () => {
                checkpoint()
                state.captions = state.captions.filter((c) => c.id !== caption.id)
                renderCaptions()
                renderFrise()
                render()
              },
            },
            icon('trash'),
          ),
        ),
      ),
    ),
  )
}

const captionNote = (text: string): void => {
  $('captionNote').textContent = text
}

function addCaption(): void {
  checkpoint()
  const caption = { id: nextId++, text: 'Votre sous-titre', ...placement(2) }
  state.captions.push(caption)
  state.captions.sort(byStart)
  renderCaptions()
  renderFrise()
  seek(caption.start)
}

/** Remplace les sous-titres par ceux-ci (l'ancien jeu reste atteignable avec « Annuler »). */
function setCaptions(found: ReturnType<typeof captionsFromText>): void {
  checkpoint()
  state.captions = found.map((c) => ({ id: nextId++, ...c }))
  renderCaptions()
  renderFrise()
  seek(state.captions[0]?.start ?? state.t)
}

function pasteCaptions(): void {
  const found = captionsFromText($<HTMLTextAreaElement>('pasteText').value, total())
  if (!found.length) {
    captionNote('Collez d’abord un texte.')
    return
  }
  setCaptions(found)
  captionNote(`${found.length} sous-titres répartis au prorata de leur longueur. Ajustez les temps pour les caler sur la voix.`)
}

let fixing: AbortController | null = null

/**
 * « Corriger avec Claude » : seulement dans un artefact (capacité `sample`). Le texte des sous-titres part,
 * jamais la vidéo ni le son ; les temps ne changent pas. Une réponse inattendue ne modifie rien.
 */
async function fixCaptions(): Promise<void> {
  if (fixing) {
    fixing.abort()
    return
  }
  const sample = await sampleReady
  const sent = state.captions.map((c) => ({ id: c.id, text: c.text }))
  if (!sample || !sent.length) return
  if (sent.length > MAX_LINES || sent.some((c) => c.text.length > MAX_LINE_CHARS)) {
    captionNote(`Trop long pour une seule correction : ${MAX_LINES} sous-titres de ${MAX_LINE_CHARS} signes au plus.`)
    return
  }
  const abort = new AbortController()
  fixing = abort
  const button = $<HTMLButtonElement>('fixBtn')
  button.textContent = 'Annuler'
  captionNote('Claude relit les sous-titres…')
  try {
    const answer = await sample(fixPrompt(sent.map((c) => c.text), $<HTMLInputElement>('fixVocab').value), {
      signal: abort.signal,
      modelTier: 'default',
    })
    if (answer.truncated) throw new Error('La réponse de Claude est coupée : essayez avec moins de sous-titres.')
    const fixed = readFixes(answer.text, sent.map((c) => c.text))
    if (!fixed) throw new Error('Claude n’a pas rendu la liste attendue. Rien n’a été modifié.')
    // Seuls les sous-titres encore présents et inchangés depuis l'envoi sont remplacés (vous avez pu en modifier pendant l'attente).
    const todo = sent.flatMap((c, i) => {
      const now = state.captions.find((x) => x.id === c.id)
      const text = fixed.texts[i] ?? c.text
      return now && now.text === c.text && text !== c.text ? [{ now, text }] : []
    })
    if (!todo.length) {
      captionNote(fixed.changed ? 'Les sous-titres ont changé pendant l’attente : rien n’a été remplacé.' : 'Claude n’a rien trouvé à corriger.')
      return
    }
    checkpoint()
    for (const { now, text } of todo) now.text = text
    renderCaptions()
    renderFrise()
    seek(state.t)
    captionNote(`${todo.length} sous-titre${todo.length > 1 ? 's' : ''} corrigé${todo.length > 1 ? 's' : ''}. Relisez-les ; Ctrl+Z rend les textes d’avant.`)
  } catch (e) {
    const err = e as { code?: string; message?: string }
    if (abort.signal.aborted) captionNote('Correction annulée.')
    else if (err.code === 'not_granted') captionNote('Autorisation refusée : rien n’a été envoyé à Claude.')
    else if (err.code === 'rate_limited') captionNote('Limite atteinte : réessayez dans quelques minutes.')
    else {
      console.error(e)
      captionNote(err.message ?? 'La correction a échoué.')
    }
  } finally {
    fixing = null
    button.textContent = 'Corriger les sous-titres'
  }
}

/** Reconnaissance de la parole (Whisper) : seulement si le Studio est construit avec `--sous-titres`. */
async function generateCaptions(): Promise<void> {
  // Le bloc entier disparaît du build sans l'option : le moteur Whisper n'est alors même pas emballé.
  if (__SOUS_TITRES__) {
    pause()
    const abort = new AbortController()
    const bar = h('progress', { max: 1, value: 0 })
    const status = h('p', { role: 'status', textContent: 'Lecture du son…' })
    const stop = h('button', { textContent: 'Annuler', onclick: () => abort.abort() })
    $('dialog').replaceChildren(h('b', { textContent: 'Écoute en cours. Gardez cette page ouverte.' }), bar, status, stop)
    $('overlay').hidden = false
    stop.focus()
    try {
      const audio = await speechAudio(state.clips, state, abort.signal)
      if (!audio) throw new Error('Aucun plan n’a de son : il n’y a rien à écouter.')
      const { transcribeWords } = await import('./transcribe')
      const words = await transcribeWords(audio, abort.signal, (ratio, label) => {
        bar.value = ratio
        if (!abort.signal.aborted) status.textContent = label
      })
      const found = captionsFromWords(words, total())
      if (!found.length) throw new Error('Aucune parole reconnue. Collez votre texte ou ajoutez les sous-titres à la main.')
      closeDialog()
      setCaptions(found)
      captionNote(`${found.length} sous-titres créés. Relisez-les : la reconnaissance se trompe parfois. Ctrl+Z rend les précédents.`)
    } catch (e) {
      if (abort.signal.aborted) {
        closeDialog()
        return
      }
      console.error(e)
      $('dialog').replaceChildren(
        h('b', { textContent: 'L’écoute a échoué' }),
        h('p', { textContent: (e as Error).message }),
        h('button', { textContent: 'Fermer', onclick: closeDialog }),
      )
    }
  }
}

function addEffect(fx: EffectId): void {
  const def = EFFECTS[fx]
  if (!def) return
  pause()
  checkpoint()
  const effect: MontageEffect = { id: nextId++, fx, ...placement(def.duration), text: def.text?.value ?? '' }
  state.effects.push(effect)
  if (def.person) void ensureSegmenter()
  renderEffects()
  renderFrise()
  // On montre l'effet une fois installé, pas à sa première image.
  seek(effect.start + Math.min(1, (effect.end - effect.start) * 0.6))
}

/** L'image en cours du montage, pour dessiner les aperçus du carrousel. */
function previewSource(): PreviewSource | null {
  const at = clipAt(state.clips, state.t)
  const media = at?.clip.media
  if (!at || !media) return null
  const video = media instanceof HTMLVideoElement ? media : null
  if (video && video.readyState < 2) return null
  const image = video ? null : (media as ImageBitmap)
  return {
    source: media,
    width: video ? video.videoWidth : image!.width,
    height: video ? video.videoHeight : image!.height,
    fit: at.clip.fit,
  }
}

const carousel = createCarousel({
  tabs: $('fxTabs'),
  track: $('fxTrack'),
  prev: $<HTMLButtonElement>('fxPrev'),
  next: $<HTMLButtonElement>('fxNext'),
  search: $<HTMLInputElement>('fxSearch'),
  info: $('fxInfo'),
  getSource: previewSource,
  getSegmenter: () => segmenter,
  wantSegmenter: () => void ensureSegmenter(),
  pick: addEffect,
})
setShotsSource(() => state.clips.flatMap((c) => (c.shot ? [c.shot] : [])))

let previewTimer = 0
let knownErrors = 0
/** Les aperçus se redessinent un instant après le dernier changement d'image. */
function refreshPreviews(): void {
  window.clearTimeout(previewTimer)
  previewTimer = window.setTimeout(() => {
    carousel.invalidate()
    // Un effet qui vient de planter est signalé dans la liste des effets posés.
    if (effectErrors.size !== knownErrors) {
      knownErrors = effectErrors.size
      renderEffects()
    }
  }, 350)
}

function renderPackInfo(): void {
  const { loaded, failed } = packsStatus
  const line = (text: string, className = ''): HTMLElement => h('p', { className, textContent: text })
  $('fxPackList').replaceChildren(
    ...loaded.map((p) => line(`${p.name} · version ${p.version} · ${p.count} effet${p.count > 1 ? 's' : ''}${p.skipped.length ? ` (${p.skipped.length} ignoré${p.skipped.length > 1 ? 's' : ''})` : ''}`)),
    ...loaded.flatMap((p) => p.skipped.map((reason) => line(`${p.name} : ${reason}`, 'bad'))),
    ...failed.map((f) => line(`${f.file} : ${f.message}`, 'bad')),
    line('Pour ajouter des effets : voir docs/ajouter-des-effets.md.', 'muted'),
  )
}

/** Carte d'un effet dont le pack n'est pas chargé : on peut le retirer, il reste ignoré à l'export. */
function missingEffectCard(effect: MontageEffect): HTMLElement {
  return h(
    'div',
    { className: 'card' },
    h(
      'div',
      { className: 'row between' },
      h('b', { textContent: 'Effet introuvable' }),
      h(
        'button',
        {
          className: 'small icon',
          title: 'Retirer',
          'aria-label': 'Retirer cet effet introuvable',
          onclick: () => {
            checkpoint()
            state.effects = state.effects.filter((e) => e.id !== effect.id)
            renderEffects()
            renderFrise()
            render()
          },
        },
        icon('trash'),
      ),
    ),
    h('p', { className: 'muted', textContent: `Le pack « ${effect.fx.split(':')[0]} » n'est pas chargé : cet effet est ignoré.` }),
  )
}

function renderEffects(): void {
  setCount('countEffets', state.effects.length)
  $('effectList').replaceChildren(
    ...state.effects.map((effect) => {
      const def = EFFECTS[effect.fx]
      if (!def) return missingEffectCard(effect)
      return h(
        'div',
        { className: 'card' },
        h(
          'div',
          { className: 'row between' },
          h('b', { textContent: def.label }),
          h(
            'button',
            {
              className: 'small icon',
              title: 'Retirer',
              'aria-label': `Retirer l'effet ${def.label}`,
              onclick: () => {
                checkpoint()
                state.effects = state.effects.filter((e) => e.id !== effect.id)
                renderEffects()
                renderFrise()
                render()
              },
            },
            icon('trash'),
          ),
        ),
        effectErrors.has(effect.fx)
          ? h('p', { className: 'muted', style: 'color:var(--warn)', textContent: `Cet effet a rencontré une erreur et est ignoré : ${effectErrors.get(effect.fx)}` })
          : '',
        def.text
          ? h(
              'label',
              {},
              def.text.hint,
              h('textarea', {
                rows: 1,
                value: effect.text,
                oninput: (e: Event) => {
                  checkpoint(`fx-${effect.id}-text`)
                  effect.text = (e.target as HTMLTextAreaElement).value
                  showItem(effect)
                },
              }),
            )
          : '',
        h(
          'div',
          { className: 'row' },
          numberField('Début (s) ', effect, 'start', () => {
            renderEffects()
            renderFrise()
            seek(effect.start)
          }),
          numberField('Fin (s) ', effect, 'end', () => {
            renderEffects()
            renderFrise()
            showItem(effect)
          }),
        ),
      )
    }),
  )
}

/** Pas de la règle des temps : le premier qui laisse au moins 64 px entre deux repères. */
const RULER_STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300]

function renderRuler(sum: number): void {
  const ruler = $('ruler')
  const width = ruler.clientWidth
  if (!sum || !width) {
    ruler.replaceChildren()
    return
  }
  const perSecond = width / sum
  const step = RULER_STEPS.find((s) => s * perSecond >= 64) ?? RULER_STEPS[RULER_STEPS.length - 1]!
  const ticks: HTMLElement[] = []
  for (let i = 0; i * step <= sum + 1e-6; i++) {
    const t = i * step
    if (i > 0 && (sum - t) * perSecond < 30) break // pas de repère coupé par le bord droit
    const label = step < 1 ? fmt(t) : `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
    ticks.push(h('span', { className: 'tick', textContent: label, style: `left:${(t / sum) * 100}%` }))
  }
  ruler.replaceChildren(...ticks)
}

/** Dessine l'image de chaque plan dans son bloc : à refaire quand la largeur d'un bloc ou son contenu change. */
function paintStrips(): void {
  const blocks = $('track').children
  state.clips.forEach((clip, i) => {
    const canvas = blocks[i]?.firstElementChild
    if (canvas instanceof HTMLCanvasElement) paintStrip(canvas, clip)
  })
}

function renderFrise(): void {
  const sum = total()
  renderRuler(sum)
  $('track').replaceChildren(
    ...state.clips.map((c) =>
      h('div', { className: 'block', title: c.name, style: `flex:${clipDuration(c)} 1 0`, 'aria-current': String(c.id === state.sel) }, h('canvas')),
    ),
  )
  paintStrips()
  const bars = (items: { start: number; end: number }[], label: (i: number) => string, className: string): HTMLElement[] =>
    items.flatMap((item, i) =>
      item.start < sum
        ? [h('div', { className, textContent: label(i), style: `left:${(item.start / sum) * 100}%;width:${((Math.min(item.end, sum) - item.start) / sum) * 100}%` })]
        : [],
    )
  $('titleTrack').replaceChildren(...bars(state.titles, (i) => state.titles[i]!.text, 'bar'))
  $('captionTrack').replaceChildren(...bars(state.captions, (i) => state.captions[i]!.text, 'bar capbar'))
  $('effectTrack').replaceChildren(...bars(state.effects, (i) => EFFECTS[state.effects[i]!.fx]?.label ?? 'Effet inconnu', 'bar fxbar'))
  $('soundTrack').replaceChildren(
    ...state.sounds.flatMap((sound) =>
      sound.start < sum
        ? [
            h('div', {
              className: 'bar sndbar',
              'data-id': sound.id,
              'aria-current': String(sound.id === state.selSound),
              title: 'Glissez pour déplacer',
              textContent: sound.name,
              style: `left:${(sound.start / sum) * 100}%;width:${((Math.min(sound.start + sound.to - sound.from, sum) - sound.start) / sum) * 100}%`,
            }),
          ]
        : [],
    ),
  )
  updateHead()
}

// ---------- onglets du panneau de droite ----------

const PANELS = ['general', 'son', 'effets', 'soustitres'] as const
type PanelId = (typeof PANELS)[number]

function showPanel(id: PanelId, focus = false): void {
  for (const p of PANELS) {
    const tab = $<HTMLButtonElement>(`tab-${p}`)
    const on = p === id
    tab.setAttribute('aria-selected', String(on))
    tab.tabIndex = on ? 0 : -1
    $(`panel-${p}`).hidden = !on
    if (on && focus) tab.focus()
  }
  // Les aperçus du carrousel ne se dessinent que lorsqu'ils sont visibles : on les relance à l'ouverture de l'onglet.
  if (id === 'effets') carousel.invalidate()
}

/** Pastille de nombre sur un onglet : montre d'un coup d'œil ce qui est déjà posé, même onglet fermé. */
const setCount = (id: 'countEffets' | 'countCaptions' | 'countSons', n: number): void => {
  $(id).textContent = n ? String(n) : ''
}

for (const tab of document.querySelectorAll<HTMLButtonElement>('.tab')) {
  tab.onclick = () => showPanel(tab.dataset.panel as PanelId)
  tab.onkeydown = (e) => {
    const i = PANELS.indexOf(tab.dataset.panel as PanelId)
    const to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? PANELS.length - 1 : -1
    if (to < 0) return
    e.preventDefault()
    showPanel(PANELS[(to + PANELS.length) % PANELS.length]!, true)
  }
}

function refresh(): void {
  renderClips()
  renderInspector()
  renderTitles()
  renderCaptions()
  renderEffects()
  renderSounds()
  renderFrise()
  const empty = !state.clips.length
  $<HTMLButtonElement>('exportBtn').disabled = empty
  $<HTMLButtonElement>('playBtn').disabled = empty
  $<HTMLButtonElement>('addTitle').disabled = empty
  $<HTMLButtonElement>('addCaption').disabled = empty
  $<HTMLButtonElement>('genCaptions').disabled = empty
  $<HTMLButtonElement>('pasteBtn').disabled = empty
  document.querySelectorAll<HTMLButtonElement>('button.fx').forEach((b) => (b.disabled = empty))
  seek(state.t)
}

// ---------- export ----------

function closeDialog(): void {
  $('dialog').querySelector('video')?.pause()
  $('dialog').replaceChildren()
  $('overlay').hidden = true
  $('exportBtn').focus()
}

async function download(status: HTMLElement): Promise<void> {
  if (!lastExport) return
  const filename = 'montage-9x16.mp4'
  if (!window.claude) {
    h('a', { href: lastExport.url, download: filename }).click()
    return
  }
  const downloads = await downloadsReady
  if (!downloads) {
    status.textContent = "Le téléchargement n'est pas disponible dans cette vue."
    return
  }
  try {
    await downloads.save({ filename, data: lastExport.blob })
    status.textContent = 'Vidéo enregistrée.'
  } catch (e) {
    const code = (e as { code?: string }).code
    status.textContent = code === 'declined' ? 'Téléchargement annulé.' : `Téléchargement impossible (${code ?? 'erreur'}).`
  }
}

async function exportVideo(): Promise<void> {
  if (!state.clips.length) return
  const seconds = total()
  if (seconds > MONTAGE_MAX_SECONDS) {
    notify(`La vidéo dure ${fmt(seconds)} : 3 minutes au plus. Raccourcissez des plans avant d'exporter.`)
    return
  }
  pause()
  if (lastExport) URL.revokeObjectURL(lastExport.url)
  lastExport = null
  const abort = new AbortController()
  controller = abort
  const bar = h('progress', { max: 1, value: 0 })
  const status = h('p', { role: 'status', textContent: 'Préparation…' })
  const stop = h('button', {
    textContent: "Annuler l'export",
    onclick: () => {
      abort.abort()
      status.textContent = 'Annulation…'
    },
  })
  $('dialog').replaceChildren(h('b', { textContent: 'Export en cours. Gardez cette page ouverte.' }), bar, status, stop)
  $('overlay').hidden = false
  stop.focus()
  try {
    // Sans le détourage, les effets « derrière toi » seraient faux dans la vidéo.
    if (state.effects.some((e) => EFFECTS[e.fx]?.person)) {
      status.textContent = 'Préparation du détourage…'
      await ensureSegmenter()
    }
    const result = await exportMontage({
      clips: state.clips,
      titles: state.titles,
      captions: state.captions,
      captionLook: state.captionLook,
      effects: state.effects,
      sounds: state.sounds,
      videoVolume: state.videoVolume,
      segmenter,
      signal: abort.signal,
      onProgress: (ratio, label) => {
        bar.value = ratio
        if (!abort.signal.aborted) status.textContent = label
      },
    })
    lastExport = { ...result, url: URL.createObjectURL(result.blob) }
    const details = h('p', {
      role: 'status',
      className: 'muted',
      textContent: `${result.width}×${result.height}, ${fmt(result.seconds)}, ${(result.blob.size / 1e6).toFixed(1)} Mo. ${result.warnings.join(' ')}`,
    })
    $('dialog').replaceChildren(
      h('b', { textContent: 'Votre vidéo est prête' }),
      h('video', { src: lastExport.url, controls: true, playsInline: true }),
      details,
      h('button', { className: 'primary', textContent: 'Télécharger le MP4', onclick: () => void download(details) }),
      h('button', { textContent: 'Revenir au montage', onclick: closeDialog }),
    )
  } catch (e) {
    if (abort.signal.aborted) {
      closeDialog()
      return
    }
    console.error(e)
    $('dialog').replaceChildren(
      h('b', { textContent: "L'export a échoué" }),
      h('p', { textContent: (e as Error).message }),
      h('button', { textContent: 'Revenir au montage', onclick: closeDialog }),
    )
  } finally {
    if (controller === abort) controller = null
  }
}

// ---------- contrôles ----------

/** « Supprimer » : la voix sélectionnée, sinon le plan sélectionné. */
function removeSelection(): void {
  const sound = selectedSound()
  if (sound) return removeSound(sound)
  const i = state.clips.findIndex((c) => c.id === state.sel)
  if (i >= 0) remove(i)
}

$('importBtn').onclick = () => $('file').click()
$<HTMLInputElement>('file').onchange = (e) => {
  const input = e.target as HTMLInputElement
  void addFiles([...(input.files ?? [])])
  input.value = ''
}
addEventListener('dragover', (e) => e.preventDefault())
addEventListener('drop', (e) => {
  e.preventDefault()
  if ($('overlay').hidden) void addFiles([...(e.dataTransfer?.files ?? [])])
})
setPlayButton(false)
$('undoBtn').append(icon('undo'))
$('redoBtn').append(icon('redo'))
$('undoBtn').onclick = undo
$('redoBtn').onclick = redo
historyButtons()
$('playBtn').onclick = () => (state.playing ? pause() : play())
$('splitBtn').append(icon('scissors'), h('span', { id: 'splitLabel', textContent: 'Diviser' }))
$('splitBtn').onclick = split
$('deleteBtn').append(icon('trash'), h('span', { id: 'deleteLabel', textContent: 'Supprimer' }))
$('deleteBtn').onclick = removeSelection
$('voiceBtn').append(icon('mic'), 'Voix')
$('voiceBtn').onclick = $('addSound').onclick = () => $('soundFile').click()
$<HTMLInputElement>('soundFile').onchange = (e) => {
  const input = e.target as HTMLInputElement
  void addFiles([...(input.files ?? [])])
  input.value = ''
}
$('exportBtn').onclick = () => void exportVideo()
$<HTMLInputElement>('safe').onchange = (e) => {
  state.safe = (e.target as HTMLInputElement).checked
  render()
}
$('addTitle').onclick = addTitle
$('addCaption').onclick = addCaption
$('pasteBtn').onclick = pasteCaptions
$('fixBtn').onclick = () => void fixCaptions()
// Le bloc n'apparaît que dans un artefact qui accorde la capacité `sample` (jamais en local).
void sampleReady?.then((sample) => {
  if (sample) $('fixBox').hidden = false
})
$('genCaptions').hidden = !__SOUS_TITRES__
if (__SOUS_TITRES__) {
  document.querySelector('.credit p')?.append(' Sous-titres : Whisper (OpenAI), Transformers.js (Hugging Face, Apache 2.0) et ONNX Runtime Web (MIT).')
}
if (__SOUS_TITRES__) $('genCaptions').onclick = () => void generateCaptions()

/** Place la tête de lecture et sélectionne le plan qui s'y trouve, sans la déplacer au début du plan. */
function seekAndSelect(t: number): void {
  seek(t)
  const at = clipAt(state.clips, state.t)
  if (at && at.clip.id !== state.sel) select(at.clip.id, false)
}
function seekFromPointer(e: PointerEvent): void {
  const box = $('frise').getBoundingClientRect()
  seekAndSelect(((e.clientX - box.left) / box.width) * total())
}
/** Voix en cours de glissement : `grab` est l'écart entre le pointeur et son début, en secondes. */
let drag: { sound: MontageSound; x: number; grab: number; moved: boolean } | null = null
const pointerTime = (e: PointerEvent): number => {
  const box = $('frise').getBoundingClientRect()
  return ((e.clientX - box.left) / box.width) * total()
}
$('frise').onpointerdown = (e) => {
  $('frise').setPointerCapture(e.pointerId)
  pause()
  const target = e.target as HTMLElement
  // La frise se redessine pendant ce clic : tout lire sur la cible avant.
  const panel = target.closest('.bar') ? target.closest<HTMLElement>('.lane')?.dataset.panel : undefined
  const soundId = target.closest<HTMLElement>('.sndbar')?.dataset.id
  const sound = state.sounds.find((s) => String(s.id) === soundId)
  // Un clic sur la pellicule revient aux plans ; un clic sur la règle garde la voix sélectionnée.
  if (sound) state.selSound = sound.id
  else if (target.closest('#track')) state.selSound = null
  drag = sound ? { sound, x: e.clientX, grab: pointerTime(e) - sound.start, moved: false } : null
  seekFromPointer(e)
  renderSounds()
  renderFrise()
  // Un clic sur un titre, un sous-titre, un effet ou une voix ouvre l'onglet où on le règle.
  if (panel) showPanel(panel as PanelId)
}
$('frise').onpointerup = $('frise').onpointercancel = () => {
  const moved = drag?.moved
  drag = null
  if (moved) refresh()
}
// La frise suit la largeur de la fenêtre : règle et pellicule se redessinent.
let frieseWidth = 0
new ResizeObserver(() => {
  const width = $('frise').clientWidth
  if (width === frieseWidth) return
  frieseWidth = width
  renderFrise()
}).observe($('frise'))
onFrames(paintStrips)
$('frise').onpointermove = (e) => {
  if (!$('frise').hasPointerCapture(e.pointerId)) return
  if (!drag) return seekFromPointer(e)
  // Quelques pixels de tolérance : un simple clic ne déplace pas la voix.
  if (!drag.moved && Math.abs(e.clientX - drag.x) < 4) return
  if (!drag.moved) checkpoint()
  drag.moved = true
  moveSound(drag.sound, pointerTime(e) - drag.grab)
  renderFrise()
}
addEventListener('keydown', (e) => {
  const target = e.target as HTMLElement
  if (!$('overlay').hidden) return
  // Annuler / rétablir. Dans un champ de texte, Ctrl+Z reste celui du navigateur (frappe en cours).
  if ((e.metaKey || e.ctrlKey) && !e.altKey && !target.closest('textarea,input:not([type=range]):not([type=checkbox])')) {
    const key = e.key.toLowerCase()
    if (key === 'z' || key === 'y') {
      e.preventDefault()
      if (key === 'y' || e.shiftKey) redo()
      else undo()
      return
    }
  }
  // S : couper à la tête de lecture. Suppr : retirer le plan sélectionné. Jamais pendant une saisie.
  if (!e.metaKey && !e.ctrlKey && !e.altKey && !target.closest('input,textarea,select,[contenteditable]')) {
    if (e.code === 'KeyS') {
      e.preventDefault()
      split()
      return
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      removeSelection()
      return
    }
  }
  // Flèches : avance ou recule la tête de lecture de 0,1 s (Maj : 1 s), pour couper à l'image près.
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.metaKey && !e.ctrlKey && !e.altKey && (target === document.body || target.closest('footer'))) {
    e.preventDefault()
    pause()
    seekAndSelect(state.t + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 1 : 0.1))
    return
  }
  if (e.code !== 'Space' || target.closest('input,textarea,select,button')) return
  e.preventDefault()
  if (state.playing) pause()
  else play()
})

// ---------- plans d'exemple ----------

async function sampleClip(label: string, color: string): Promise<MontageClip> {
  const c = h('canvas', { width: 1080, height: 1920 })
  const ctx = c.getContext('2d')!
  ctx.fillStyle = color
  ctx.fillRect(0, 0, 1080, 1920)
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'center'
  ctx.font = '800 110px Archivo, sans-serif'
  ctx.fillText(label, 540, 900)
  ctx.font = '400 52px Archivo, sans-serif'
  ctx.fillText('Importez vos clips', 540, 1000)
  const media = await createImageBitmap(c)
  return { id: nextId++, kind: 'image', name: label, file: new File([], label), media, max: 30, from: 0, to: 3, fit: 'cover', thumb: thumbOf(media, 1080, 1920), shot: shotOf(media, 1080, 1920) }
}

carousel.rebuild()
refresh()
Promise.all([loadMontageFonts().catch((err) => console.error('[montage] polices', err)), document.fonts.load('800 80px Archivo').catch(() => {})]).then(async () => {
  if (!state.sample || state.clips.length) return
  state.clips = [await sampleClip('Exemple 1', '#155e75'), await sampleClip('Exemple 2', '#27343a')]
  state.clips.forEach((clip) => alive.add(clip))
  state.titles = [{ id: nextId++, text: 'Votre titre ici', start: 0.5, end: 4.5, position: 'bas', style: 'etiquette' }]
  state.sel = state.clips[0]!.id
  state.t = 1
  refresh()
})
  .then(() => carousel.invalidate())

// Les packs d'effets se chargent après la page : un pack défaillant n'empêche pas le Studio de démarrer.
void loadPacks(document.baseURI).then(() => {
  carousel.rebuild()
  renderPackInfo()
  renderEffects()
  renderFrise()
})
