/**
 * Navigation commune à toutes les pages : menu plein écran sur petit écran,
 * menu déroulant « Recherches » sur grand écran, liens d'attente inactifs.
 */

// Les liens d'attente ne doivent pas faire sauter la page vers le haut.
document.querySelectorAll<HTMLAnchorElement>('a[data-placeholder]').forEach((link) => {
  link.addEventListener('click', (event) => event.preventDefault());
});

/* Menu sur écran étroit : la ligne de rubriques devient un panneau plein écran. */
const menu = document.querySelector<HTMLElement>('[data-menu]');
const menuToggle = document.querySelector<HTMLButtonElement>('[data-menu-toggle]');
const menuLabel = menuToggle?.querySelector('[data-menu-label]') ?? null;
const wideNav = window.matchMedia('(min-width: 900px)');

function setMenu(open: boolean): void {
  if (!menu || !menuToggle) return;
  menu.classList.toggle('is-open', open);
  menuToggle.setAttribute('aria-expanded', String(open));
  if (menuLabel) menuLabel.textContent = open ? 'Fermer' : 'Menu';
  if (open) document.documentElement.dataset.menuOpen = '';
  else delete document.documentElement.dataset.menuOpen;
}

menuToggle?.addEventListener('click', () => setMenu(menuToggle.getAttribute('aria-expanded') !== 'true'));
menu?.addEventListener('click', (event) => {
  if ((event.target as Element).closest('a')) setMenu(false);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menuToggle?.getAttribute('aria-expanded') === 'true') {
    setMenu(false);
    menuToggle.focus();
  }
});
wideNav.addEventListener('change', (event) => {
  if (event.matches) setMenu(false);
  setGroup(false);
});

/* « Recherches » : menu déroulant sur grand écran (dans le panneau plein écran, il est toujours ouvert). */
const navGroup = document.querySelector<HTMLElement>('[data-nav-group]');
const navGroupToggle = navGroup?.querySelector<HTMLButtonElement>('[data-nav-group-toggle]') ?? null;

function setGroup(open: boolean): void {
  if (!navGroup || !navGroupToggle) return;
  navGroup.classList.toggle('is-open', open);
  navGroupToggle.setAttribute('aria-expanded', String(open));
}

navGroupToggle?.addEventListener('click', () => {
  if (wideNav.matches) setGroup(!navGroup?.classList.contains('is-open'));
});
navGroup?.addEventListener('click', (event) => {
  if ((event.target as Element).closest('a')) setGroup(false);
});
document.addEventListener('click', (event) => {
  if (navGroup && !navGroup.contains(event.target as Node)) setGroup(false);
});
navGroup?.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && navGroup.classList.contains('is-open')) {
    event.stopPropagation();
    setGroup(false);
    navGroupToggle?.focus();
  }
});
