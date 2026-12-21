---
name: studio-effets
description: Crée, modifie ou met à jour des effets vidéo pour le « Studio vidéo vertical » (montage 9:16 dans le navigateur) sous forme de packs JavaScript, et les publie sans reconstruire le Studio. À utiliser quand l'utilisateur veut un nouvel effet, un effet sur mesure (promo, nouveauté, horaires, avis…), corriger ou mettre à jour un effet ou un pack du Studio vidéo vertical, ou porter dans le Studio les effets d'un autre skill.
---

# Studio vidéo vertical : ajouter ou mettre à jour des effets

Le Studio charge ses effets depuis des **packs** : un fichier JavaScript par pack, listé dans `effects/packs.json`. Tu écris le pack, tu le testes, tu le publies : **deux petits fichiers**, jamais de reconstruction complète du Studio. Réponds en français et parle simplement : l'utilisateur n'est en général pas technique et ne doit jamais avoir à taper une commande.

## 1. Comprendre ce que veut l'utilisateur

Demande-lui, en une ou deux questions courtes seulement si nécessaire : quel effet (à quoi il ressemble, quand il apparaît), quel texte modifiable, et s'il passe derrière la personne ou devant. Sinon, propose un effet raisonnable et montre-le. Un effet sur mesure vaut mieux qu'un effet générique : reprends le ton et les couleurs de sa boutique s'il les a donnés.

## 2. Trouver où est le Studio

- **Artefact Claude déjà publié** (cas courant) : demande le lien ou le titre « Studio vidéo vertical ». Utilise `list_files` pour voir ses fichiers (`effects/packs.json`, `app.js`…).
- **Dépôt local** (dossier contenant `src/montageEffects.ts` et `src/packs/`) : travaille dedans.

Ne modifie jamais le code du Studio (`app.js`, `src/montage*.ts`, `src/main.ts`). Tout passe par un pack.

## 3. Écrire le pack

Un pack = un module JavaScript, sans dépendance, qui exporte un objet par défaut. Nom de fichier : lettres, chiffres, tirets, points, `.js` (ex. `ma-boutique.js`).

```js
export default {
  api: 1,
  id: 'ma-boutique',            // minuscules/chiffres/tirets ; même id = remplace l'ancienne version
  name: 'Ma boutique',
  version: '1.0.0',
  groups: [{ id: 'promos', label: 'Promos' }],      // facultatif
  effects: [{
    id: 'flash',                // devient « ma-boutique:flash »
    label: 'Flash promo',       // 2 à 3 mots
    duration: 2.5,              // 0,3 à 30 s
    group: 'promos',            // groupe du pack, ou camera / derriere / texte / reseaux
    layer: 3,                   // 0 caméra, 1 étalonnage/fond, 2 derrière la personne, 3 devant (défaut)
    person: false,              // vrai si f.behind / f.offFace / f.head sont utilisés
    text: { value: '-20 %', hint: 'Le texte affiché' },   // facultatif ; lignes séparées par |
    draw(f) { /* voir ci-dessous */ },
    // camera: (lt, d) => ({ zoom: 1.2, headAt: 0.4, dx: 0 }),   // facultatif
    // freeze: true,                                              // facultatif
  }],
}
```

### `draw(f)` : appelée à chaque image (30 par seconde, aperçu et export)

- `f.ctx` : canvas 2D contenant déjà l'image du montage. `f.w`, `f.h` : taille (1080×1920 à l'export, plus petit en aperçu). **Tout en proportion de `f.w`** : `const u = f.w / 1080`, jamais de pixels fixes.
- `f.lt` : secondes depuis le début de l'effet ; `f.d` : sa durée. L'effet est une **fonction pure de `f.lt`** : pas d'état d'une image à l'autre.
- `f.text` : texte saisi (`f.kit.splitLines(f.text)` pour les lignes). `f.head` : `{ x, y, w }` position de la tête.
- `f.behind(() => …)` dessine derrière la personne ; `f.offFace(() => …)` devant sans couvrir le visage. Les deux demandent `person: true`.
- `f.shots(n)` : `n` images 9:16 des plans du montage (pour montrer « ses vidéos »). `f.scratch(w, h)` : contexte de travail.
- `f.kit` : `clamp, easeOut, easeInOut, easeBack, fadeOut(f, t?), splitLines, fitSize(ctx, lignes, police, largeurMax, tailleDépart, graisse?), wrapLines(ctx, texte, largeurMax), box(ctx,x,y,w,h,r,couleur), rr, shadow(ctx, flou, dy?, couleur?), noShadow, place(f, cx, cy, échelle, angle°, opacité, () => …), blurred(f, force), vignette(f, force), grade(f, [[mode, couleur, opacité]], k?), rnd(i, graine), heart, handPath` (flèches, coches et autres formes : à dessiner dans le pack), `fonts.{bold,marker,serif,ui,mono}` (à mettre tels quels dans `ctx.font = \`${taille}px ${kit.fonts.bold}\``), `colors.{cream,ink,yellow,red,green,purple,orange}`.

### Règles de qualité

1. **Zone lisible** : l'essentiel entre 4 % et 86 % de la largeur, 14 % et 78 % de la hauteur (le bas est caché par l'interface des réseaux).
2. **Ne jamais cacher le visage** (`f.offFace`, ou une position fixe loin du haut-centre).
3. **Robuste** : texte vide ou très long, une seule ligne au lieu de trois… Utilise `kit.fitSize`, des valeurs de repli, `ctx.save()` / `ctx.restore()`.
4. **Animé avec soin** : entrée en rebond (`easeBack`), sortie en fondu (`fadeOut`), ombre douce. Textes par défaut en français, réalistes pour sa boutique.
5. **Léger** : pas d'allocation lourde à chaque image ; un cache de canvas par taille est permis.
6. Un effet invalide est ignoré avec sa raison ; un effet qui plante est désactivé (⚠). Le reste continue.

Référence complète : `docs/ajouter-des-effets.md` du dépôt (https://github.com/Oliviercreativ/studio-video-vertical), types dans `src/montageEffects.ts` (`FxFrame`, `EffectKit`, `EffectPack`).

## 4. S'inspirer d'un autre skill ou d'un effet vu ailleurs

L'utilisateur a vu un effet (dans un autre skill, une vidéo, une appli) et veut quelque chose d'approchant dans le Studio. **Ne reprends jamais le code, les images, les textes ni le rendu exact d'un autre projet.** Écris un effet à toi, à partir de ce que l'utilisateur décrit.

1. **Demande ce qu'il veut voir à l'écran** : ce qui bouge, les couleurs, le texte modifiable, la durée. Une description suffit ; un nom d'effet d'un autre projet n'est pas une description.
2. **Ne lis pas le code source de l'autre projet pour le recopier.** Si tu dois le consulter, lis d'abord sa **licence à jour sur le dépôt d'origine** (par exemple `gh api repos/<auteur>/<dépôt>/contents/LICENSE`), jamais celle d'un clone local qui peut être ancien. Une licence qui interdit l'usage commercial, la republication ou l'intégration dans un produit ou un pack interdit aussi de le mettre dans ce dépôt public : n'en reprends rien.
3. **Conçois ton propre dessin** : compositions, courbes, couleurs et noms différents. Pas de portage ligne à ligne, même « adapté ».
4. **Vérifie que le Studio n'a pas déjà un effet de même rôle** : compare avec la liste du `README.md` du dépôt et avec les packs chargés.
5. **Montre avant de publier** : l'aperçu de chaque effet. Sans dépôt local, l'aperçu passe par une publication dans son artefact privé : préviens-le, et retire le pack s'il n'en veut pas.

Pour l'utilisateur seul, publie dans son artefact. Pour tout le monde, le pack va dans `src/packs/` ou `public/effects/` du dépôt ; les autres ne le reçoivent qu'après commit, push et nouvelle version (`npm run release`), avec son accord et s'il a les droits sur le dépôt.

## 5. Tester avant de publier

Tu peux tester sans le dépôt : l'artefact charge ses packs au démarrage.

- **Dépôt local** : place le fichier dans `public/effects/`, `npm run build`, `npm run serve`, ouvre la page (pack à ne pas diffuser : après le build, copie-le dans `dist/effects/` et ajoute-le à `dist/effects/packs.json`, jamais dans `public/`). Vérifie dans le bloc « Packs d'effets » (sous le carrousel) que le pack est listé **sans ligne orange** ; cherche l'effet dans le carrousel ; survole sa carte (l'aperçu s'anime) ; clique pour l'ajouter ; fais défiler la ligne de temps ; essaie avec un texte vide et un texte très long ; si l'effet passe derrière la personne, essaie avec une vidéo où quelqu'un parle.
- **Artefact seul** : publie d'abord dans une copie privée si tu as un doute, puis ouvre-la et fais les mêmes vérifications.

## 6. Publier (artefact Claude)

1. `list_files` sur l'artefact : repère `effects/packs.json` (s'il n'existe pas, le Studio est trop ancien : dis-le, il faut d'abord le mettre à jour depuis le dépôt).
2. Lis le `effects/packs.json` actuel (`read_file`) et ajoute ton fichier à la liste `packs`, sans retirer les autres : `{ "api": 1, "packs": ["commercants.js", "ma-boutique.js"] }`.
3. `publish_files` en mode `patch`, avec `base_version` = la version actuelle, et seulement deux fichiers : `effects/ma-boutique.js` et `effects/packs.json`. Ne renvoie jamais les gros fichiers.
4. Ouvre l'artefact, recharge, contrôle que le pack et son effet apparaissent. Donne le lien à l'utilisateur et rappelle que l'artefact reste privé tant qu'il ne le partage pas lui-même.

**Mettre à jour un pack** : même `id`, `version` plus grande, même nom de fichier, republie. L'ancienne version est remplacée au chargement. Ne renomme pas un effet existant : les montages en cours le référencent par `pack:effet`.

**Retirer un pack** : enlève-le de `effects/packs.json` (et supprime le fichier avec `remove` si l'utilisateur le demande).

## 7. Ce que tu ne fais pas

- Pas de modification du code du Studio, pas de reconstruction complète, pas de renvoi des 150 Mo de modèle.
- Pas de chargement de code depuis une autre adresse : un pack ne contient que du dessin canvas, sans `fetch`, sans `import` externe.
- Pas de marques déposées ni de logos de tiers dans les effets (une carte « avis » reste neutre).
- Tu ne partages pas l'artefact : l'utilisateur le fait lui-même depuis l'interface.
