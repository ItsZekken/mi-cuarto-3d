import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import fs from 'node:fs';
import path from 'node:path';

const isSingle = process.env.SINGLE === '1';

function copyCustomItemsPlugin() {
  return {
    name: 'copy-custom-items',
    closeBundle() {
      const src = path.resolve('custom_items.js');
      const dest = path.resolve('dist/custom_items.js');
      if (fs.existsSync(src) && fs.existsSync(path.resolve('dist'))) {
        fs.copyFileSync(src, dest);
      }
    }
  };
}

export default defineConfig({
  base: './',
  plugins: isSingle ? [viteSingleFile()] : [copyCustomItemsPlugin()],
  build: {
    target: 'es2020',
    assetsInlineLimit: isSingle ? 100000000 : 4096,
    chunkSizeWarningLimit: 10000,
    cssCodeSplit: !isSingle,
    outDir: 'dist',
    emptyOutDir: true
  }
});
