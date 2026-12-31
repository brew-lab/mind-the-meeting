/** What is the same in every language. The address of the website itself is in astro.config.ts. */
export const REPOSITORY = 'https://github.com/brew-lab/mind-the-meeting';

/** Opens the integration in the Home Assistant of whoever follows it. */
export const ADD_TO_HOME_ASSISTANT =
  'https://my.home-assistant.io/redirect/hacs_repository/?owner=brew-lab&repository=mind-the-meeting&category=integration';

/** The address of the extension in the Chrome Web Store, or null when it is not there. Three places depend on it. */
const IN_STORE: string | null =
  'https://chromewebstore.google.com/detail/anpojpipfdjgaipfhnhfpolhhmkjlfme';

// `--mode other-store` builds the page for the other case, for the tests.
const otherCase = IN_STORE ? null : 'https://chromewebstore.google.com/detail/made-up';
export const STORE: string | null = import.meta.env.MODE === 'other-store' ? otherCase : IN_STORE;

/** The path of something on this website, such as `mark.svg`. */
export const path = (to = '') => import.meta.env.BASE_URL + to;

/** The same with the domain, for those who read it elsewhere. */
export const address = (to = '') => new URL(path(to), import.meta.env.SITE).href;
