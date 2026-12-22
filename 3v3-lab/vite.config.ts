// Optional standalone build: npx vite build --config 3v3-lab/vite.config.ts
// Keep the main site's inputs and dist/ untouched.
import { defineConfig } from 'vite';
export default defineConfig({
  base: '/coolmath-turn-ball/',
  build: {
    outDir: '3v3-lab/dist',
    assetsInlineLimit: 0,
    rollupOptions: { input: '3v3-lab/index.html' },
  },
});
