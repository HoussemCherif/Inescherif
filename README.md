# Sculpture de lichen — landing page

Page d'accueil plein écran sur fond noir (projet **Lichexplor**) : une sculpture de lichen générée procéduralement (≈ 60 000 particules sur ordinateur) s'assemble au chargement, flotte, tourne lentement et réagit au curseur. En-tête « INES CHERIF » à gauche, navigation à droite soulignée d'un trait blanc — Accueil, Présentation, Fil d'actualité, Recherches (menu déroulant : Photographies macroscopiques, Carnet de dessins, Maquettes 3D, Matériaux vivants), À propos, Contact — repliée en menu plein écran sous 900 px, grand titre LICHEXPLOR, texte d'intention en bas à droite.

Stack : **Vite 7 + TypeScript + Three.js (r180)**, sans framework. Aucune image ni modèle 3D externe : tout est calculé dans le navigateur.

## Lancer le projet

Prérequis : Node.js **20.19+** ou **22.12+**.

```bash
npm install
npm run dev          # http://localhost:5173
```

Autres commandes :

| Commande | Effet |
| --- | --- |
| `npm run typecheck` | Vérification TypeScript stricte |
| `npm run build` | Typecheck + build de production dans `dist/` (chemins relatifs, déployable n'importe où) |
| `npm run preview` | Sert `dist/` sur http://localhost:4173 |
| `npm run build:single` | Build + version **monofichier** dans `dist-single/index.html` (s'ouvre directement dans le navigateur) et `dist-single/fragment.html` (sans `<html>/<head>/<body>`, à intégrer dans une page hôte) |

## Déploiement

Le site est hébergé sur **Vercel** (projet `inescherif`) et publié sur https://inescherif.vercel.app.

- Chaque `git push` sur la branche `main` du dépôt GitHub `HoussemCherif/Inescherif` redéploie le site automatiquement (Vercel lance `npm run build` et publie `dist/`).
- Déploiement manuel depuis ce dossier : `npx vercel deploy --prod`.
- Le domaine `inescherif.ca` est rattaché à un autre projet Vercel (`v0-vacant-spaces-website`, dépôt `HoussemCherif/v0-ee-ee-website`). Pour le rendre à ce site, rattachez `inescherif.ca` et `www.inescherif.ca` au projet `inescherif` dans Vercel, puis mettez à jour le CNAME `www` chez Hostinger avec la valeur que Vercel recommande pour ce projet.

## Paramètres de vérification (URL)

| Paramètre | Effet |
| --- | --- |
| `?tier=high` / `medium` / `low` | Impose un niveau de rendu au lieu de la détection automatique |
| `?fallback` | Affiche le repli sans WebGL (image fixe en Canvas 2D) |
| `?motion=reduced` | Simule `prefers-reduced-motion` |
| `?at=12` | Démarre l'horloge à 12 s (captures reproductibles, saute l'assemblage) |

## Structure

```
index.html                 Structure de la page, navigation, liens d'attente
src/main.ts                Démarrage : WebGL ou repli, mouvement réduit, visibilité, HMR
src/nav.ts                 Navigation commune (menu plein écran, menu déroulant « Recherches »)
src/sections.ts            Apparition au défilement, agrandissement des photos
src/article.ts             Script des pages d'article et des sous-rubriques (sans la sculpture 3D)
recherches/maquettes/      Page « Maquettes 3D » (Prototype 01, Prototype 02)
recherches/materiaux-vivants/  Page « Matériaux vivants » (Essai de culture 01, échantillon 01, MR01 – MR04)
src/style.css              Mise en page, typographie, survols, responsive
src/scene/generate.ts      Génération procédurale de la sculpture (forme, couleurs, AO)
src/scene/shaders.ts       Shaders GLSL : sphères-imposteurs, assemblage, frémissement, curseur, fond
src/scene/LichenScene.ts   Rendu Three.js : caméra, rotation, flottement, souris, redimensionnement, nettoyage
src/scene/quality.ts       Niveaux de rendu et ajustement dynamique de la densité
src/scene/fallback2d.ts    Repli Canvas 2D si WebGL 2 est indisponible
src/scene/noise.ts         PRNG à graine + bruit simplex 3D
scripts/inline-build.mjs   Production de la version monofichier
```

## Comment la sculpture est construite

- **Forme** : une colonne vertébrale courbe (spline) au profil d'épaisseur variable, déformée par un bruit fractal → croissant asymétrique, bras gauche fin, masse droite plus volumineuse, comme la référence.
- **Surface** : ~290 lobes foliacés (disques ondulés aux bords frisés, liserés clairs ou ocre), ~70 petites cupules tubulaires, 5 grandes apothécies olive en coupe, et un cœur brun visible dans les interstices.
- **Rendu** : un seul objet `THREE.Points` ; chaque particule est dessinée comme une petite sphère éclairée dans le fragment shader. Pas de milliers d'objets Three.js.
- **Animation (GPU)** : assemblage d'entrée en spirale avec délais échelonnés (le cœur d'abord, les bords ensuite), frémissement des bords de lobes, respiration, légère variation de luminosité, soulèvement de la matière sous le curseur.
- **Animation (CPU)** : rotation continue (plus lente quand la grande face est visible), oscillations sur deux autres axes, flottement par sinusoïdes incommensurables, orientation amortie vers le curseur, ombre diffuse qui suit la hauteur et la largeur projetée.
- **Profondeur** : brume qui fond les particules lointaines dans le fond réel, profondeur de champ légère (niveau haut uniquement).

## Performance et accessibilité

- Section « Présentation » (`#presentation`, 01) : vidéo macro d'un lichen en boîte de Petri (`public/media/vue-ensemble.mp4`, reprise de l'ancien site v0) en fond plein écran, muette et en boucle ; textes « Définition » et « Le projet de recherche-création ». Téléchargée après l'affichage de la sculpture, lue seulement quand la section est visible, image fixe avec `prefers-reduced-motion`.
- Section « Fil d'actualité » (`#actualites`, 02) : une carte par article (miniature, lieu et date, titre, extrait, « Lire l'article »). Chaque article a sa propre page : `actualites/carthage/index.html` (« Carthage appartient aussi aux lichens », photos dans `public/images/actualites/carthage/`, script `src/article.ts`, mention de droits en fin d'article). Pour un nouvel article : créer `actualites/<nom>/index.html`, l'ajouter à `build.rollupOptions.input` dans `vite.config.ts`, puis ajouter sa carte dans `index.html`.
- Section « Photographies macroscopiques » (`#photographies`, 03) : 25 macro-photographies (`public/images/macro/`, version `-m` de 900 px pour la grille, pleine taille pour l'agrandissement), dont « Visage Parmelia sulcata » (en largeur) et « Tentacules du désir » au milieu. Chaque vignette porte le nom donné par Ines (repris dans l'agrandissement) ; clic → boîte de dialogue native (`<dialog>`) avec flèches, clavier (← → Échap) et balayage tactile (`src/sections.ts`). Mention de droits sous la grille.
- Section « Carnet de dessins » (`#carnet`, 04), sur fond noir, texte « Dessins réalisés au crayon, puis retravaillés numériquement. » : 12 planches en colonnes (4 / 3 / 2 selon l'écran) aux proportions d'origine (`public/images/carnet/`). Les dessins sur papier blanc (planches 05, 06, 10, 11, 12) sont inversés : trait clair sur fond noir (luminosité inversée en gardant la teinte) ; les dessins bruns et sur papier ocre restent tels quels. Clic → agrandissement ; les flèches parcourent seulement le carnet.
- Section « Expérimentations » (`#experimentations`, 05) : texte sur le laboratoire domestique ; photo du microscope numérique (1500 × 2000, reflet retiré du portrait) à gauche et, à droite, deux rectangles noirs cliquables « Maquettes 3D » (`#maquettes`) et « Matériaux vivants » (`#materiaux`) vers leurs pages. Les matériaux (échantillon 01, MR01 – MR04) sont sur la page Matériaux vivants.
- Section « À propos » (`#a-propos`, 06), sur fond vert lichen (#62683b, relevé sur le tronc de la photo) : portrait (`public/images/ines-cherif-portrait.jpg`) et biographie ; marge réduite avant le pied de page.
- Pied de page « Contact » (`#contact`, 07), identique sur toutes les pages : courriel en grand, portrait, téléphone, LinkedIn, plan du site, mention de droits d'auteur.
- Écran de chargement (styles en ligne dans `index.html`) affiché dès le premier rendu, pendant le téléchargement du script et le calcul de la sculpture ; retiré par `reveal()` dans `src/main.ts` à la première image, la navigation apparaît alors avec l'assemblage.
- Niveau choisi selon l'appareil (cœurs, mémoire, écran tactile, `saveData`, GPU logiciel) : 60 000 / 28 000 / 13 000 particules.
- Ajustement dynamique : si le rendu passe sous ~44 images/s, la résolution puis la densité baissent (particules mélangées à la génération : la forme s'éclaircit uniformément, sans trou). Pas d'oscillation : une densité qui a posé problème n'est jamais retentée.
- Pas de saut d'animation après un onglet en arrière-plan ; boucle arrêtée quand la page est masquée.
- `prefers-reduced-motion` : image fixe de la sculpture assemblée, navigation sans animation (changement pris en compte à chaud).
- Sans WebGL 2 ou en cas de perte de contexte : repli Canvas 2D.
- Redimensionnement géré par `ResizeObserver` ; `destroy()` libère géométries, matériaux, rendu et écouteurs (utilisé par le HMR de Vite).
- Canvas annoncé comme image (`role="img"` + description), titre `h1` masqué visuellement, focus clavier visible.

## Personnaliser

- **Liens** : dans `index.html`, tous les liens portent `data-placeholder` (destination à définir). Remplacez `href`, puis retirez l'attribut `data-placeholder` pour réactiver la navigation normale.
- **Couleurs du fond** : variables `--paper-hi`, `--paper`, `--paper-deep` dans `src/style.css` (lues aussi par le canvas).
- **Couleurs du lichen** : objet `PAL` dans `src/scene/generate.ts`.
- **Silhouette** : tableaux `SPINE`, `PROFILE_T`, `PROFILE_R` et la graine `seed` de `generateLichen()`.
- **Vitesses** : `SPIN_SPEED`, `INTRO_DURATION` et le flottement dans `src/scene/LichenScene.ts`.
- **Densités par niveau** : `TIERS` dans `src/scene/quality.ts`.

## Crédits

- [three.js](https://threejs.org) — MIT
- Icônes réseaux sociaux : [Tabler Icons](https://tabler.io/icons) — MIT (marques appartenant à leurs propriétaires respectifs)
- Police [Jost](https://fonts.google.com/specimen/Jost) — SIL Open Font License, chargée depuis Google Fonts
