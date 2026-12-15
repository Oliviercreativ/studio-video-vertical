# Ajouter 51 effets vidéo à Claude (skill « effects »)

Ce guide installe le skill **effects** dans l'onglet **Code** de Claude desktop. Ensuite, vous donnez une vidéo à Claude, vous décrivez l'effet voulu, et il vous rend une vidéo montée.

Deux outils vont ensemble :
- **Le Studio vidéo vertical** (ce dépôt) : montage simple dans le navigateur, 30 effets, export MP4.
- **Le skill effects** (ce guide) : les 51 effets d'origine, rendus par Claude sur votre ordinateur. Le skill n'est pas copié dans ce dépôt : il vient de son dépôt d'origine, https://github.com/Vibha-Ramprakash/claude-video-effects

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
