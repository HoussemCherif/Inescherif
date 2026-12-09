# Sculpture de lichen — landing page

Page d'accueil plein écran sur fond noir (projet **Lichexplor**) : une sculpture de lichen générée procéduralement (≈ 60 000 particules sur ordinateur) s'assemble au chargement, flotte, tourne lentement et réagit au curseur. À l'intérieur, un réseau d'hyphes en treillis que l'on peut saisir et tirer : la forme se déforme et garde l'empreinte du geste. En-tête « INES CHERIF » à gauche, navigation numérotée à droite soulignée d'un trait blanc — Accueil, 01 Présentation, 02 Fil d'actualité, 03 Explorations créatives (menu déroulant : Photographies macroscopiques, Carnet de dessins, Expérimentations, Maquettes 3D, Matériaux vivants), 04 Apprentissage et ateliers (en construction), 05 À propos et opportunités, EN/FR — repliée en menu plein écran sous 1280 px, grand titre LICHEXPLOR, texte d'intention en bas à droite. Contact (06) en pied de page.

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
index.html                 Accueil en anglais (langue principale)
fr/index.html              Accueil en français
news/carthage/, fr/actualites/carthage/            Article « Carthage » (EN / FR)
research/3d-models/, fr/recherches/maquettes/      Page « Maquettes 3D » (EN / FR)
research/living-materials/, fr/recherches/materiaux-vivants/  Page « Matériaux vivants » (EN / FR)
explorations/photography/, fr/explorations/photographies/  Collection complète des photographies (EN / FR)
explorations/drawings/, fr/explorations/dessins/   Carnet de dessins complet (EN / FR)
learning-workshops/, fr/apprentissage-ateliers/    « Apprentissage et ateliers » : en construction (EN / FR)
about/, fr/a-propos/       « À propos et opportunités » : portrait, biographie, opportunités (EN / FR)
public/images/og/lichexplor.jpg  Image d'aperçu des liens partagés (1200 × 630, capture de l'accueil avec la sculpture)
public/sitemap.xml, public/robots.txt  Plan du site pour Google (avec les équivalences de langue)
vercel.json                Build Vercel et redirections des anciennes adresses (/actualites/…, /recherches/…) vers /fr/…
src/main.ts                Démarrage : WebGL ou repli, mouvement réduit, visibilité, HMR
src/nav.ts                 Navigation commune (menu plein écran sous 1280 px, menu déroulant « 03 Explorations créatives »)
src/sections.ts            Apparition au défilement, agrandissement des photos
src/article.ts             Script des pages d'article et des sous-rubriques (sans la sculpture 3D)
src/style.css              Mise en page, typographie, survols, responsive
src/scene/generate.ts      Génération procédurale de la sculpture (forme, couleurs, AO)
src/scene/hyphae.ts        Réseau d'hyphes en treillis, liaison des particules, simulation (traction, plasticité)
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
- **Hyphes** (`src/scene/hyphae.ts`) : ~80 nœuds à l'intérieur du corps, en anneaux de 4 décalés de 45° et reliés en triangles (poutre en treillis), plus des filaments libres vers la surface. Dessinées en chapelets de cellules pâles parcourus d'une pulsation, visibles aussi en transparence. Chaque particule suit ses 4 nœuds les plus proches (poids continus, calcul dans le shader). À la souris : survol → l'hyphe s'éclaire et la rotation ralentit ; clic-glisser → on la tire (simulation Verlet + contraintes de longueur), la forme se déforme et en garde l'empreinte (plasticité), puis se reforme très lentement. Au doigt : appui maintenu ~0,25 s sur une hyphe, puis glisser (un glissement rapide fait toujours défiler la page). Désactivé avec le mouvement réduit. Réglages : constantes en tête de `hyphae.ts` et `MAX_PULL` dans `LichenScene.ts`.

## Langues et référencement

- Anglais à la racine (langue principale), français sous `/fr/`. Chaque page a un lien EN / FR dans la navigation et « Version française » / « English version » dans le pied de page ; `lang`, `hreflang`, `canonical` et `og:locale` sont renseignés.
- Titre affiché par Google : « Lichexplor | Inès Cherif » (sous-pages : « Maquettes 3D | Lichexplor | Inès Cherif », etc.), avec `og:site_name` et des données structurées `WebSite` + `Person` sur les deux accueils.
- Accueil : « Living Systems & Bio-Inspired Design / Exploring lichens. Imagining new material possibilities. » suivi du paragraphe « Lichexplor is an independent research and creative platform… » (FR : « Systèmes vivants et design bio-inspiré / Explorer les lichens. Imaginer de nouvelles possibilités matérielles. »).
- Aperçu des liens partagés (LinkedIn, Facebook, messageries) : toutes les pages utilisent `public/images/og/lichexplor.jpg`, capture de l'accueil avec la sculpture. Pour la refaire : capture 1200 × 630 de `/?at=12`, puis remplacer le fichier.

## Performance et accessibilité

- Section « Présentation » (`#presentation`, 01) : vidéo macro d'un lichen en boîte de Petri (`public/media/vue-ensemble.mp4`, reprise de l'ancien site v0) en fond plein écran, muette et en boucle ; textes « Définition » et « Le projet de recherche-création ». Téléchargée après l'affichage de la sculpture, lue seulement quand la section est visible, image fixe avec `prefers-reduced-motion`.
- Section « Fil d'actualité » (`#actualites` / `#news`, 02) : une carte par article (miniature, lieu et date, titre, extrait). Chaque article a sa propre page, dans les deux langues : `news/carthage/` (anglais) et `fr/actualites/carthage/` (français), photos dans `public/images/actualites/carthage/`. La photo de la carte et de la couverture (`carthage-10`) est servie en `srcset` : 1050 px d'origine, puis versions agrandies et renforcées (`-1600`, `-2x`, 2100 px) pour les grands écrans ; la couverture s'agrandit au clic. Pour un nouvel article : créer les deux pages, les ajouter à `build.rollupOptions.input` dans `vite.config.ts`, puis ajouter la carte dans `index.html` et `fr/index.html`.
- Section « Explorations créatives » / « Creative Explorations » (`#explorations-creatives` / `#creative-explorations`, 03), en trois parties :
  - « Photographies macroscopiques » (`#photographies` / `#photography`) : sélection de 5 photos (formes et textures variées), puis « See More » vers la collection complète de 25 photos (`explorations/photography/`, `fr/explorations/photographies/` ; images dans `public/images/macro/`, version `-m` de 900 px pour la grille). Chaque vignette porte le nom donné par Ines. Clic → boîte de dialogue (`<dialog>`) avec flèches, clavier, balayage tactile (`src/sections.ts`).
  - « Carnet de dessins » (`#carnet` / `#drawings`) : sélection de 4 planches sur une rangée de hauteur égale, puis « See More » vers les 12 planches (`explorations/drawings/`, `fr/explorations/dessins/`). Les planches 06, 11 et 12 sont dans leur version d'origine ; 05 et 10 restent inversées.
  - « Expérimentations » (`#experimentations` / `#experiments`) : laboratoire domestique, microscope, liens vers « Maquettes 3D » et « Matériaux vivants ».
- 04 « Apprentissage et ateliers » / « Learning & Workshops » : page « en construction » ; sur l'accueil, une carte y mène.
- 05 « À propos et opportunités » / « About & Opportunities » : page dédiée (portrait agrandissable, biographie, « Opportunités » avec un bouton de contact). Le portrait et la présentation ne sont plus sur l'accueil, qui n'a plus qu'une carte vers cette page.
- Numéros : chaque rubrique est numérotée de 01 à 06 dans la navigation, sur l'accueil et dans le plan du site ; chaque numéro est un lien vers sa section ou sa page.
- Pied de page « Contact » (`#contact`, 06), identique sur toutes les pages (seul endroit où figure Contact) : courriel en grand, bouton LinkedIn bien visible (https://www.linkedin.com/in/ines-cherif-1941b5262ch/), portrait, téléphone, plan du site, mention de droits d'auteur.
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
