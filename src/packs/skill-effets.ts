// Pack « Effets du skill » : les effets du skill « effects » qui n'étaient pas dans le Studio, portés en canvas.
// Le code est réparti en deux fichiers d'aides (_skillA, _skillB) pour rester lisible.
import type { EffectPack } from '../montageEffects'
import { effects as lotA } from './_skillA'
import { effects as lotB } from './_skillB'

const pack: EffectPack = {
  api: 1,
  id: 'skill-effets',
  name: 'Effets du skill',
  version: '1.0.0',
  author: 'Vibha Ramprakash (licence MIT), portage canvas',
  description: 'Les effets du skill « effects » qui montrent tes vidéos, plus quelques effets de cadre.',
  groups: [{ id: 'vos-videos', label: 'Tes vidéos' }],
  effects: [...lotA, ...lotB],
}

export default pack
