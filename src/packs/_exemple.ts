// Les fichiers dont le nom commence par « _ » ne sont pas des packs : ils servent d'aides ou d'exemples.
// Copiez ce fichier sous un autre nom (sans « _ ») pour créer votre pack : voir docs/ajouter-des-effets.md.
import type { EffectPack, FxFrame } from '../montageEffects'

function drawBonjour(f: FxFrame): void {
  const { ctx, w, h, kit } = f
  const k = kit.easeBack(f.lt / 0.4) * kit.fadeOut(f)
  const size = kit.fitSize(ctx, [f.text], kit.fonts.bold, w * 0.8, w * 0.2)
  kit.place(f, w / 2, h * 0.2, k, -4, k, () => {
    ctx.font = `${size}px ${kit.fonts.bold}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    kit.shadow(ctx, w * 0.01, w * 0.005)
    ctx.fillStyle = kit.colors.cream
    ctx.fillText(f.text, 0, 0)
  })
}

const pack: EffectPack = {
  api: 1,
  id: 'exemple',
  name: 'Exemple',
  version: '1.0.0',
  effects: [
    {
      id: 'bonjour',
      label: 'Bonjour',
      duration: 2.5,
      text: { value: 'Bonjour !', hint: 'Un mot ou deux' },
      draw: drawBonjour,
    },
  ],
}

export default pack
