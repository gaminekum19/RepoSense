import { defineConfig } from 'vite';
export default defineConfig({
  define: { __DEMO__: 'false' },
  build: {
    outDir: 'scripts/.out',
    emptyOutDir: true,
    minify: true,
    lib: { entry: 'scripts/snapshot-entry.ts', formats: ['iife'], name: 'RS', fileName: () => 'snapshot.js' },
  },
});
