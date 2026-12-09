import { defineConfig } from 'vite';

export default defineConfig({
  // Chemins relatifs : le dossier dist/ fonctionne à la racine d'un domaine comme dans un sous-dossier.
  base: './',
  // allowedHosts : accepte les tunnels rapides Cloudflare (cloudflared tunnel --url …).
  server: { host: true, port: 5173, allowedHosts: ['.trycloudflare.com'] },
  preview: { host: true, port: 4173, allowedHosts: ['.trycloudflare.com'] },
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900,
    // Site à plusieurs pages, en anglais (racine) et en français (/fr/) : accueil, articles, collections et rubriques.
    rollupOptions: {
      input: {
        main: 'index.html',
        carthage: 'news/carthage/index.html',
        models: 'research/3d-models/index.html',
        materials: 'research/living-materials/index.html',
        photography: 'explorations/photography/index.html',
        drawings: 'explorations/drawings/index.html',
        learning: 'learning-workshops/index.html',
        about: 'about/index.html',
        fr: 'fr/index.html',
        frCarthage: 'fr/actualites/carthage/index.html',
        frMaquettes: 'fr/recherches/maquettes/index.html',
        frMateriaux: 'fr/recherches/materiaux-vivants/index.html',
        frPhotos: 'fr/explorations/photographies/index.html',
        frDessins: 'fr/explorations/dessins/index.html',
        frAteliers: 'fr/apprentissage-ateliers/index.html',
        frAPropos: 'fr/a-propos/index.html',
      },
    },
  },
});
