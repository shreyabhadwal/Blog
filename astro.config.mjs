// @ts-check
import { defineConfig } from 'astro/config';

// Content comes from Notion at build time (see src/lib/notion.ts), so the
// whole site is plain static files: no server needed.
//
// The site is published to GitHub Pages at shreyabhadwal.github.io/Blog.
// When moving to a custom domain: set `site` to it (e.g. 'https://example.com')
// and delete the `base` line.
export default defineConfig({
  site: 'https://shreyabhadwal.github.io',
  base: '/Blog',
});
