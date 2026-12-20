import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath } from 'node:url';

const nm = (p: string) => fileURLToPath(new URL('./node_modules/' + p, import.meta.url));

export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'solo' ? [viteSingleFile()] : [])],
  resolve: { alias: { '@fontsource/unbounded': nm('@fontsource/unbounded'), '@fontsource-variable/inter': nm('@fontsource-variable/inter') } },
  build: {
    outDir: mode === 'solo' ? 'dist/solo' : 'dist/client',
    emptyOutDir: true,
    target: 'es2022',
    assetsInlineLimit: mode === 'solo' ? 100_000_000 : 4096,
    chunkSizeWarningLimit: 1200,
  },
  server: { proxy: { '/ws': { target: 'ws://localhost:8787', ws: true } } },
}));
