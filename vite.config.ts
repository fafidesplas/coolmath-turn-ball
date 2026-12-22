import { defineConfig } from 'vite';

// Duel is the main game. Keep its direct link and the original 3D edition available.
export default defineConfig({
  base: '/coolmath-turn-ball/',
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: {
        main: 'index.html', fiveDuel: '5v5-duel/index.html', classic: 'classic/index.html',
        pixel: 'pixel/index.html', duel: '1v1/index.html',
        cards: 'cards/index.html', team: '5v5/index.html', plan: 'plan/index.html',
        combo: 'combo/index.html', rush: 'rush/index.html', atb: 'atb/index.html',
        trio: '3v3/index.html', solo: 'solo/index.html', anims: 'anims/index.html',
        menu: 'menu/index.html', trioLab: '3v3-lab/index.html', fiveLab: '5v5-lab/index.html',
        trioFlow: '3v3-flow/index.html', fiveFlow: '5v5-flow/index.html',
      },
    },
  },
});
