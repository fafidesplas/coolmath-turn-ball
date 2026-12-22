// Optional standalone build: npx vite build --config 5v5-duel/vite.config.ts
// Keep the main site's inputs and dist/ untouched.
import { defineConfig } from 'vite';
export default defineConfig({
  base: '/coolmath-turn-ball/',
  build: {
    outDir: '5v5-duel/dist',
    assetsInlineLimit: 0,
    rollupOptions: { input: '5v5-duel/index.html' },
  },
});
