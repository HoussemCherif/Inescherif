/**
 * Navigation commune à toutes les pages (anglais et français) : menu plein écran sur petit écran,
 * menu déroulant « 03 Explorations créatives » sur grand écran (le titre mène à la section, la flèche ouvre le menu).
 */

const isFrench = document.documentElement.lang.startsWith('fr');

// Les liens d'attente ne doivent pas faire sauter la page vers le haut.
document.querySelectorAll<HTMLAnchorElement>('a[data-placeholder]').forEach((link) => {
  link.addEventListener('click', (event) => event.preventDefault());
});

/* Menu sur écran étroit : la ligne de rubriques devient un panneau plein écran. */
const menu = document.querySelector<HTMLElement>('[data-menu]');
const menuToggle = document.querySelector<HTMLButtonElement>('[data-menu-toggle]');
const menuLabel = menuToggle?.querySelector('[data-menu-label]') ?? null;
const wideNav = window.matchMedia('(min-width: 1280px)');

function setMenu(open: boolean): void {
  if (!menu || !menuToggle) return;
  menu.classList.toggle('is-open', open);
  menuToggle.setAttribute('aria-expanded', String(open));
  if (menuLabel) menuLabel.textContent = open ? (isFrench ? 'Fermer' : 'Close') : 'Menu';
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
  closeGroups();
});

/* Menus déroulants sur grand écran (dans le panneau plein écran, ils sont toujours ouverts). */
const navGroups = [...document.querySelectorAll<HTMLElement>('[data-nav-group]')];

function setGroup(group: HTMLElement, open: boolean): void {
  group.classList.toggle('is-open', open);
  group.querySelector('[data-nav-group-toggle]')?.setAttribute('aria-expanded', String(open));
}

function closeGroups(except?: HTMLElement): void {
  navGroups.forEach((group) => group !== except && setGroup(group, false));
}

navGroups.forEach((group) => {
  const toggle = group.querySelector<HTMLButtonElement>('[data-nav-group-toggle]');
  toggle?.addEventListener('click', () => {
    if (!wideNav.matches) return;
    closeGroups(group);
    setGroup(group, !group.classList.contains('is-open'));
  });
  group.addEventListener('click', (event) => {
    if ((event.target as Element).closest('a')) setGroup(group, false);
  });
  group.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && group.classList.contains('is-open')) {
      event.stopPropagation();
      setGroup(group, false);
      toggle?.focus();
    }
  });
});

document.addEventListener('click', (event) => {
  navGroups.forEach((group) => !group.contains(event.target as Node) && setGroup(group, false));
});
