// The site's address prefix. While the site lives at shreyabhadwal.github.io/Blog
// this is "/Blog"; with a custom domain it becomes "" (set `base` in astro.config.mjs).
const base = import.meta.env.BASE_URL.replace(/\/$/, '');

/** Turns a site path like "/writing" into the real link, e.g. "/Blog/writing". */
export function url(path: string): string {
  return base + path;
}

/** The current page's path without the prefix or a trailing slash, e.g. "/writing". */
export function pagePath(pathname: string): string {
  const path = pathname.startsWith(base) ? pathname.slice(base.length) : pathname;
  return path.replace(/\/$/, '') || '/';
}
