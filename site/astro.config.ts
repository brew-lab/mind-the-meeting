import { defineConfig } from 'astro/config';

/** Where the website is. It is written down only here. With a domain of its own, the path is just "/". */
const ADDRESS = new URL('https://brew-lab.github.io/mind-the-meeting/');

export default defineConfig({
  site: ADDRESS.origin,
  base: ADDRESS.pathname,
});
