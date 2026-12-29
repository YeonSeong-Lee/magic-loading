import { readFileSync } from 'node:fs';
import { defineConfig } from 'tsup';

export default defineConfig([{
  entry: ['src/index.ts'],
  format: ['esm', 'cjs', 'iife'],
  dts: true,
  minify: true,
  globalName: 'MagicLoading',
  clean: true,
}, {
  // This optional browser module never ships in the npm package.
  entry: ['demo/artwork.js'],
  outDir: 'demo/build',
  clean: true,
  format: ['esm'],
  platform: 'browser',
  noExternal: ['gifenc'],
  banner: { js: '/*! gifenc\n' + readFileSync('node_modules/gifenc/LICENSE.md', 'utf8') + '*/' },
  minify: true,
}]);
