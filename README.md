# Studio vidéo vertical

Un petit banc de montage **vidéo 9:16** qui tourne dans le navigateur, pensé pour des commerçants qui veulent monter leurs Reels, Shorts et TikTok sans logiciel.

- Importez des vidéos et des photos, coupez-les, remettez-les dans l'ordre.
- Ajoutez des titres et **40 effets** : mot géant derrière vous, enseigne LED, ticket de caisse, avant/après, messages reçus, widgets en verre, tier list, etc.
- Ajoutez des **sous-titres** : écrits à la main, répartis depuis un texte collé, ou (en option) reconnus automatiquement par Whisper dans le navigateur, puis corrigés ligne par ligne.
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

## Les sous-titres

Section **Sous-titres** du panneau de droite. Un sous-titre est une courte phrase affichée entre deux instants, avec un style commun à tous (position en haut, au milieu ou en bas ; contour, bandeau ou étiquette). Chacun se corrige : texte, début, fin, suppression. Tout est annulable (Ctrl+Z).

Trois façons d'en créer :

| Façon | Ce qu'il faut | Résultat |
|---|---|---|
| **Ajouter ici** | rien | un sous-titre vide à l'endroit de la tête de lecture |
| **Coller un texte à répartir** | rien | le texte est découpé en phrases courtes, réparties au prorata de leur longueur sur toute la vidéo : il reste à caler les temps |
| **Générer avec l'écoute** | Studio construit avec `--sous-titres` | Whisper « base » écoute le son du montage et date chaque mot : les sous-titres tombent à peu près au bon moment |

L'écoute tourne dans un Worker (la page reste fluide), 100 % sur l'appareil, en français. Comptez environ **45 secondes de calcul par minute de son** et 10 à 20 secondes de chargement du modèle avant de commencer. Elle se trompe sur les noms propres et les mots rares (« Conflans » devient « conflants ») et peut inventer du texte sur de la musique : **relisez toujours**.

C'est une option parce qu'elle alourdit beaucoup le Studio : modèle (79 Mo, emballé en JavaScript, soit environ 104 Mo) et moteur ONNX (27 Mo). Sans l'option, le bouton « Générer avec l'écoute » n'apparaît pas et rien de tout cela n'est embarqué.

## Obtenir le Studio avec un prompt

Deux prompts à coller dans l'onglet **Code** de Claude desktop, selon ce que vous voulez.

### Prompt « installe » : le Studio complet, identique pour tout le monde

Claude récupère ce dépôt, le construit et le publie comme artefact. Le code reste celui du dépôt : vous obtenez les 40 effets testés. Claude vous pose d'abord une question : voulez-vous les **sous-titres automatiques** ? Si oui, le Studio est plus lourd (environ 150 Mo) et plus long à publier, mais il écoute votre voix et propose les sous-titres.

```text
Télécharge le dépôt https://github.com/Oliviercreativ/studio-video-vertical dans un nouveau dossier.
Lis le README. Avant de construire, demande-moi si je veux les sous-titres automatiques (le Studio passe d'environ 17 Mo à environ 150 Mo).
Lance `npm install`, puis `npm run build` (ou `npm run build:sous-titres` si j'ai dit oui).
Publie le contenu du dossier `dist/` comme artefact à plusieurs fichiers (index.html obligatoire), titre « Studio vidéo vertical ». Les gros fichiers se publient en plusieurs envois.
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

Pour ajouter les sous-titres automatiques, remplacez la deuxième commande par `npm run build:sous-titres`. Elle télécharge le modèle Whisper « base » (79 Mo, depuis Hugging Face, une version précise vérifiée par empreinte) dans `.cache/`, puis l'emballe dans `dist/`. La variable `WHISPER_MIRROR` permet de lui indiquer une copie locale du modèle.

Puis ouvrir http://127.0.0.1:8766 dans Chrome. Les autres navigateurs n'ont pas été testés ; l'export utilise WebCodecs.

`npm run typecheck` vérifie les types (mode strict).

## Publier comme artefact Claude

Le contenu de `dist/` (après `npm run build`) peut être publié tel quel comme artefact à plusieurs fichiers. Trois points à connaître :

- Les artefacts ne servent pas les fichiers `.tflite` ni `.onnx` : le modèle de détourage est donc embarqué en base64 dans `src/modelData.ts`, et le modèle Whisper est découpé en modules JavaScript base64 (`dist/whisper-model/`), chargés seulement quand on lance l'écoute. Mesuré dans un artefact : 40 Mo de modèle se chargent en environ 6 secondes et se reconstituent à l'identique.
- Un fichier fait au plus 32 Mo et un envoi au plus 64 Mo : un build avec sous-titres (environ 150 Mo) se publie en plusieurs envois successifs.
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
| `src/montage.ts` | Types et calculs de la ligne de temps, dessin des plans, des titres et des sous-titres |
| `src/captions.ts` | Découpage des mots (ou d'un texte collé) en sous-titres, sans dépendance au navigateur |
| `src/transcribe.ts` | Côté page : lance l'écoute dans un Worker, avec repli dans la page |
| `src/whisperCore.ts`, `src/whisperWorker.ts` | Whisper « base » (Transformers.js) et son Worker : option `--sous-titres` |
| `src/montageEffects.ts` | Catalogue des 40 effets |
| `src/montageRender.ts` | Composition d'une image : détourage, caméra, effets, titres |
| `src/montageExport.ts` | Export MP4 avec Mediabunny (image et son) |
| `src/modelData.ts` | Modèle de détourage embarqué (base64) |
| `public/` | Page HTML, polices, licences : copiés tels quels dans `dist/` |
| `scripts/` | Construction (`build.mjs`), téléchargement et emballage du modèle (`fetch-whisper.mjs`, `pack-whisper.mjs`), serveur de test (`serve.py`) |
| `docs/` | Guide d'installation du skill `effects` |

## Limites connues

- « Pause et flèche » fige l'image au premier instant où elle est affichée : à l'export c'est exact, dans l'aperçu c'est approximatif si vous déplacez la tête de lecture.
- Il n'y a pas de détecteur de visage : la tête est estimée à partir du haut de la silhouette, donc certains placements peuvent être légèrement décalés.
- L'écoute (Whisper) ne parle que français, calcule sur un seul fil (pas d'isolation entre origines dans un artefact) et ne dit pas qui parle. Elle n'existe que dans un Studio construit avec `--sous-titres`.
- Les sous-titres n'ont pas de surlignage mot à mot, et leur style est commun à tous.
- Testé avec Chrome. Pas testé sur Safari ni sur téléphone.
- Les textes par défaut sont en français et parlent de Conflans-Sainte-Honorine : chaque effet permet de les changer.

## Crédits et licences

- Ce code : licence MIT (`LICENSE`).
- Effets : portages d'une sélection du skill [`effects`](https://github.com/Vibha-Ramprakash/claude-video-effects) de Vibha Ramprakash, licence MIT. La mention reste en tête de `src/montageEffects.ts`.
- [Mediabunny](https://github.com/Vanilagy/mediabunny) (MPL-2.0) pour l'encodage MP4, utilisé tel quel comme dépendance.
- Sous-titres automatiques (option) : [Whisper](https://github.com/openai/whisper) d'OpenAI (modèle « base », Apache 2.0 ; code MIT) dans sa version ONNX quantifiée [Xenova/whisper-base](https://huggingface.co/Xenova/whisper-base), [Transformers.js](https://github.com/huggingface/transformers.js) (Apache 2.0) et [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT).
- [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/image_segmenter) et son modèle Selfie Segmenter (Apache 2.0).
- Polices : Archivo Black et Instrument Serif (SIL OFL 1.1), Permanent Marker (Apache 2.0).

Le détail des licences est dans `public/LICENSES.txt` ; un build avec sous-titres y ajoute `scripts/licences-sous-titres.txt`.
