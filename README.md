# Studio vidéo vertical

Un petit banc de montage **vidéo 9:16** qui tourne dans le navigateur, pensé pour des commerçants qui veulent monter leurs Reels, Shorts et TikTok sans logiciel.

- Importez des vidéos et des photos, **divisez-les** à la tête de lecture, retirez des passages, remettez les plans dans l'ordre. Le panneau de droite a quatre onglets : **Général** (plan sélectionné, titres), **Son**, **Effets** et **Sous-titres**, chacun avec un compteur de ce qui est déjà posé.
- Ajoutez des titres et **66 effets**, choisis dans un carrousel d'aperçus animés : mot géant derrière vous, enseigne LED, ticket de caisse, avant/après, messages reçus, widgets en verre, tier list, et des effets pensés pour les commerçants (promo, menu du jour, horaires, avis, carte de fidélité…).
- Ajoutez une **voix** (ou un son) et réglez son volume, ainsi que celui du son d'origine des vidéos.
- Ajoutez des **sous-titres** : écrits à la main, répartis depuis un texte collé, ou (en option) reconnus automatiquement par Whisper dans le navigateur, puis corrigés ligne par ligne.
- Exportez un **MP4 H.264 en 1080×1920, 30 images/s, avec le son** (3 minutes maximum).
- Les fichiers restent sur l'appareil : rien n'est envoyé sur un serveur.

Le projet est publié comme **artefact Claude**, mais ce dépôt contient tout ce qu'il faut pour le reconstruire, le modifier ou l'héberger ailleurs. Il n'y a aucun serveur : c'est une page statique.

## Installer chez vous en un prompt

Il suffit de **Claude desktop** (onglet **Code**). Rien d'autre à installer : ni Node.js, ni ligne de commande. Collez ce prompt :

```text
Installe mon Studio vidéo vertical en suivant ces instructions : https://raw.githubusercontent.com/Oliviercreativ/studio-video-vertical/main/skills/studio-video-vertical/SKILL.md
```

Claude vous pose **une seule question** (voulez-vous les sous-titres automatiques ?), télécharge la dernière version depuis les [versions de ce dépôt](https://github.com/Oliviercreativ/studio-video-vertical/releases), vérifie les empreintes, la publie comme **artefact privé** à votre nom et vous donne le lien. Comptez quelques secondes pour la version légère (environ 16 Mo) et quelques minutes avec les sous-titres automatiques (environ 144 Mo). Vos vidéos ne quittent jamais votre appareil.

À la fin, Claude propose de garder deux **skills** pour plus tard :

| Skill | Ce que vous direz | Ce qu'il fait |
|---|---|---|
| `studio-video-vertical` | « Mets à jour mon Studio vidéo vertical » | Compare votre Studio à la dernière version et n'envoie que ce qui a changé. Garde vos packs d'effets. Permet aussi d'ajouter ou de retirer les sous-titres automatiques. |
| `studio-effets` | « Ajoute un effet promo pour ma boutique » | Écrit un effet sur mesure et le publie en quelques secondes (voir [Packs](#les-packs--ajouter-corriger-mettre-à-jour)). |

Sans le skill installé, le même prompt sert aussi à mettre à jour : Claude retrouve votre artefact par son titre.

## La frise

Sous l'écran, une frise comme dans un logiciel de montage : une **règle des temps** qui s'adapte à la durée, la **pellicule** de chaque plan (des images de la vidéo, à la suite), et quatre pistes nommées, **Voix**, **Titres**, **Sous-titres** et **Effets**, où chaque ajout est une barre placée à son instant. Cliquez ou glissez n'importe où pour placer la tête de lecture ; un clic sur une barre ouvre l'onglet où on la règle.

| Touche | Effet |
|---|---|
| Espace | Lire, pause |
| ← → | Tête de lecture de 0,1 s (Maj : 1 s) |
| S | Diviser à la tête de lecture (le plan, ou la voix sélectionnée) |
| Suppr | Supprimer la voix sélectionnée, sinon le plan sélectionné |
| Ctrl+Z, Ctrl+Maj+Z | Annuler, rétablir |

## Diviser et retirer des passages

1. Placez la tête de lecture (clic sur la frise du bas) là où le passage commence, puis **Diviser** (ou touche **S**). Le plan devient deux plans. Rien ne bouge sur la ligne de temps.
2. Faites de même à la fin du passage à retirer.
3. Cliquez sur le morceau du milieu dans la frise puis **Supprimer** (ou touche **Suppr**).

Le reste se referme tout seul, et les titres, sous-titres et effets suivent le contenu : ceux qui tombaient dans le passage disparaissent, ceux d'après avancent, ceux qui le chevauchent sont raccourcis. Un seul **Annuler** (Ctrl+Z) remet le morceau et tout ce qui allait avec. Les morceaux lisent le même fichier, sans copie. Un morceau ne peut pas faire moins de 0,2 s.

## Voix et son

Enregistrez votre voix avec le dictaphone du téléphone (ou tout autre logiciel), puis ajoutez le fichier : bouton **Voix** sous l'écran, onglet **Son**, ou glisser-déposer. MP3, M4A, WAV et les formats audio courants sont acceptés.

- La voix se pose à la tête de lecture ; glissez sa barre sur la piste **Voix** pour la déplacer.
- Cliquez sur sa barre pour la sélectionner : **Diviser** et **Supprimer** agissent alors sur elle. Un clic sur la pellicule revient aux plans.
- Volume de chaque voix de 0 à 200 % (au-delà de 100 %, le son peut saturer). **Son des vidéos**, de 0 à 100 %, baisse ou coupe le son d'origine sous la voix.
- La voix ne rallonge pas la vidéo : ce qui dépasse la fin est coupé. Elle n'est pas raccourcie quand vous retirez un passage.

La voix de Claude ne peut pas être mise dans la vidéo : un artefact peut faire lire un texte à voix haute, mais ne reçoit jamais le son.

## Les 66 effets

L'onglet **Effets** est un **carrousel** : chaque carte montre l'effet sur l'image où se trouve la tête de lecture, il s'anime au survol, et un toucher l'ajoute au plan. Des onglets et une recherche aident à s'y retrouver. Les effets sont répartis en trois lots :

| Lot | Effets | Où ça vit |
|---|---|---|
| **Les 40 du Studio** | voir le tableau ci-dessous | `src/montageEffects.ts`, toujours présents |
| **Pack « Effets du skill »** (14) | Pile de vidéos, Vidéos en orbite, Carrousel 3D, Éventail de vidéos, Téléphones en éventail, Désinstallation, Cadre de reel, Mur de profil, Dans la grille, Écran partagé, Pastilles cochées, Terrier du lapin, Points lumineux, Silences coupés | `src/packs/skill-effets.ts` |
| **Pack « Commerçants »** (12) | Promo, Nouveau !, Ouvert, Étiquette prix, Menu du jour, Horaires, Avis clients, Adresse, Bientôt ouvert, Offre limitée, Carte fidélité, Coup de cœur | `src/packs/commercants.ts` |

Les 40 effets du Studio :

| Groupe | Effets |
|---|---|
| Caméra et couleurs | Coup de zoom, Travelling lent, Cadre sur le visage, Ambiance cinéma, Noir et blanc, Lumière chaude, Couleurs vives, Avant / après, Zoom sur les chiffres |
| Derrière toi | Mot géant, Mot barré, Projecteur, Compte à rebours, Liste à cocher, Collage rouge, Enseigne LED, Interrupteurs, Mot au crayon, Sélection agrandie, Ticket de caisse, Pluie de touches, Vignettes en arc, Fond lavande, Pages de journal |
| Textes | Titre choc, Ruban adhésif, Tampon, Salle de montage, Une de magazine, Gribouillis feutre, Tâches en cours, Pause et flèche, Bandeau titre, Tier list |
| Réseaux sociaux | Commentaire, Bouton Suivre, Messages reçus, Mur de titres, Widgets en verre, Courbe en verre |

Les effets « derrière toi » découpent la personne avec un modèle de détourage (MediaPipe, dans le navigateur) pour passer le texte **derrière** elle. Les effets du groupe « Tes vidéos » (pile, orbite, carrousel, éventail, téléphones, mur de profil, grille, écran partagé, pastilles) se servent des **plans de votre montage** comme vignettes : avec un seul plan, ils le répètent.

Les effets du skill sont des **portages en canvas** des 51 effets du skill [`effects`](https://github.com/Vibha-Ramprakash/claude-video-effects) (37 intégrés au Studio, les 14 autres dans le pack ; les quatre ambiances de couleur comptent pour un seul). Ils ressemblent aux originaux sans être identiques : durées choisies ici, options du skill (`count`, `speed`, `images`…) non exposées, textes en français. Les effets de commerçants sont écrits pour ce projet.

### Les packs : ajouter, corriger, mettre à jour

Un **pack** est un fichier JavaScript qui déclare des effets ; le Studio le charge au démarrage. Un pack s'ajoute ou se met à jour **sans reconstruire le Studio** : sur un artefact déjà publié, il suffit de republier le fichier du pack et `effects/packs.json` (quelques Ko, contre 150 Mo pour le Studio avec sous-titres). Un pack défaillant (version inconnue, fichier absent, effet qui plante) est isolé : il n'empêche ni le montage ni l'export. Voir [`docs/ajouter-des-effets.md`](docs/ajouter-des-effets.md) pour le contrat complet, et [Ajouter ou mettre à jour des effets](#ajouter-ou-mettre-à-jour-des-effets) plus bas pour le faire écrire par Claude.

## Les sous-titres

Onglet **Sous-titres** du panneau de droite. Un sous-titre est une courte phrase affichée entre deux instants, avec un style commun à tous (position en haut, au milieu ou en bas ; contour, bandeau ou étiquette). Chacun se corrige : texte, début, fin, suppression. Tout est annulable (Ctrl+Z).

Trois façons d'en créer :

| Façon | Ce qu'il faut | Résultat |
|---|---|---|
| **Ajouter ici** | rien | un sous-titre vide à l'endroit de la tête de lecture |
| **Coller un texte à répartir** | rien | le texte est découpé en phrases courtes, réparties au prorata de leur longueur sur toute la vidéo : il reste à caler les temps |
| **Générer avec l'écoute** | Studio construit avec `--sous-titres` | Whisper « base » écoute le son du montage et date chaque mot : les sous-titres tombent à peu près au bon moment |

L'écoute tourne dans un Worker (la page reste fluide), 100 % sur l'appareil, en français. Mesuré dans un artefact publié, pour 13,5 secondes de voix : **111 secondes** au premier essai (modèle chargé à froid), **50 secondes** au second (20 s de chargement et de démarrage, 30 s de calcul). Prévoyez donc 20 à 55 secondes avant que le calcul commence, puis 2 à 4 fois la durée du son. Elle se trompe sur les noms propres et les mots rares (« Conflans » devient « conflants ») et peut inventer du texte sur de la musique : **relisez toujours**.

### Corriger avec Claude (dans un artefact)

Une fois les sous-titres créés, le bloc **Corriger avec Claude** relit leur texte et répare les fautes d'écoute : noms propres (« conflants » devient « Conflans »), accords, ponctuation. Un champ permet d'indiquer les noms à respecter (boutique, quartier, produits). Claude ne peut pas écouter le son dans un artefact : il ne corrige que du **texte**, et c'est Whisper qui date les mots.

- Seul le **texte des sous-titres** est envoyé à Claude, jamais la vidéo ni le son, et les temps ne changent pas. C'est la seule étape où du contenu quitte l'appareil : elle est facultative et l'artefact demande une autorisation la première fois.
- Le bloc n'apparaît que dans un artefact qui accorde la capacité `sample` (jamais en local). Elle doit être déclarée avec `downloads`, **avant** de publier le code qui l'utilise.
- Une réponse inattendue ne change rien. Une correction qui ressemble à une réécriture (longueur très différente) est ignorée : seuls les textes proches de l'original sont remplacés. L'opération s'annule en une fois (Ctrl+Z).

C'est une option parce qu'elle alourdit beaucoup le Studio : modèle (79 Mo, emballé en JavaScript, soit environ 104 Mo) et moteur ONNX (27 Mo). Sans l'option, le bouton « Générer avec l'écoute » n'apparaît pas et rien de tout cela n'est embarqué.

## Autres façons d'obtenir le Studio

### Construire depuis les sources (pour les développeurs)

Si vous préférez construire vous-même (Node.js nécessaire), collez ce prompt dans l'onglet **Code** : Claude récupère ce dépôt, le construit et le publie.

```text
Télécharge le dépôt https://github.com/Oliviercreativ/studio-video-vertical dans un nouveau dossier.
Lis le README. Avant de construire, demande-moi si je veux les sous-titres automatiques (le Studio passe d'environ 17 Mo à environ 150 Mo).
Lance `npm install`, puis `npm run build` (ou `npm run build:sous-titres` si j'ai dit oui).
Publie le contenu du dossier `dist/` comme artefact à plusieurs fichiers (index.html obligatoire), titre « Studio vidéo vertical ». Les gros fichiers se publient en plusieurs envois.
Une fois publié, déclare les capacités `downloads` et `sample` de l'artefact : le téléchargement du MP4 et « Corriger avec Claude » en dépendent.
Ne modifie pas le code. Donne-moi le lien quand c'est prêt.
```

### Prompt « crée-le » : une version simple, construite sous vos yeux

Pour un atelier : Claude écrit un studio de zéro, étape par étape. Le résultat est **plus simple que ce dépôt et différent à chaque fois** (quelques effets, pas les 66). Ce prompt est une démonstration, pas une copie du Studio.

```text
Crée-moi un studio de montage vidéo vertical (9:16) sous forme d'artefact.
Je charge une vidéo, je la découpe, j'ajoute des sous-titres et quelques effets (zoom, texte derrière moi), puis j'exporte un MP4 1080×1920.
Tout reste dans le navigateur, sans envoi de fichier.
Commence simple, montre-moi le résultat, puis on ajoute les effets un par un.
```

Pour passer ensuite de cette version simple aux 66 effets, utilisez le prompt d'installation du début de cette page.

## Publier une version (pour le mainteneur)

`npm run release` construit les deux variantes et écrit dans `release/` : l'archive légère, l'archive avec sous-titres, l'archive des skills, `plan.py`, deux manifestes (liste des fichiers avec empreintes SHA-256 et envois prévus) et `SHA256SUMS`. Joignez tous ces fichiers à une version GitHub : c'est ce que télécharge le skill d'installation.

```bash
npm run release
gh release create v1.3.0 release/* --title "Studio vidéo vertical 1.3.0" --notes "…"
```

Le numéro de version est celui de `package.json` ; la version la plus récente publiée (`releases/latest`) est celle que les installations téléchargent.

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
- La capacité `sample` (`window.claude.use('sample')`) alimente « Corriger avec Claude » : elle ne transporte que du texte. Déclarez `downloads` et `sample` ensemble.
- La page doit rester autorisée à exécuter du WebAssembly (`'wasm-unsafe-eval'`) : `scripts/serve.py` reproduit une politique de sécurité proche pour tester.

## Ajouter ou mettre à jour des effets

Les effets se rangent dans des **packs** : un fichier JavaScript chargé au démarrage. Ajouter un effet, ou en corriger un, ne demande donc que de publier un petit fichier, sans reconstruire le Studio. Le guide complet (contrat d'un pack, boîte à outils, exemple, publication, mise à jour) est dans [`docs/ajouter-des-effets.md`](docs/ajouter-des-effets.md).

Pour le faire écrire par Claude, installez le skill [`studio-effets`](skills/studio-effets/SKILL.md) (copiez le dossier dans `~/.claude/skills/`) : il connaît le contrat, teste l'effet et ne publie que les deux fichiers nécessaires.

Pour un effet livré avec le Studio lui-même (les 40 du tableau « Les 40 effets du Studio »), tout est dans `src/montageEffects.ts` : ajoutez l'identifiant à `BuiltinEffectId`, écrivez une fonction `drawMonEffet(f: FxFrame)` et une entrée dans `CORE`.

### Porter les effets d'un autre skill

Installer un nouveau skill d'effets n'ajoute rien au Studio : un skill comme [`effects`](https://github.com/Vibha-Ramprakash/claude-video-effects) travaille sur un fichier vidéo avec Python, alors que le Studio dessine dans le navigateur. Chaque effet doit être réécrit dans un pack. Avec le skill `studio-effets` installé, demandez à Claude :

```text
Porte les effets du skill <nom> dans mon Studio vidéo vertical. Montre-moi la liste des effets avant d'écrire.
```

Claude lit le skill, vérifie sa licence, vous dit quels effets passent tels quels, lesquels sont adaptés et lesquels sont impossibles, puis écrit un pack et publie deux petits fichiers. Les sons sont retirés, ce qui dépend d'un service en ligne n'est pas porté, et le rendu est proche de l'original, pas identique. Pour que d'autres reçoivent ces effets, il faut une licence qui l'autorise, puis une nouvelle version du dépôt.

## Structure

| Chemin | Rôle |
|---|---|
| `src/main.ts` | Interface : plans, titres, effets, ligne de temps, aperçu, export |
| `src/montage.ts` | Types et calculs de la ligne de temps, dessin des plans, des titres et des sous-titres |
| `src/captions.ts` | Découpage des mots (ou d'un texte collé) en sous-titres, sans dépendance au navigateur |
| `src/filmstrip.ts` | Pellicule de la frise : images décodées par Mediabunny, une fois par fichier, dessinées dans chaque plan |
| `src/captionFix.ts` | « Corriger avec Claude » : demande et lecture de la réponse, avec garde-fous, sans dépendance au navigateur |
| `src/transcribe.ts` | Côté page : lance l'écoute dans un Worker, avec repli dans la page |
| `src/whisperCore.ts`, `src/whisperWorker.ts` | Whisper « base » (Transformers.js) et son Worker : option `--sous-titres` |
| `src/montageEffects.ts` | Les 40 effets du Studio, le registre des packs, la boîte à outils `f.kit` |
| `src/effectCarousel.ts` | Carrousel d'aperçus : onglets, recherche, animation au survol |
| `src/packs.ts` | Chargement des packs d'effets au démarrage (`effects/packs.json`) |
| `src/packs/` | Packs d'effets compilés par le build : `skill-effets.ts`, `commercants.ts`, et `_exemple.ts` comme modèle (les fichiers dont le nom commence par `_` ne sont pas chargés) |
| `skills/studio-video-vertical/` | Skill Claude qui installe et met à jour le Studio (`SKILL.md`, et `plan.py` pour vérifier une version et calculer les envois) |
| `skills/studio-effets/` | Skill Claude qui écrit, teste et publie des packs |
| `src/montageRender.ts` | Composition d'une image : détourage, caméra, effets, titres |
| `src/montageExport.ts` | Export MP4 avec Mediabunny (image et son) |
| `src/sounds.ts` | Voix ajoutées : chargement et écoute dans l'aperçu |
| `src/modelData.ts` | Modèle de détourage embarqué (base64) |
| `public/` | Page HTML, polices, licences : copiés tels quels dans `dist/` |
| `scripts/` | Construction (`build.mjs`), publication d'une version (`release.mjs`), téléchargement et emballage du modèle (`fetch-whisper.mjs`, `pack-whisper.mjs`), serveur de test (`serve.py`) |
| `docs/` | Guide pour ajouter des effets, guide d'installation du skill `effects` |

## Limites connues

- « Pause et flèche » fige l'image au premier instant où elle est affichée : à l'export c'est exact, dans l'aperçu c'est approximatif si vous déplacez la tête de lecture.
- Il n'y a pas de détecteur de visage : la tête est estimée à partir du haut de la silhouette, donc certains placements peuvent être légèrement décalés.
- L'écoute (Whisper) ne parle que français, calcule sur un seul fil (pas d'isolation entre origines dans un artefact) et ne dit pas qui parle. Elle n'existe que dans un Studio construit avec `--sous-titres`.
- Retirer un plan ou un morceau décale les titres, sous-titres et effets ; en revanche, les curseurs Début et Fin d'un plan ne les décalent pas.
- Les sous-titres n'ont pas de surlignage mot à mot, et leur style est commun à tous.
- Les aperçus du carrousel s'animent au survol (souris) ou à la sélection au clavier ; sur téléphone, ils restent figés sur une image.
- Un pack est du code qui s'exécute dans le Studio : ne chargez que des packs que vous avez écrits ou relus.
- Testé avec Chrome. Pas testé sur Safari ni sur téléphone.
- Les textes par défaut sont en français et parlent de Conflans-Sainte-Honorine : chaque effet permet de les changer.

## Crédits et licences

- Ce code : licence MIT (`LICENSE`).
- Effets : portages du skill [`effects`](https://github.com/Vibha-Ramprakash/claude-video-effects) de Vibha Ramprakash, licence MIT (37 effets dans `src/montageEffects.ts`, 14 dans `src/packs/skill-effets.ts`). La mention reste en tête de chacun de ces fichiers.
- [Mediabunny](https://github.com/Vanilagy/mediabunny) (MPL-2.0) pour l'encodage MP4, utilisé tel quel comme dépendance.
- Sous-titres automatiques (option) : [Whisper](https://github.com/openai/whisper) d'OpenAI (modèle « base », Apache 2.0 ; code MIT) dans sa version ONNX quantifiée [Xenova/whisper-base](https://huggingface.co/Xenova/whisper-base), [Transformers.js](https://github.com/huggingface/transformers.js) (Apache 2.0) et [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT).
- [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/image_segmenter) et son modèle Selfie Segmenter (Apache 2.0).
- Polices : Archivo Black et Instrument Serif (SIL OFL 1.1), Permanent Marker (Apache 2.0).

Le détail des licences est dans `public/LICENSES.txt` ; un build avec sous-titres y ajoute `scripts/licences-sous-titres.txt`.
