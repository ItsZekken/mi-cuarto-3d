import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const isSingle = process.env.SINGLE === '1';

export default defineConfig({
  plugins: isSingle ? [viteSingleFile()] : [],
  build: {
    target: 'es2020',
    assetsInlineLimit: isSingle ? 100000000 : 4096,
    chunkSizeWarningLimit: 10000,
    cssCodeSplit: !isSingle,
    outDir: 'dist',
    emptyOutDir: true
  }
});
