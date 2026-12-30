# The website

One page and `404.html`, in plain HTML and CSS. There is no build step and no script, and nothing is loaded from anywhere else.
GitHub Pages serves this folder as it is, at <https://brew-lab.github.io/mind-the-meeting/>.

To look at it, serve it under the same path, because `404.html` depends on that path:

```sh
mkdir -p /tmp/pages && ln -sfn "$PWD/site" /tmp/pages/mind-the-meeting
python3 -m http.server -d /tmp/pages 8000   # http://localhost:8000/mind-the-meeting/
```

## When the extension is in the Chrome Web Store

Search for `THE STORE` in `index.html`. It is there three times: the first button and the note below it, step 1, and the last button.
Each place has the words for now, and the words for later in a comment. Put the later ones in place of the others, and the address of the
store page in place of `{{STORE_URL}}`, all on the same day.

## Sentences that get old

- **Step 2** says that the Marketplace asks for a free GitHub account. That ends when the integration is in the Marketplace's own list. HACS
  goes on asking.
- **"Checked in one real call, in Brave"**, under the questions, has to say the same as `docs/limits.md`.
- **The numbers of the versions**, in the section with the three steps.
- **The extension's window**, in the same section, is drawn in HTML. Its words are those of `src/_locales/en/messages.json`, and its look
  is that of the popup. Compare them after a change there.

## Another language

All words are in the HTML, also the descriptions of pictures (`aria-label`, `alt`). `style.css` has none, and is shared.

1. Copy `index.html` to a folder with the code of the language, such as `de/index.html`. Put `../` before the files that are shared:
   `style.css`, `mark.svg`, `lockup.svg`, `favicon.svg`, `material-symbols-LICENSE.txt` and everything in `fonts/`.
2. Change `lang`, and `dir` to `rtl` where people read from right to left. The door and the lamp then change sides.
3. Translate. The headline finds its own lines and sizes. A no-break space (`&nbsp;`) keeps two words on one line, and a soft hyphen
   (`&shy;`) shows where a word of more than 12 letters may be cut. For the extension's window, use the words of the extension in that
   language.
4. In the head, change `canonical`, `og:url` and `og:locale`. `social.png` has the headline in it, so it needs a version for each
   language: `og:image` and `og:image:alt`.
5. On the page of every language, use the `hreflang` lines that wait in a comment in the head, and add links to the other languages
   in the footer. Look for `LANGUAGES`.

The font has Latin letters only, from Icelandic to Turkish. Other scripts are shown in the font of the reader's system. GitHub Pages
has one `404.html` for all languages.

## When the address changes

Change `canonical` and the `og:` addresses in `index.html`, and `<base>` in `404.html`. There is no `robots.txt`, because search
engines only read the one at the top of `brew-lab.github.io`. With a domain of its own, the site can have one.
