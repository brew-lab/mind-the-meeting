# The website

One page and an error page, built with [Astro](https://docs.astro.build) into plain HTML and CSS. They have no script, and load nothing
from anywhere else. When they change on `main`, the workflow **Website** publishes them at
<https://brew-lab.github.io/mind-the-meeting/>.

## Look at it

```sh
cd site
bun install
bun run dev   # http://localhost:4321/mind-the-meeting/
```

The error page is at every address that does not exist. `bun run build` and `bun run preview` show what is published. In the folder
above, `bun run test:site` runs every check of the website, and `bun run check` includes it.

## Change a sentence

Every word is in `src/texts/en.json`, also those for screen readers and search engines. `**bold**` and names such as `$NAME$` work as
they do in the extension's texts. A no-break space (`\u00a0`) keeps two words on one line.

The extension's window on the page is a drawing, but its words are those in `src/_locales` of the extension. Compare its look with the
popup after a change there.

These sentences get old:

- **`setting_up.home_assistant.account`** says that the Marketplace asks for a free GitHub account. That ends when the integration is in
  the Marketplace's own list. HACS goes on asking.
- **"checked in one real call, in Brave"**, under `questions`, has to say the same as `docs/limits.md`.
- **The numbers of the versions**, in `setting_up`.

## Add a language

1. Copy `src/texts/en.json` to a file with the code that Chrome has for the language, such as `de.json` or `pt-BR.json`. The extension has
   the same code with `_`, as in `src/_locales/pt_BR`.
2. Translate it. `language` has the name of the language in that language, and its code with the country, such as `de_DE`. Keep every
   `$NAME$`, wherever your language needs it. The headline finds its own lines and sizes. A soft hyphen (`\u00ad`) shows where a word of
   more than 12 letters may be cut. In a language from right to left, `\u200e` after Google Meet™ keeps the ™ in its place.
   What is bold is the name of a button. Write it as the extension and the integration show it in your language, or in English if they
   do not have your language yet. The drawn window does the same by itself.
3. `bun run build` says what is missing or wrong, and `bun run test` looks at the pages that come out.
4. The social image has the headline in it. Copy `brand/images/social.html` to `social.de.html`, translate it, run
   `bun scripts/images.ts` in the folder above, and write `social.de.png` into `language.social_image`. This needs the set-up in
   `CONTRIBUTING.md`. Keep only `social.de.png`, and undo what else changed.

The page is then at `/mind-the-meeting/de/`. The links between the languages, in the footer and for search engines, appear by themselves.
The font has Latin letters only, from Icelandic to Turkish. Other scripts are shown in the font of the reader's system. GitHub Pages has
one error page for all languages, and it is in English, so leave the texts under `not_found` as they are.

## When the extension is in the Chrome Web Store

Put the address of the store page into `IN_STORE` in `src/site.ts`. The two buttons, the note and step 1 then say so. The words for both
cases are in the texts, as `not_in_store` and `in_store`.

## When the address changes

Change `ADDRESS` in `astro.config.ts`. There is no `robots.txt`, because search engines only read the one at the top of
`brew-lab.github.io`. With a domain of its own, the site can have one.
