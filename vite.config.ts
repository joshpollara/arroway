import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset paths so the build works from any sub-path (e.g. GitHub Pages project sites).
  base: './',
  // Dev server: listen on all interfaces and accept this machine's hostname.
  server: { host: true, allowedHosts: ['elmer'] },
  preview: { host: true, allowedHosts: ['elmer'] },
  test: {
    // astronomy-engine's ESM build lacks "type": "module", so plain Node can't load it.
    // Inlining lets Vite transform it for the tests, the same way it does for the app.
    server: { deps: { inline: ['astronomy-engine'] } },
  },
});
