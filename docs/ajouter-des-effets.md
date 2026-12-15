# Ajouter ou mettre à jour des effets

Les effets du Studio vivent dans des **packs** : un fichier JavaScript qui décrit un ou plusieurs effets. Le Studio charge les packs au démarrage (liste dans `effects/packs.json`). Ajouter un effet, ou en corriger un, ne demande donc que de publier **un petit fichier**, sans reconstruire le Studio ni renvoyer les 150 Mo du modèle de sous-titres.

Il y a trois façons de s'en servir :

| Je veux… | Je fais… |
|---|---|
| Ajouter des effets à un Studio déjà publié | Je demande à Claude, avec le skill `studio-effets` (voir plus bas). Il écrit le pack, le teste et publie deux petits fichiers. |
| Ajouter des effets au dépôt | Je dépose `monpack.js` dans `public/effects/`, ou `monpack.ts` dans `src/packs/`, puis `npm run build`. |
| Mettre à jour un pack | Je republie le même fichier avec le même `id` et une `version` plus récente : il remplace l'ancien. |

Dans le Studio, le bloc « Packs d'effets » (sous le carrousel) liste les packs chargés, leur version, et les effets refusés avec la raison.

## Le contrat d'un pack

Un pack est un module JavaScript qui exporte un objet par défaut :

```js
export default {
  api: 1,                        // version du contrat (le Studio refuse un autre numéro avec un message clair)
  id: 'mon-pack',                // minuscules, chiffres, tirets : identifie le pack, et sert à le remplacer
  name: 'Mon pack',              // nom affiché
  version: '1.0.0',
  author: 'Moi',                 // facultatif
  groups: [{ id: 'promos', label: 'Promos' }],   // facultatif : onglets du carrousel
  effects: [
    {
      id: 'flash',               // identifiant local ; l'effet devient « mon-pack:flash »
      label: 'Flash promo',      // nom affiché sur la carte (2 à 3 mots)
      duration: 2.5,             // durée par défaut, entre 0,3 et 30 secondes
      group: 'promos',           // un groupe du pack, ou camera / derriere / texte / reseaux ; sinon, un onglet au nom du pack
      layer: 3,                  // ordre de dessin : 0 caméra, 1 étalonnage/fond, 2 derrière la personne, 3 devant (3 par défaut)
      person: false,             // vrai si l'effet utilise f.behind, f.offFace ou f.head : charge le détourage
      text: { value: '-20 %', hint: 'Le texte affiché' },   // facultatif : champ modifiable (lignes séparées par |)
      draw(f) { /* … */ },       // dessine une image de l'effet
      // camera(lt, d) { return { zoom, headAt, dx } },     // facultatif : pilote le cadrage
      // freeze: true,                                       // facultatif : fige l'image pendant l'effet
    },
  ],
}
```

Un effet invalide (identifiant mal formé, durée absurde, ni `draw` ni `camera`…) est ignoré avec sa raison, sans empêcher les autres de se charger. Un effet qui plante pendant le dessin est désactivé et signalé par un ⚠ sur sa carte : le montage et l'export continuent.

## La fonction `draw(f)`

`draw` est appelée pour **chaque image** de l'aperçu et de l'export, avec un objet `f` :

| Champ | Contenu |
|---|---|
| `f.ctx` | contexte canvas 2D. Il contient déjà l'image du montage (plan et caméra). |
| `f.w`, `f.h` | taille de l'image : 1080 × 1920 à l'export, plus petite dans l'aperçu. **Tout se dessine en proportion de `f.w`** (`const u = f.w / 1080`), jamais en pixels fixes. |
| `f.lt`, `f.d` | secondes écoulées depuis le début de l'effet, et durée de l'effet. |
| `f.text` | le texte saisi par l'utilisateur (ou la valeur par défaut). Plusieurs lignes : `f.kit.splitLines(f.text)`. |
| `f.head` | position estimée de la tête : `{ x, y, w }` en pixels. |
| `f.behind(() => …)` | dessine **derrière** la personne (elle reste devant). Demande `person: true`. |
| `f.offFace(() => …)` | dessine devant, sans jamais couvrir le visage. Demande `person: true`. |
| `f.shots(n)` | `n` images 9:16 des plans du montage (répétées s'il y en a moins ; tuiles de couleur sinon). Pour les effets « tes vidéos ». |
| `f.scratch(w, h)` | contexte de travail vidé à chaque appel (copies, flous). |
| `f.kit` | la boîte à outils ci-dessous. |

Règles à respecter :

1. **Une fonction pure de `f.lt`.** Pas d'état gardé d'une image à l'autre : l'aperçu saute dans le temps. Un cache de canvas par taille est permis.
2. **Zone lisible** : gardez l'essentiel entre 4 % et 86 % de la largeur et entre 14 % et 78 % de la hauteur (le bas est caché par l'interface des réseaux).
3. **Ne jamais cacher le visage** : `f.offFace`, ou une position fixe loin du haut-centre.
4. **Sans danger pour le texte vide ou long** : `f.kit.fitSize` pour faire tenir un texte, valeurs de repli si `splitLines` renvoie peu de lignes.
5. Utilisez `ctx.save()` / `ctx.restore()` autour de vos changements d'état.
6. **Léger** : l'export tourne à 30 images par seconde. Pas d'allocation lourde à chaque image.

## La boîte à outils `f.kit`

| Outil | Rôle |
|---|---|
| `clamp(x, a=0, b=1)` | borne `x` |
| `easeOut(x)`, `easeInOut(x)`, `easeBack(x)` | courbes d'accélération pour `x` entre 0 et 1 (`easeBack` rebondit) |
| `fadeOut(f, t=0.2)` | 1 pendant l'effet, puis 0 sur les `t` dernières secondes |
| `splitLines(text)` | lignes d'un texte (séparées par `|` ou retour à la ligne) |
| `fitSize(ctx, lignes, police, largeurMax, tailleDépart, graisse?)` | taille de police pour que la plus longue ligne tienne |
| `wrapLines(ctx, texte, largeurMax)` | coupe en lignes (police déjà réglée) |
| `box(ctx, x, y, w, h, rayon, couleur)` | rectangle arrondi plein ; `rr(…)` le trace sans le remplir |
| `shadow(ctx, flou, dy?, couleur?)` / `noShadow(ctx)` | ombre portée |
| `place(f, cx, cy, échelle, angle°, opacité, () => …)` | dessine autour d'un point, avec échelle, rotation et opacité |
| `blurred(f, force)` | l'image en cours, floutée (0 à 1) |
| `vignette(f, force)` | assombrit les bords |
| `grade(f, [[mode, couleur, opacité], …], k?)` | étalonnage par modes de fusion |
| `glass(f, flou, l, h, rayon, sombre?)` | panneau de verre centré sur l'origine (avec `place`) |
| `rnd(i, graine)` | nombre « aléatoire » stable entre 0 et 1 |
| `heart`, `handPath`, `arrowPts`, `arrowHead`, `tickMark` | petits tracés (cœur, trait de feutre, flèche, coche) |
| `fonts.bold / marker / serif / ui / mono` | polices du Studio, à mettre telles quelles dans `ctx.font` |
| `colors.cream / ink / yellow / red / green / purple / orange` | couleurs des effets |

Les types exacts sont dans `src/montageEffects.ts` (`FxFrame`, `EffectKit`, `EffectPack`, `PackEffect`).

## Exemple complet

```js
// public/effects/bonjour.js
export default {
  api: 1,
  id: 'bonjour',
  name: 'Bonjour',
  version: '1.0.0',
  effects: [
    {
      id: 'salut',
      label: 'Salut !',
      duration: 2.5,
      text: { value: 'Bonjour !', hint: 'Un mot ou deux' },
      draw(f) {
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
      },
    },
  ],
}
```

La version TypeScript de ce modèle est `src/packs/_exemple.ts` : copiez-la sous un autre nom (sans le `_`) et le build en fait un pack.

## Ajouter un pack

### Dans le dépôt

- En JavaScript : déposez le fichier dans `public/effects/`. Le build le copie et l'ajoute à `effects/packs.json`.
- En TypeScript : écrivez `src/packs/monpack.ts` (il ne peut importer que des **types** du Studio, tout le reste passe par `f.kit`). Le build le compile en un fichier autonome.
- Puis `npm run build` et `npm run serve` pour l'essayer.

Les fichiers de `src/packs/` dont le nom commence par `_` ne sont pas des packs : ce sont des aides ou des exemples.

### Dans un Studio déjà publié (sans rebuild)

1. Écrivez `monpack.js` comme ci-dessus.
2. Publiez-le dans l'artefact sous `effects/monpack.js`, et ajoutez `"monpack.js"` à la liste de `effects/packs.json` (format : `{ "api": 1, "packs": ["commercants.js", "monpack.js"] }`). Deux petits fichiers suffisent : les autres restent en place.
3. Rechargez le Studio : le pack apparaît dans le carrousel et dans « Packs d'effets ».

Le skill `studio-effets` fait tout cela à votre place (voir `skills/studio-effets/SKILL.md`).

## Mettre à jour un effet

Gardez le même `id` de pack, augmentez `version`, republiez le fichier. Le Studio remplace l'ancien pack par le nouveau au chargement. Les effets déjà posés sur la ligne de temps gardent leur identifiant (`pack:effet`) : ne renommez pas un effet si des montages en dépendent.

Si le pack d'un effet n'est pas chargé, l'effet apparaît comme « Effet introuvable » dans la liste et il est ignoré à l'export, sans erreur.

## Sécurité

Un pack est du code qui s'exécute dans le Studio : ne chargez que des packs que vous avez écrits ou relus. Le Studio ne télécharge jamais de pack depuis une autre adresse que la sienne.
