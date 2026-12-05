# Conseil de vie — bible de la série

Série TikTok verticale. Un narrateur sérieux, pince-sans-rire, donne des « conseils de vie » pendant qu'un humain très ordinaire les illustre au pied de la lettre. L'humour vient de l'écart entre le ton grave de la voix et la banalité (ou l'absurdité) de ce qu'on voit.

Le code qui applique cette bible se trouve dans [`lib/`](lib/README.md). Une vidéo = un dossier `episodes/<nom>/` avec un `script.json` (la voix off) et un `scene.js` (la mise en scène).

Images de référence (rendu test `videos/tests/test-style.mp4`, notées 8/10) :

| Plan large | Plan moyen | Gag |
| --- | --- | --- |
| ![](docs/style/1-plan-large.jpg) | ![](docs/style/2-plan-moyen.jpg) | ![](docs/style/3-plan-moyen-gag.jpg) |

Planches de contrôle : [gestes](docs/style/planche-gestes.jpg), [décors](docs/style/planche-decors.jpg), [distribution](docs/style/planche-casting.jpg), [fauteuil roulant](docs/style/planche-fauteuil.jpg).

---

## 1. Style visuel

**3D semi-réaliste, jamais cartoon.**

| Oui | Non |
| --- | --- |
| Humains aux proportions réelles (≈ 1,65–1,80 m, tête ≈ 1/7,5 du corps) | Grosses têtes, gros yeux, proportions de mascotte |
| Peau lisse et mate, sans texture de pores, teinte unie | Peau brillante, maquillage, rides détaillées |
| Visage simple : yeux adoucis, pas de cils, expression neutre | Expressions exagérées, bouches animées, sourcils géants |
| Cheveux courts en forme simple, couleur unie | Coiffures stylisées, mèches en pics |
| Vêtements unis : t-shirt + jean + baskets | Logos, motifs, imprimés, textes sur les vêtements |
| Décors du quotidien très simples, matériaux crédibles | Décors chargés, couleurs saturées, effets |
| Lumière naturelle douce, ombres douces | Lumière dure, ombres noires, néons |
| Couleurs légèrement désaturées (saturation ≈ 0,84) | Couleurs vives « dessin animé » |
| Petite profondeur de champ (arrière-plan flou en plan moyen et rapproché) | Tout net partout |
| Pas de contour | Contours noirs, cel-shading, style Pixar |

Accessoires : crédibles mais simples (tondeuse, machine à laver, colis, table, lit, fauteuil roulant, boîte à pizza, tapis roulant, drapeaux…), à l'échelle réelle. Les textes visibles (étiquette de colis, panneau) sont du **texte simple**, jamais un logo de marque. Une texture légère seulement quand elle aide à lire la matière : feuillage, pelouse, carton, bois, carrelage.

Étalonnage (appliqué automatiquement par `lib/render/stage.js`) : tone mapping AgX, saturation 0,84, contraste 1,04, très légère chaleur, vignette douce, grain fin.

## 2. Personnages

Ce sont de **vrais modèles humains 3D riggés en glTF**, et non des mannequins procéduraux.

- **Corps :** MakeHuman (base hm08, vêtements et cheveux « system assets »), tous en **CC0**, exportés en GLB par le projet libre *dramatis*.
- **Squelette :** 65 os de la *Universal Animation Library* de Quaternius (**CC0**), avec 59 expressions faciales (blend shapes).
- **Animations :** Quaternius UAL (CC0), à savoir `Idle_Loop`, `Walk_Loop`, `Jog_Fwd_Loop`, `Sprint_Loop`, `Crouch_Fwd_Loop` et `Dance_Loop`. On y ajoute des **gestes additifs** codés dans `lib/render/characters.js` : se pencher, tendre un bras, lever le bras, hausser les épaules, mains aux hanches, regarder en bas ou en haut, tourner la tête, dos rond, pousser, être assis, reculer le buste. Les mains se posent précisément sur un objet par IK à deux os (main courante du fauteuil, boîte, couvercle).

**Pourquoi ce choix :** ce sont les seuls humains riggés réalistes, libres de droits et animables qui étaient téléchargeables depuis l'environnement de rendu. Les autres pistes avaient chacune un défaut :
- Quaternius, Kenney, Poly Pizza, Mixamo et Sketchfab sont bloqués par le réseau ;
- les packs CC0 accessibles via npm sont low-poly ou voxel, donc cartoon ;
- le *Soldier* de three.js est un militaire, et le *Xbot* un mannequin robotique.

Les modèles MakeHuman ont des proportions anatomiques réelles et partagent tous le même squelette, ce qui permet de réutiliser les animations Quaternius sans retargeting.

### Distribution (les mêmes à chaque épisode)

| Nom | Modèle | Taille | Rôle |
| --- | --- | --- | --- |
| **Marc** | `lib/assets/characters/homme.glb` | ≈ 1,75 m | Le héros : l'homme ordinaire qui applique les conseils |
| **Julie** | `lib/assets/characters/femme.glb` (mis à l'échelle × 1,18) | ≈ 1,64 m | Voisine, compagne ou collègue, selon l'épisode |
| **Léo** | `lib/assets/characters/leo.glb` | ≈ 1,63 m | Cheveux roux courts, peau claire, t-shirt uni. Se déplace en **fauteuil roulant** (`props.fauteuilRoulant`, pose `assis`). Calme et neutre |
| **Le président** | `lib/assets/characters/president.glb` (mis à l'échelle × 0,715) | ≈ 1,76 m | Personnage **fictif et générique** : homme corpulent, cheveux gris courts, toujours en tenue `costume` (costume bleu nuit, chemise blanche, cravate, écharpe bleu-blanc-rouge). Aucune ressemblance avec une personne réelle |
| **Le guichetier** | `lib/assets/characters/leo.glb` (même corps de base que Léo) | ≈ 1,63 m | Figurant : crâne rasé, peau mate, chemisette d'uniforme `ciel`. Toujours derrière un comptoir |

**Règle :** un personnage doit être inscrit ici **et** dans `CAST` (`lib/render/characters.js`) avant d'apparaître dans un épisode. La planche [`docs/style/planche-casting.jpg`](docs/style/planche-casting.jpg) (épisode `episodes/_planche-casting`) montre toute la distribution.

**D'un épisode à l'autre, seuls les vêtements changent.** Les tenues sont des couleurs unies, définies dans `TENUES` (`lib/render/characters.js`) : `gris`, `blanc`, `marine`, `vert`, `bordeaux`, `moutarde`, `noir` et `beige`, plus deux tenues de fonction : `ciel` (chemisette d'uniforme) et `costume` (veste, pantalon, chemise en V, cravate et écharpe tricolore peintes sur le vêtement, bras de la veste peints sur le corps). Le t-shirt et le jean sont recolorés en gardant les plis du tissu ; les logos et motifs d'origine sont effacés, et les manches longues de Marc sont transformées en manches courtes.

Règles de jeu :
- On reste neutre, à la limite de l'impassible. Les expressions (`sceptique`, `las`, `concentre`, `satisfait`, `surpris`) restent à peine marquées.
- Les personnages ne parlent jamais, n'ouvrent pas la bouche et ne regardent pas la caméra.
- Le gag passe par la posture et l'action : regarder fixement un objet, attendre, recommencer, abandonner.

## 3. Voix off

- **Un seul narrateur**, aucun dialogue.
- **Ton :** sérieux, posé, pince-sans-rire, comme un documentaire animalier qui commenterait la vie domestique. On décrit et on explique l'action, sans jamais signaler qu'une blague arrive.
- **Débit lent** (vitesse 0,86), avec une **pause après chaque phrase** (0,75 s par défaut) pour laisser respirer le gag visuel.
- **Phrases courtes**, une idée par phrase. Présent de l'indicatif. On préfère « Marc » à « il » en début de plan.
- **Synthèse :** Kokoro-82M (ONNX, Apache-2.0), voix française `ff_siwis`. C'est la meilleure voix française libre accessible ici : une voix neuronale, bien plus naturelle qu'espeak ou MBROLA. C'est une voix féminine, car Kokoro n'a pas de voix française masculine.

Exemples de ton :
> « Voici Marc. »
> « Marc attend que la pelouse se tonde toute seule. »
> « Cela fait maintenant quarante minutes. »
> « Conseil de vie : la pelouse ne se tond pas toute seule. »

## 4. Rythme et découpage

- **Une phrase de voix off = un plan.** Le plan commence 0,35 s avant la phrase et se termine à la fin de la pause qui la suit.
- **Chaque plan contient un gag visuel précis qui illustre exactement ce qui est dit.** Si la phrase dit « attend », on voit quelqu'un attendre, et rien d'autre.
- La caméra est **fixe ou en travelling lent** : avant, arrière ou latéral, avec une amplitude de 0,2 à 0,6 m sur toute la durée du plan. Jamais de mouvement rapide, de zoom brusque ni de caméra à l'épaule.
- On **alterne plan large et plan rapproché** :
  - `large` (28 mm, ≈ 6 m) : présenter le décor, le personnage en pied ;
  - `moyen` (35 mm, ≈ 3,5 m) : l'action et l'objet du gag ;
  - `rapproche` (50 mm, ≈ 2 m) : le détail qui fait rire (un objet, un regard) ;
  - `gros` (70 mm, ≈ 1 m) : rare, pour l'insistance finale.
- **Structure type** (15 à 25 s, 5 à 8 plans) :
  1. plan large d'exposition (« Voici Marc. ») ;
  2. 3 à 6 plans d'action, en alternant moyen et rapproché ;
  3. une chute en une phrase, souvent « Conseil de vie : … », sur un plan fixe.

## 5. Sous-titres

- **Un seul mot à la fois**, jamais de phrase complète en bandeau.
- Gros (132 px, réduit automatiquement pour les mots longs), **au centre bas** de l'image (vers 72 % de la hauteur).
- **Blanc avec contour noir épais** (16 px), police Inter Black, avec une ombre portée légère.
- Synchronisés sur la voix : chaque mot apparaît quand il est prononcé, avec un petit « pop » de 80 ms, et reste affiché au moins 0,16 s.
- La ponctuation finale (`.` `,` `;` `:`) est retirée ; `?` et `!` sont gardés.

## 6. Format technique

- **Vidéo :** 1080 × 1920, 30 i/s, 15 à 25 s, MP4 H.264 (CRF 18, yuv420p) avec audio AAC 192 kb/s 48 kHz, volume normalisé à −16 LUFS.
- **Rendu :** image par image avec Playwright (Chromium headless, WebGL), sans horloge temps réel, donc déterministe. Chaque image est calculée à partir de son temps `t`.
- **Assemblage :** ffmpeg (`lib/assemble.sh`).
- **Temps de calcul :** de 1,6 à 3 s par image dans le conteneur (rendu logiciel SwiftShader) selon le décor, soit 20 à 40 min pour 25 s de vidéo.
- **Contrôle d'identité :** au chargement, chaque personnage reçoit une empreinte (modèle, échelle, peau, cheveux, tenue, géométrie) affichée par `render.mjs` (`SIGNATURE marc tenue=gris …`). Un même personnage dans la même tenue doit avoir la même empreinte dans toutes les scènes.

Pipeline :

```bash
bash lib/voice/setup.sh                              # une fois : Kokoro + voix ff_siwis
python3 lib/voice/narration.py episodes/<nom>        # voix off + minutage mot à mot
node lib/render/render.mjs episodes/<nom>            # images (Playwright)
bash lib/assemble.sh episodes/<nom> videos/<nom>.mp4 # MP4 final
```

## 7. Check-list avant publication

- [ ] Pas un seul élément cartoon : ni gros yeux, ni contour, ni couleur saturée.
- [ ] Marc ou Julie, reconnaissables, dans une tenue unie.
- [ ] Une phrase par plan, et un gag qui illustre exactement la phrase.
- [ ] Alternance de plans larges et rapprochés, caméra calme.
- [ ] Sous-titres un mot à la fois, lisibles, synchronisés.
- [ ] Entre 15 et 25 s, 1080 × 1920, 30 i/s.
- [ ] Trois images clés vérifiées et notées au moins 8/10 sur ce style.
