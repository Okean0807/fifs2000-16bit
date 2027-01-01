import { defineConfig } from 'vite';

// Относительный base: сборку можно положить в любой подкаталог статического хостинга.
export default defineConfig({
  base: './',
  build: { target: 'es2022' },
});
