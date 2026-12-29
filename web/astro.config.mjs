import { defineConfig } from 'astro/config';

// Static site only. No client framework, no adapters, no runtime services.
export default defineConfig({
  site: 'https://theamankumarsingh.github.io',
  base: '/advent-of-code-2026/',
  output: 'static',
  trailingSlash: 'always',
  build: {
    format: 'directory',
    inlineStylesheets: 'never',
  },
  devToolbar: {
    enabled: false,
  },
});
