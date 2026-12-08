/**
 * Sections de contenu : apparition au défilement et agrandissement des photographies.
 * Sans JavaScript, tout reste visible et chaque vignette est une simple image.
 */

const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- Apparition au défilement ---------- */

const revealTargets = document.querySelectorAll<HTMLElement>('[data-reveal]');

if (motionQuery.matches || !('IntersectionObserver' in window)) {
  revealTargets.forEach((el) => el.classList.add('is-visible'));
} else {
  const revealObserver = new IntersectionObserver(
    (entries, observer) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
  );
  revealTargets.forEach((el) => revealObserver.observe(el));
}

/* ---------- Agrandissement (boîte de dialogue native) ---------- */

const dialog = document.querySelector<HTMLDialogElement>('[data-lightbox]');
const allShots = [...document.querySelectorAll<HTMLButtonElement>('[data-shot]')];
/** Les flèches ne parcourent que la galerie de l'image ouverte (photographies ou carnet). */
const galleryOf = (shot: HTMLButtonElement) => {
  const root = shot.closest('[data-gallery]');
  return root ? [...root.querySelectorAll<HTMLButtonElement>('[data-shot]')] : [shot];
};

if (dialog && allShots.length && typeof dialog.showModal === 'function') {
  let shots = allShots;
  const img = dialog.querySelector<HTMLImageElement>('[data-lightbox-img]')!;
  const count = dialog.querySelector<HTMLElement>('[data-lightbox-count]')!;
  const title = dialog.querySelector<HTMLElement>('[data-lightbox-title]')!;
  const prevBtn = dialog.querySelector<HTMLButtonElement>('[data-lightbox-prev]');
  const nextBtn = dialog.querySelector<HTMLButtonElement>('[data-lightbox-next]');
  let index = 0;
  let opener: HTMLButtonElement | null = null;

  const show = (next: number): void => {
    index = (next + shots.length) % shots.length;
    const shot = shots[index];
    const thumb = shot.querySelector('img');
    // La vignette (déjà chargée) s'affiche aussitôt, la grande version la remplace dès qu'elle arrive.
    if (thumb) img.src = thumb.currentSrc || thumb.src;
    img.alt = thumb?.alt ?? '';
    const full = new Image();
    full.decoding = 'async';
    full.onload = () => {
      if (shots[index] === shot) img.src = full.src;
    };
    full.src = shot.dataset.full ?? '';
    // Image seule (portrait, couverture…) : ni flèches ni compteur.
    const single = shots.length < 2;
    prevBtn?.toggleAttribute('hidden', single);
    nextBtn?.toggleAttribute('hidden', single);
    count.textContent = single ? '' : `${String(index + 1).padStart(2, '0')} / ${String(shots.length).padStart(2, '0')}`;
    title.textContent = shot.dataset.title ?? '';
  };

  allShots.forEach((shot) =>
    shot.addEventListener('click', () => {
      opener = shot;
      shots = galleryOf(shot);
      show(shots.indexOf(shot));
      dialog.showModal();
      document.documentElement.dataset.lightboxOpen = '';
    }),
  );

  prevBtn?.addEventListener('click', () => show(index - 1));
  nextBtn?.addEventListener('click', () => show(index + 1));
  dialog.querySelector('[data-lightbox-close]')?.addEventListener('click', () => dialog.close());

  // Clic sur le fond (hors de l'image et des boutons) : fermeture.
  dialog.addEventListener('click', (event) => {
    const target = event.target as Element;
    if (target === dialog || target.classList.contains('lightbox__figure')) dialog.close();
  });

  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') show(index - 1);
    else if (event.key === 'ArrowRight') show(index + 1);
  });

  // Balayage horizontal sur écran tactile.
  let touchX: number | null = null;
  dialog.addEventListener('touchstart', (event) => (touchX = event.touches[0]?.clientX ?? null), { passive: true });
  dialog.addEventListener(
    'touchend',
    (event) => {
      if (touchX === null) return;
      const dx = (event.changedTouches[0]?.clientX ?? touchX) - touchX;
      touchX = null;
      if (Math.abs(dx) > 50) show(index + (dx < 0 ? 1 : -1));
    },
    { passive: true },
  );

  dialog.addEventListener('close', () => {
    delete document.documentElement.dataset.lightboxOpen;
    img.removeAttribute('src');
    opener?.focus({ preventScroll: true });
  });
}

/* ---------- Titres sur deux lignes de même largeur ---------- */

/**
 * Pour chaque titre [data-fit-lines], les lignes plus courtes reçoivent un léger espacement
 * des lettres afin de se terminer au même bord que la plus longue (aucun trou entre les mots).
 */
function fitLines(title: HTMLElement): void {
  const lines = [...title.querySelectorAll<HTMLElement>('.title-line')];
  lines.forEach((line) => (line.style.letterSpacing = ''));
  const widths = lines.map((line) => line.getBoundingClientRect().width);
  const target = Math.max(...widths);
  lines.forEach((line, i) => {
    const chars = (line.textContent ?? '').length;
    if (chars < 2 || target - widths[i] < 1) return;
    const base = parseFloat(getComputedStyle(line).letterSpacing) || 0;
    // L'espacement s'ajoute après chaque lettre, la dernière comprise : on le répartit sur n lettres.
    line.style.letterSpacing = `${base + (target - widths[i]) / chars}px`;
  });
}

const fitTitles = document.querySelectorAll<HTMLElement>('[data-fit-lines]');
if (fitTitles.length) {
  const refit = () => fitTitles.forEach(fitLines);
  refit();
  document.fonts?.ready.then(refit);
  let frame = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(refit);
  });
}
