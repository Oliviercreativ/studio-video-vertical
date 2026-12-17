/**
 * Export MP4 du montage, entièrement dans le navigateur (Mediabunny + WebCodecs).
 */

import {
  clipDuration,
  exportBitrate,
  MONTAGE_FPS,
  MONTAGE_HEIGHT,
  MONTAGE_WIDTH,
  timelineDuration,
  type CaptionLook,
  type MontageCaption,
  type MontageClip,
  type MontageSound,
  type MontageTitle,
} from './montage'
import type { MontageEffect } from './montageEffects'
import { createRenderer, type Segmenter } from './montageRender'

const SAMPLE_RATE = 48_000

export interface ExportInput extends SoundMix {
  clips: MontageClip[]
  titles: MontageTitle[]
  captions: MontageCaption[]
  captionLook: CaptionLook
  effects: MontageEffect[]
  segmenter: Segmenter | null
  signal: AbortSignal
  onProgress: (ratio: number, label: string) => void
}

export interface ExportResult {
  blob: Blob
  width: number
  height: number
  seconds: number
  warnings: string[]
}

type Mediabunny = typeof import('mediabunny')
type VideoTrack = NonNullable<Awaited<ReturnType<import('mediabunny').Input['getPrimaryVideoTrack']>>>
type AudioTrack = NonNullable<Awaited<ReturnType<import('mediabunny').Input['getPrimaryAudioTrack']>>>

interface Media {
  clip: MontageClip
  video: VideoTrack | null
  audio: AudioTrack | null
  base: number
}

async function openMedia(mb: Mediabunny, clip: MontageClip): Promise<Media> {
  if (clip.kind !== 'video') return { clip, video: null, audio: null, base: 0 }
  const input = new mb.Input({ source: new mb.BlobSource(clip.file), formats: mb.ALL_FORMATS })
  const video = await input.getPrimaryVideoTrack()
  if (!video || !(await video.canDecode())) {
    throw new Error(`${clip.name} : vidéo illisible pour l’export. Convertis ce plan en MP4 (H.264).`)
  }
  const base = Math.max(0, await video.getFirstTimestamp())
  return { clip, video, audio: await input.getPrimaryAudioTrack(), base }
}

/** Ce qui s'entend en plus des plans : les voix ajoutées, et le niveau du son d'origine des vidéos. */
export interface SoundMix {
  sounds: MontageSound[]
  videoVolume: number
}

/** Assemble le son des plans et les sons ajoutés, à leur place sur la ligne de temps. */
async function mixAudio(
  mb: Mediabunny,
  media: Media[],
  seconds: number,
  { sounds, videoVolume }: SoundMix,
  signal: AbortSignal,
  warnings: string[],
  format = { channels: 2, sampleRate: SAMPLE_RATE },
): Promise<AudioBuffer | null> {
  const heard = videoVolume > 0 ? media : media.map((m) => ({ ...m, audio: null }))
  const added = sounds.filter((s) => s.volume > 0 && s.start < seconds)
  if (!heard.some((m) => m.audio) && !added.length) return null
  const context = new OfflineAudioContext(format.channels, Math.ceil(seconds * format.sampleRate), format.sampleRate)
  const connect = (node: AudioBufferSourceNode, volume: number): void => {
    const gain = context.createGain()
    gain.gain.value = volume
    node.connect(gain).connect(context.destination)
  }
  let start = 0
  for (const { clip, audio, base } of heard) {
    if (audio && (await audio.canDecode())) {
      const from = base + clip.from
      // Un seul tampon par plan : pas de micro-coupures entre deux paquets.
      let joined: AudioBuffer | null = null
      for await (const { buffer, timestamp } of new mb.AudioBufferSink(audio).buffers(from, base + clip.to)) {
        signal.throwIfAborted()
        joined ??= context.createBuffer(
          buffer.numberOfChannels,
          Math.ceil(clipDuration(clip) * buffer.sampleRate),
          buffer.sampleRate,
        )
        const at = Math.round((timestamp - from) * joined.sampleRate)
        const skip = Math.max(0, -at)
        const dest = Math.max(0, at)
        const count = Math.min(buffer.length - skip, joined.length - dest)
        if (count <= 0) continue
        for (let ch = 0; ch < joined.numberOfChannels; ch++) {
          const data = buffer.getChannelData(Math.min(ch, buffer.numberOfChannels - 1))
          joined.copyToChannel(data.subarray(skip, skip + count), ch, dest)
        }
      }
      if (joined) {
        const node = context.createBufferSource()
        node.buffer = joined
        connect(node, videoVolume)
        node.start(start)
      }
    } else if (audio) {
      warnings.push(`Le son de ${clip.name} n’a pas pu être lu.`)
    }
    start += clipDuration(clip)
  }
  for (const sound of added) {
    signal.throwIfAborted()
    const node = context.createBufferSource()
    try {
      node.buffer = await context.decodeAudioData(await sound.file.arrayBuffer())
    } catch {
      warnings.push(`Le son de ${sound.name} n’a pas pu être lu.`)
      continue
    }
    connect(node, sound.volume)
    node.start(sound.start, sound.from, sound.to - sound.from)
  }
  return context.startRendering()
}

/** Fréquence attendue par Whisper. */
export const SPEECH_RATE = 16_000

/**
 * Le son du montage, tel qu'il sera entendu, en mono à 16 kHz : c'est ce que la reconnaissance de la parole lit.
 * Renvoie `null` si aucun plan n'a de son.
 */
export async function speechAudio(clips: MontageClip[], mix: SoundMix, signal: AbortSignal): Promise<Float32Array | null> {
  const mb = await import('mediabunny')
  const media: Media[] = []
  for (const clip of clips) media.push(await openMedia(mb, clip))
  const sound = await mixAudio(mb, media, timelineDuration(clips), mix, signal, [], { channels: 1, sampleRate: SPEECH_RATE })
  return sound ? sound.getChannelData(0) : null
}

export async function exportMontage(input: ExportInput): Promise<ExportResult> {
  const { clips, signal, onProgress } = input
  if (typeof VideoEncoder === 'undefined') {
    throw new Error('Ce navigateur ne sait pas créer de vidéo. Utilise Chrome, Edge ou un Safari récent.')
  }
  const mb = await import('mediabunny')
  const warnings: string[] = []
  const seconds = timelineDuration(clips)

  let width = MONTAGE_WIDTH
  let height = MONTAGE_HEIGHT
  const codecs = ['avc', 'vp9', 'av1'] as const
  let videoCodec = await mb.getFirstEncodableVideoCodec([...codecs], { width, height })
  if (!videoCodec) {
    width = 720
    height = 1280
    videoCodec = await mb.getFirstEncodableVideoCodec([...codecs], { width, height })
  }
  if (!videoCodec) throw new Error('Aucun encodeur vidéo disponible dans ce navigateur.')

  const media: Media[] = []
  for (const clip of clips) media.push(await openMedia(mb, clip))

  onProgress(0, 'Préparation du son…')
  const sound = await mixAudio(mb, media, seconds, input, signal, warnings)
  const audioCodec = sound
    ? await mb.getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: SAMPLE_RATE })
    : null
  if (sound && !audioCodec) warnings.push('Ce navigateur ne sait pas encoder le son : la vidéo est muette.')
  if (videoCodec !== 'avc' || audioCodec === 'opus') {
    warnings.push('Format inhabituel : Instagram pourrait refuser la vidéo. Refais l’export avec Chrome.')
  }

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const renderer = createRenderer(canvas, () => input.segmenter)

  const output = new mb.Output({ format: new mb.Mp4OutputFormat(), target: new mb.BufferTarget() })
  const videoOut = new mb.CanvasSource(canvas, { codec: videoCodec, bitrate: exportBitrate(seconds) })
  output.addVideoTrack(videoOut, { frameRate: MONTAGE_FPS })
  const audioOut = audioCodec ? new mb.AudioBufferSource({ codec: audioCodec, bitrate: 128_000 }) : null
  if (audioOut) output.addAudioTrack(audioOut)

  try {
    await output.start()
    let audioError: unknown = null
    const audioDone = audioOut && sound ? audioOut.add(sound).catch((e) => { audioError = e }) : null

    const frames = Math.round(seconds * MONTAGE_FPS)
    let frame = 0
    let start = 0
    for (const { clip, video, base } of media) {
      const end = start + clipDuration(clip)
      const indexes: number[] = []
      while (frame < frames && frame / MONTAGE_FPS < end - 1e-6) indexes.push(frame++)

      const paint = async (source: CanvasImageSource | null, w: number, h: number, i: number) => {
        signal.throwIfAborted()
        renderer.render({
          source,
          sourceWidth: w,
          sourceHeight: h,
          fit: clip.fit,
          t: i / MONTAGE_FPS,
          effects: input.effects,
          titles: input.titles,
          captions: input.captions,
          captionLook: input.captionLook,
        })
        await videoOut.add(i / MONTAGE_FPS, 1 / MONTAGE_FPS)
        if (i % 6 === 0) onProgress(i / frames, `Image ${i + 1} sur ${frames}`)
      }

      if (!video) {
        const image = clip.media as ImageBitmap
        for (const i of indexes) await paint(image, image.width, image.height, i)
      } else {
        const sink = new mb.CanvasSink(video, { poolSize: 2 })
        const offset = base + clip.from - start + 1e-4
        let k = 0
        const times = indexes.map((i) => offset + i / MONTAGE_FPS)
        for await (const wrapped of sink.canvasesAtTimestamps(times)) {
          const picture = wrapped?.canvas ?? null
          await paint(picture, picture?.width ?? 1, picture?.height ?? 1, indexes[k++]!)
        }
      }
      start = end
    }

    await audioDone
    if (audioError) throw audioError
    onProgress(1, 'Finalisation…')
    await output.finalize()
  } catch (error) {
    await output.cancel().catch(() => {})
    throw error
  }

  const buffer = output.target.buffer
  if (!buffer) throw new Error('L’export n’a produit aucune vidéo.')
  return { blob: new Blob([buffer], { type: 'video/mp4' }), width, height, seconds, warnings }
}
