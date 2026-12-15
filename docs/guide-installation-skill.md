# Ajouter 51 effets vidéo à Claude (skill « effects »)

Ce guide installe le skill **effects** dans l'onglet **Code** de Claude desktop. Ensuite, vous donnez une vidéo à Claude, vous décrivez l'effet voulu, et il vous rend une vidéo montée.

Deux outils vont ensemble :
- **Le Studio vidéo vertical** (ce dépôt) : montage simple dans le navigateur, 66 effets (dont les 51 du skill, portés en canvas), export MP4.
- **Le skill effects** (ce guide) : les 51 effets d'origine, rendus par Claude sur votre ordinateur, avec le suivi du visage d'origine et la datation sur les mots prononcés. Le skill n'est pas copié dans ce dépôt : il vient de son dépôt d'origine, https://github.com/Vibha-Ramprakash/claude-video-effects

## Avant tout : avoir le Studio

Le Studio se récupère en une phrase dans l'onglet **Code**. Collez ce prompt :

```text
Télécharge le dépôt https://github.com/Oliviercreativ/studio-video-vertical dans un nouveau dossier.
Lis le README. Avant de construire, demande-moi si je veux les sous-titres automatiques (le Studio passe d'environ 17 Mo à environ 150 Mo).
Lance `npm install`, puis `npm run build` (ou `npm run build:sous-titres` si j'ai dit oui).
Publie le contenu du dossier `dist/` comme artefact à plusieurs fichiers (index.html obligatoire), titre « Studio vidéo vertical ». Les gros fichiers se publient en plusieurs envois.
Ne modifie pas le code. Donne-moi le lien quand c'est prêt.
```

Claude vous demande d'abord si vous voulez les **sous-titres automatiques** (un Studio plus lourd, qui écoute votre voix). Il faut Node.js sur l'ordinateur ; Claude peut l'installer si vous le lui demandez. Le [README](../README.md#obtenir-le-studio-avec-un-prompt) donne aussi un second prompt, qui construit une version simple de zéro, pour un atelier.

## Ce qu'il faut avant

| | Mac | Windows |
|---|---|---|
| Claude desktop, onglet **Code** | oui | oui |
| ffmpeg | `brew install ffmpeg` | `winget install ffmpeg` |
| Python 3.10 ou plus | `brew install python@3.12` | `winget install Python.Python.3.12` |
| Place disque libre | environ 1,5 Go | environ 1,5 Go |

Si vous n'avez pas Homebrew sur Mac, installez-le d'abord depuis brew.sh. Claude peut aussi lancer ces installations pour vous : demandez-le lui.

## Installer le skill (2 minutes)

1. Ouvrez l'onglet **Code** de Claude desktop, dans n'importe quel dossier de travail.
2. Écrivez à Claude :

   > Installe le skill depuis github.com/Vibha-Ramprakash/claude-video-effects dans ~/.claude/skills/effects

3. Claude télécharge le skill et vous confirme. Fermez puis rouvrez l'onglet Code pour qu'il soit pris en compte.

*Autre méthode :* dans le Terminal (Mac) ou PowerShell (Windows), collez :

```bash
git clone https://github.com/Vibha-Ramprakash/claude-video-effects ~/.claude/skills/effects
```

Sous Windows, remplacez `~/.claude/skills/effects` par `$HOME\.claude\skills\effects`.

## Studio puis skill : monter, puis aller plus loin

Le Studio contient maintenant des portages des **51 effets** du skill (37 intégrés, 14 dans le pack « Effets du skill »). Le skill reste utile quand vous voulez :

- les **effets d'origine**, plus fidèles que les portages canvas (options `count`, `speed`, `images`, `turns`… que le Studio n'expose pas) ;
- **caler un effet sur un mot** prononcé (« quand je dis promotion ») : le skill sait dater les mots ;
- un suivi du visage plus précis (le Studio estime la tête à partir de la silhouette).

Pour enchaîner les deux outils :

1. Dans le **Studio**, coupez, assemblez, ajoutez vos titres et vos effets, puis **exportez en MP4**.
2. Dans l'onglet **Code**, tapez `/effects` et glissez le MP4 exporté dans la conversation.
3. Demandez les effets voulus, avec le moment (« orbit de 3 s à 6 s »).

À savoir :
- **ffmpeg** et **Python 3.10 ou plus** doivent être installés (tableau plus haut) : c'est le skill qui les utilise, le Studio n'en a pas besoin.
- La vidéo est encodée deux fois (Studio, puis skill) : une très légère perte de qualité, invisible sur un Reel.
- Les effets qui utilisent vos propres images (`orbit`, `profile-wall`, `phone-fan`…) demandent un dossier de captures ou de couvertures : donnez-le à Claude en même temps que la vidéo. Dans le Studio, ces effets se servent des plans de votre montage.
- Ne mettez pas deux fois le même effet : si le Studio l'a déjà appliqué, il est dans l'image exportée.

## Première utilisation

1. Dans l'onglet Code, tapez `/effects` et glissez votre vidéo dans la conversation. Une vidéo verticale filmée au téléphone donne le meilleur résultat.
2. Au premier lancement, Claude prépare tout seul ce qu'il lui faut. **Cela prend 1 à 3 minutes, une seule fois.** Ne fermez pas la fenêtre.
3. Dites quel effet vous voulez, par exemple :
   - « Ajoute l'effet orbit sur toute la vidéo. »
   - « Mets le mot PROMO géant derrière moi quand je dis promotion. »
   - « Un compte à rebours 3, 2, 1 au début, puis une ambiance cinéma. »
4. Claude vérifie quelques images, puis vous donne un fichier `nom-de-la-video_effects.mp4`, avec le son d'origine.

**Regardez toujours la vidéo en entier avant de la publier** : Claude propose un brouillon, c'est vous qui validez.

## Les 51 effets

Pour voir la liste complète avec ce que fait chaque effet, demandez : « Montre-moi la liste des effets ». Quelques exemples : `orbit`, `spotlight`, `lean-in`, `backdrop-word`, `timeline`, `checklist`, `led-sign`, `comment-box`, `messages`, `crayon-write`, `the-bill`.

Les effets sont des versions de départ : ils sont jolis et utiles, mais ne remplacent pas un vrai logiciel de montage pour un résultat très précis.

## Si ça bloque

| Message | Que faire |
|---|---|
| `NEED_FFMPEG` | Installer ffmpeg (tableau plus haut), puis redemander l'effet. |
| `NEED_PYTHON` | Installer Python 3.12 (tableau plus haut), puis redemander l'effet. |
| Le skill n'apparaît pas | Fermer et rouvrir l'onglet Code ; vérifier que le dossier est bien `~/.claude/skills/effects` et qu'il contient un fichier `SKILL.md`. |
| L'effet cache le visage | Dire à Claude : « Le texte est sur mon visage, déplace-le plus haut ou raccourcis-le. » |

## Crédits et licence

Skill « effects » par Vibha Ramprakash, licence MIT (© 2026). Le détourage utilise MediaPipe (Apache 2.0) ; les polices sont libres.
