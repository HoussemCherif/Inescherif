import './style.css';
import './nav';
import './sections';
import { LichenScene } from './scene/LichenScene';
import { renderFallback } from './scene/fallback2d';
import type { TierName } from './scene/quality';

/** Couleurs du fond lues dans les variables CSS : une seule source de vérité pour la page et le canvas. */
function readPalette() {
  const css = getComputedStyle(document.documentElement);
  const get = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return { hi: get('--paper-hi', '#f8faf6'), paper: get('--paper', '#f1f4ef'), deep: get('--paper-deep', '#e2e7df') };
}

const stage = document.getElementById('stage');
const header = document.querySelector<HTMLElement>('.site-header');
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const params = new URLSearchParams(window.location.search);

let scene: LichenScene | null = null;
let disposeFallback: (() => void) | null = null;

function supportsWebGL2(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    const ok = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return ok;
  } catch {
    return false;
  }
}

/** ?tier=high|medium|low impose un niveau de rendu (vérifications, démonstrations). */
function parseTier(value: string | null): TierName | undefined {
  return value === 'high' || value === 'medium' || value === 'low' ? value : undefined;
}

/** Hauteur occupée par la navigation, plus une marge : la sculpture reste en dessous. */
const navInset = () => (header ? header.offsetHeight + 12 : 0);

const hero = document.querySelector<HTMLElement>('.hero');
const overview = document.querySelector<HTMLElement>('[data-overview]');
const overviewVideo = overview?.querySelector('video') ?? null;
let heroVisible = true;

/** Retire l'écran de chargement : la navigation apparaît et la sculpture s'assemble. */
function reveal(): void {
  delete document.documentElement.dataset.loading;
  document.getElementById('loader')?.setAttribute('aria-hidden', 'true');
  // La vidéo ne se télécharge qu'une fois la sculpture affichée : elle ne retarde pas l'ouverture.
  if (overviewVideo && overviewVideo.preload === 'none') overviewVideo.preload = 'metadata';
}

/** La sculpture ne tourne que si le premier écran est visible (batterie, fluidité du défilement). */
function syncScene(): void {
  if (!scene) return;
  if (heroVisible && !document.hidden) scene.start();
  else scene.stop();
}

const heroObserver = new IntersectionObserver(([entry]) => {
  heroVisible = entry.isIntersecting;
  syncScene();
});
if (hero) heroObserver.observe(hero);

/**
 * Vue d'ensemble : la vidéo de fond ne se lit que lorsque la section est à l'écran (batterie),
 * et pas du tout avec le mouvement réduit (la première image reste affichée).
 */
const overviewObserver = new IntersectionObserver(
  ([entry]) => {
    if (!overview) return;
    if (entry.isIntersecting) {
      overview.classList.add('is-visible');
      if (!overviewVideo) return;
      if (overviewVideo.preload !== 'auto') overviewVideo.preload = 'auto';
      if (!motionQuery.matches) overviewVideo.play().catch(() => {});
    } else {
      overviewVideo?.pause();
    }
  },
  { threshold: 0.2 },
);
if (overview) overviewObserver.observe(overview);

function showFallback(): void {
  if (!stage) return;
  scene?.destroy();
  scene = null;
  if (!disposeFallback) disposeFallback = renderFallback(stage, readPalette().paper, navInset);
  document.documentElement.removeAttribute('data-hyphae');
  document.documentElement.dataset.render = 'fallback';
  reveal();
}

function boot(): void {
  if (!stage) {
    reveal();
    return;
  }
  // ?fallback force l'affichage de secours (utile pour le vérifier sans désactiver WebGL).
  if (params.has('fallback') || !supportsWebGL2()) {
    showFallback();
    return;
  }
  try {
    scene = new LichenScene({
      container: stage,
      reducedMotion: motionQuery.matches || params.get('motion') === 'reduced',
      palette: readPalette(),
      onContextLost: showFallback,
      forceTier: parseTier(params.get('tier')),
      startAt: Number(params.get('at')) || 0,
      topInset: navInset,
    });
    document.documentElement.dataset.render = 'webgl';
    document.documentElement.dataset.tier = scene.tier.name;
    syncHyphaeHint();
    syncScene();
    // Révélé après la première image dessinée : l'assemblage démarre pendant que le chargement s'efface.
    requestAnimationFrame(reveal);
  } catch (error) {
    console.warn('Rendu WebGL indisponible, affichage de secours.', error);
    showFallback();
  }
}

/** L'invitation « tirez les hyphes » n'apparaît que si la sculpture est interactive (WebGL, mouvement autorisé). */
function syncHyphaeHint(): void {
  const interactive = !!scene && !motionQuery.matches && params.get('motion') !== 'reduced';
  document.documentElement.toggleAttribute('data-hyphae', interactive);
}

motionQuery.addEventListener('change', (event) => {
  scene?.setReducedMotion(event.matches);
  syncHyphaeHint();
});

document.addEventListener('visibilitychange', syncScene);

// La génération de la sculpture bloque le fil principal un instant :
// on laisse d'abord le navigateur afficher l'écran de chargement.
requestAnimationFrame(() => setTimeout(boot, 0));

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    heroObserver.disconnect();
    overviewObserver.disconnect();
    scene?.destroy();
    disposeFallback?.();
    scene = null;
    disposeFallback = null;
  });
}
