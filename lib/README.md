# lib — bibliothèque de rendu « Conseil de vie »

Le code réutilisable qui applique la bible ([`STYLE.md`](../STYLE.md)) à chaque épisode.

```
lib/
├── assets/
│   ├── characters/homme.glb   Marc  (MakeHuman CC0, squelette Quaternius UAL)
│   ├── characters/femme.glb   Julie (idem)
│   ├── characters/leo.glb     Léo, et le guichetier (idem)
│   ├── characters/president.glb  le président, fictif (idem)
│   ├── anims/ual-starter.glb  animations Quaternius UAL (CC0)
│   └── LICENCES.md
├── render/
│   ├── stage.js        renderer, lumière naturelle douce (LIGHTS), profondeur de champ, étalonnage
│   ├── characters.js   CAST, TENUES, GESTES, EXPRESSIONS, loadCharacter(), asseoir(),
│   │                   verifierAssise(), blinkAt()
│   ├── sets.js         décors : jardin, rue, cuisine, buanderie, chambre, bureauDePoste,
│   │                   bureauPresidentiel (buildSet)
│   ├── props.js        accessoires : tondeuse, machineALaver, colis, panierLinge, table, chaise,
│   │                   lit, tableDeNuit, poubelle, boiteAuxLettres, plante, arbre, haie, cloture,
│   │                   touffesHerbe, refrigerateur, fauteuilRoulant, pizza, boitePizza, vapeur,
│   │                   tapisRoulant, tampon, drapeau, bureau, fauteuilBureau, etiquetteTexture
│   ├── textures.js     textures procédurales déterministes (herbe, feuillage, bardage, bois...)
│   ├── camera.js       valeurs de plan (large/moyen/rapproche/gros) et travellings lents
│   ├── subtitles.js    sous-titres un mot à la fois
│   ├── player.html     page qui charge un épisode (utilisée par render.mjs)
│   └── render.mjs      rendu image par image (Playwright)
├── voice/
│   ├── setup.sh        installe Kokoro + voix ff_siwis dans .cache/kokoro (non versionné)
│   └── narration.py    script.json → narration.wav + timeline.json (plans + mots minutés)
└── assemble.sh         images + voix → MP4 1080x1920
```

## Créer un épisode

1. `episodes/<nom>/script.json` : une phrase par plan.

```json
{
  "titre": "La tondeuse",
  "plans": [
    { "texte": "Voici Marc." },
    { "texte": "Marc attend que la pelouse se tonde toute seule.", "apres": 1.0 }
  ]
}
```

Options par plan : `avant` (silence avant, 0,35 s), `apres` (pause après, 0,75 s), `vitesse` (0,86).

2. `episodes/<nom>/scene.js` : la mise en scène, pilotée par le temps.

```js
export const stage = { light: "exterieur" };              // exterieur | interieur | soir

export default async function ({ THREE, stage, characters, props, sets, camera }) {
  const decor = sets.buildSet("jardin");
  stage.scene.add(decor.group);
  const marc = await characters.loadCharacter("marc", { tenue: "gris" });
  stage.scene.add(marc.root);
  const plans = [
    { valeur: "large", cible: [0, 1, 0], azimut: 10, mouvement: "avant", amplitude: 0.5 },
    { valeur: "moyen", cible: [0.3, 0.9, 0.4], azimut: -25, mouvement: "lateral", amplitude: 0.2 },
  ];
  // appelé à chaque image : t = temps global, shot = n° de plan, u = avancement 0..1 dans le plan
  return (t, shot, u, tLocal) => {
    marc.pose({
      clips: [["Idle_Loop", t, 1]],                 // [clip, temps dans le clip, poids] — plusieurs = fondu
      gestes: { mainsAuxHanches: shot === 1 ? 1 : 0, regarderBas: 0.8 },
      expression: "concentre",
      cligne: characters.blinkAt(t),
    });
    camera.placeCamera(stage, plans[shot], u);
  };
}
```

3. Rendu :

```bash
python3 lib/voice/narration.py episodes/<nom>
node lib/render/render.mjs episodes/<nom> --frames 15,90,200   # contrôle rapide de quelques images
node lib/render/render.mjs episodes/<nom>                      # tout
bash lib/assemble.sh episodes/<nom> videos/<nom>.mp4
```

## Bon à savoir

- **Déterminisme :** aucune horloge, tout dépend de `t`. Une image se rend donc à l'identique, seule ou dans la séquence.
- **Marcher d'un point à un autre :** jouez `Walk_Loop` et déplacez `marc.root` vous-même (la translation de la racine du clip est retirée). Comptez environ 1,3 m/s pour la marche et 3 m/s pour le jogging.
- **Posture « debout » :** avec `Idle_Loop`, les jambes sont remises dans la pose de repos du modèle et le buste est redressé, car la posture de garde du clip ne convient pas. Passez `jambes: "clip"` pour garder la posture d'origine.
- **Mains :** les clips serrent les poings ; `mains: 0.65` (valeur par défaut) les ouvre en partie (0 = clip, 1 = main ouverte).
- **Gestes :** ils s'expriment dans le repère du personnage, sont additifs (on peut en combiner plusieurs) et se dosent de 0 à 1. On anime un geste en faisant varier son poids dans le temps.
- **Poser une main sur un point précis (IK) :** `pose({ ik: { r: { cible: [x, y, z], coude: [-0.7, -1, -0.5], poids: 1, poignet: [rx, ry, rz] } } })`. `cible` est le poignet visé (repère monde, ou repère du personnage avec `local: true`), `coude` la direction du coude dans le repère du personnage, `poids` un fondu 0..1 depuis la pose. Exemples : mains sur la main courante du fauteuil (`fauteuil.userData.prise("l", angle)`), boîte tendue au guichet, couvercle soulevé.
- **Assis :** `characters.asseoir(perso, siege)` place le personnage sur un siège qui expose `userData.assise` (le fauteuil roulant), puis `pose({ gestes: { assis: 1 } })`. `characters.verifierAssise(perso, siege)` compte les sommets qui traversent l'assise ou les roues (doit renvoyer 0) ; la planche `episodes/_planche-fauteuil` l'affiche dans la console.
- **Accrocher un objet à une main :** `marc.bonePosition("hand_r")` donne la position de la main à chaque image.
- **Planches de contrôle :** `episodes/_planche-gestes` montre tous les gestes, `episodes/_planche-decors` tous les décors, `episodes/_planche-casting` toute la distribution, `episodes/_planche-fauteuil` Léo dans son fauteuil (`--query who=leo` choisit le personnage de la planche des gestes).
