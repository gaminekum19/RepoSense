import { defineConfig } from 'vite';
// Bundles a TS entry for Node (used by snapshot builder and tests).
export default defineConfig({
  define: { __DEMO__: 'false' },
  build: { ssr: true, outDir: 'scripts/.out', emptyOutDir: false, rollupOptions: { input: process.env.ENTRY, output: { entryFileNames: '[name].mjs' } } },
});
