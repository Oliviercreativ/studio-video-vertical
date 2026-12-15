# Studio vidéo vertical

Un petit banc de montage **vidéo 9:16** qui tourne dans le navigateur, pensé pour des commerçants qui veulent monter leurs Reels, Shorts et TikTok sans logiciel.

- Importez des vidéos et des photos, coupez-les, remettez-les dans l'ordre.
- Ajoutez des titres et **40 effets** : mot géant derrière vous, enseigne LED, ticket de caisse, avant/après, messages reçus, widgets en verre, tier list, etc.
- Exportez un **MP4 H.264 en 1080×1920, 30 images/s, avec le son** (3 minutes maximum).
- Les fichiers restent sur l'appareil : rien n'est envoyé sur un serveur.

Le projet est publié comme **artefact Claude**, mais ce dépôt contient tout ce qu'il faut pour le reconstruire, le modifier ou l'héberger ailleurs. Il n'y a aucun serveur : c'est une page statique.

## Les 40 effets

| Groupe | Effets |
|---|---|
| Caméra et couleurs | Coup de zoom, Travelling lent, Cadre sur le visage, Ambiance cinéma, Noir et blanc, Lumière chaude, Couleurs vives, Avant / après, Zoom sur les chiffres |
| Derrière toi | Mot géant, Mot barré, Projecteur, Compte à rebours, Liste à cocher, Collage rouge, Enseigne LED, Interrupteurs, Mot au crayon, Sélection agrandie, Ticket de caisse, Pluie de touches, Vignettes en arc, Fond lavande, Pages de journal |
| Textes | Titre choc, Ruban adhésif, Tampon, Salle de montage, Une de magazine, Gribouillis feutre, Tâches en cours, Pause et flèche, Bandeau titre, Tier list |
| Réseaux sociaux | Commentaire, Bouton Suivre, Messages reçus, Mur de titres, Widgets en verre, Courbe en verre |

Les effets « derrière toi » découpent la personne avec un modèle de détourage (MediaPipe, dans le navigateur) pour passer le texte **derrière** elle.

Ce sont des **portages en canvas** de 37 des 51 effets du skill [`effects`](https://github.com/Vibha-Ramprakash/claude-video-effects) (les quatre ambiances de couleur comptent pour un seul). Ils ressemblent aux originaux sans être identiques. Les 14 autres ne sont pas portés : neuf demandent vos propres images (reels, couvertures), cinq sont très particuliers (glitch, tunnel, courbe sonore…).

### Avoir les 51 effets : le Studio, puis le skill

Le Studio ne peut pas charger un skill tout seul : ses effets sont écrits en canvas dans la page. Pour aller au-delà des 40 effets, montez d'abord votre vidéo dans le Studio, exportez le MP4, puis donnez-le au skill `effects` dans Claude Code. Chaque outil fait ce qu'il sait faire de mieux : le Studio pour couper, assembler et titrer, le skill pour les effets restants (`orbit`, `profile-wall`, `phone-fan`…).

Cette seconde étape demande **ffmpeg** et **Python 3.10 ou plus** sur l'ordinateur, et ajoute un deuxième encodage. Tout est expliqué dans le [guide d'installation du skill](docs/guide-installation-skill.md).

## Obtenir le Studio avec un prompt

Deux prompts à coller dans l'onglet **Code** de Claude desktop, selon ce que vous voulez.

### Prompt « installe » : le Studio complet, identique pour tout le monde

Claude récupère ce dépôt, le construit et le publie comme artefact. Le code reste celui du dépôt : vous obtenez les 40 effets testés.

```text
Télécharge le dépôt https://github.com/Oliviercreativ/studio-video-vertical dans un nouveau dossier.
Lis le README, puis lance `npm install` et `npm run build`.
Publie le contenu du dossier `dist/` comme artefact à plusieurs fichiers (index.html obligatoire), titre « Studio vidéo vertical ».
Ne modifie pas le code. Donne-moi le lien quand c'est prêt.
```

Il faut Node.js sur l'ordinateur (Claude peut l'installer si vous le lui demandez) et un Claude qui peut lancer des commandes et publier un artefact, donc l'onglet Code de Claude desktop. Le chat claude.ai simple ne suffit pas.

### Prompt « crée-le » : une version simple, construite sous vos yeux

Pour un atelier : Claude écrit un studio de zéro, étape par étape. Le résultat est **plus simple que ce dépôt et différent à chaque fois** (quelques effets, pas les 40). Ce prompt est une démonstration, pas une copie du Studio.

```text
Crée-moi un studio de montage vidéo vertical (9:16) sous forme d'artefact.
Je charge une vidéo, je la découpe, j'ajoute des sous-titres et quelques effets (zoom, texte derrière moi), puis j'exporte un MP4 1080×1920.
Tout reste dans le navigateur, sans envoi de fichier.
Commence simple, montre-moi le résultat, puis on ajoute les effets un par un.
```

Pour passer ensuite de cette version simple aux 40 effets, utilisez le prompt « installe ».

## Essayer en local

Il faut Node.js (testé avec la version 24) et Python 3 pour le petit serveur de test.

```bash
npm install
npm run build
npm run serve
```

Puis ouvrir http://127.0.0.1:8766 dans Chrome. Les autres navigateurs n'ont pas été testés ; l'export utilise WebCodecs.

`npm run typecheck` vérifie les types (mode strict).

## Publier comme artefact Claude

Le contenu de `dist/` (après `npm run build`) peut être publié tel quel comme artefact à plusieurs fichiers. Trois points à connaître :

- Les artefacts ne servent pas les fichiers `.tflite` : le modèle de détourage est donc embarqué en base64 dans `src/modelData.ts` et chargé à la demande.
- Le bouton « Télécharger le MP4 » passe par la capacité `downloads` de l'artefact (`window.claude.use('downloads')`). Hors artefact, c'est un lien de téléchargement classique.
- La page doit rester autorisée à exécuter du WebAssembly (`'wasm-unsafe-eval'`) : `scripts/serve.py` reproduit une politique de sécurité proche pour tester.

## Ajouter un effet

Tout est dans `src/montageEffects.ts`. L'interface se met à jour toute seule à partir du catalogue.

1. Ajoutez l'identifiant dans le type `EffectId`.
2. Écrivez une fonction `drawMonEffet(f: FxFrame)`. Elle reçoit le contexte canvas, la position de la tête (`f.head`), le temps écoulé (`f.lt`) et la durée (`f.d`). `f.behind(() => …)` dessine derrière la personne, `f.offFace(() => …)` dessine devant sans jamais couvrir le visage.
3. Ajoutez une entrée dans `EFFECTS` : libellé, groupe, couche de dessin, durée, besoin de détourage, texte par défaut.
4. Facultatif : `camera` pour piloter le cadrage (zoom, hauteur de la tête et décalage horizontal `dx`), `freeze: true` pour figer l'image pendant l'effet.

## Structure

| Chemin | Rôle |
|---|---|
| `src/main.ts` | Interface : plans, titres, effets, ligne de temps, aperçu, export |
| `src/montage.ts` | Types et calculs de la ligne de temps, dessin des plans et des titres |
| `src/montageEffects.ts` | Catalogue des 40 effets |
| `src/montageRender.ts` | Composition d'une image : détourage, caméra, effets, titres |
| `src/montageExport.ts` | Export MP4 avec Mediabunny (image et son) |
| `src/modelData.ts` | Modèle de détourage embarqué (base64) |
| `public/` | Page HTML, polices, licences : copiés tels quels dans `dist/` |
| `scripts/` | Construction (`build.mjs`) et serveur de test (`serve.py`) |
| `docs/` | Guide d'installation du skill `effects` |

## Limites connues

- « Pause et flèche » fige l'image au premier instant où elle est affichée : à l'export c'est exact, dans l'aperçu c'est approximatif si vous déplacez la tête de lecture.
- Il n'y a pas de détecteur de visage : la tête est estimée à partir du haut de la silhouette, donc certains placements peuvent être légèrement décalés.
- Testé avec Chrome. Pas testé sur Safari ni sur téléphone.
- Les textes par défaut sont en français et parlent de Conflans-Sainte-Honorine : chaque effet permet de les changer.

## Crédits et licences

- Ce code : licence MIT (`LICENSE`).
- Effets : portages d'une sélection du skill [`effects`](https://github.com/Vibha-Ramprakash/claude-video-effects) de Vibha Ramprakash, licence MIT. La mention reste en tête de `src/montageEffects.ts`.
- [Mediabunny](https://github.com/Vanilagy/mediabunny) (MPL-2.0) pour l'encodage MP4, utilisé tel quel comme dépendance.
- [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/image_segmenter) et son modèle Selfie Segmenter (Apache 2.0).
- Polices : Archivo Black et Instrument Serif (SIL OFL 1.1), Permanent Marker (Apache 2.0).

Le détail des licences est dans `public/LICENSES.txt`.
