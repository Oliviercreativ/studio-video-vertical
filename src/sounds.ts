/**
 * Voix et sons ajoutés par-dessus le montage : chargement d'un fichier et écoute dans l'aperçu.
 * Le mélange pour l'export est dans montageExport.ts.
 */

import type { MontageSound } from './montage'

const AUDIO_NAME = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac)$/i

export function isSoundFile(file: File): boolean {
  return file.type.startsWith('audio/') || AUDIO_NAME.test(file.name)
}

const until = (el: HTMLMediaElement, event: string): Promise<void> =>
  new Promise((ok, ko) => {
    el.addEventListener(event, () => ok(), { once: true })
    el.addEventListener('error', () => ko(new Error('son illisible par ce navigateur. Convertissez-le en MP3 ou M4A.')), { once: true })
  })

export async function loadSound(file: File, id: number, start: number): Promise<MontageSound> {
  const media = new Audio()
  media.preload = 'auto'
  media.src = URL.createObjectURL(file)
  await until(media, 'loadedmetadata')
  // Certains enregistrements (WebM) n'annoncent leur durée qu'après un saut à la fin.
  if (!Number.isFinite(media.duration)) {
    media.currentTime = 1e7
    await until(media, 'durationchange')
    media.currentTime = 0
  }
  return { id, name: file.name, file, media, max: media.duration, from: 0, to: media.duration, start, volume: 1 }
}

// ---------- écoute dans l'aperçu ----------

let context: AudioContext | null = null
/** `HTMLMediaElement.volume` s'arrête à 100 % : un gain Web Audio permet de monter la voix jusqu'à 200 %. */
const gains = new WeakMap<HTMLMediaElement, GainNode>()

/** À appeler depuis le clic sur « Lire » : Safari n'ouvre le son que pendant un geste de l'utilisateur. */
export function unlockAudio(): void {
  context ??= new AudioContext()
  void context.resume()
}

function setGain(media: HTMLMediaElement, volume: number): void {
  context ??= new AudioContext()
  let gain = gains.get(media)
  if (!gain) {
    gain = context.createGain()
    context.createMediaElementSource(media).connect(gain).connect(context.destination)
    gains.set(media, gain)
  }
  gain.gain.value = volume
}

/** Met chaque son à sa place pendant la lecture : il démarre, suit la tête de lecture et s'arrête à sa fin. */
export function driveSounds(sounds: MontageSound[], t: number): void {
  for (const sound of sounds) {
    const local = t - sound.start
    const { media } = sound
    if (local < 0 || local >= sound.to - sound.from) {
      if (!media.paused) media.pause()
      continue
    }
    setGain(media, sound.volume)
    const target = sound.from + local
    if (media.paused) {
      media.currentTime = target
      media.play().catch(() => {})
    } else if (Math.abs(media.currentTime - target) > 0.3) {
      media.currentTime = target
    }
  }
}

export function pauseSounds(sounds: MontageSound[]): void {
  for (const sound of sounds) sound.media.pause()
}
