import { defineConfig } from 'vite';
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist/embed',
    emptyOutDir: false,
    lib: { entry: 'src/engine/index.ts', formats: ['es'], fileName: () => 'particle-flow.js' },
  },
});
