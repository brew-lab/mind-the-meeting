# Contributing

Thank you for looking. Mind the Meeting is small and wants to stay small, so open an issue before you build anything bigger than a
repair.

You don't need to know any code to help. If it reads your call wrongly, send us
[the report of the guided check](https://github.com/brew-lab/mind-the-meeting/issues/new?template=wrong_status.yml).

## Set up

You need [Bun](https://bun.sh) and [uv](https://docs.astral.sh/uv/), which gets Python and Home Assistant by itself. You don't need
Node, but if you have it, the website wants 22.23.4 or newer.

```sh
bun install
bun install --cwd site
bunx playwright install chromium
bun run check
```

| Command                  | What it does                                                           |
| ------------------------ | ---------------------------------------------------------------------- |
| `bun run check`          | Builds the extension, then runs every check below but `test:ha:oldest` |
| `bun run lint`           | Checks the style. `bun run lint:fix` repairs most of what it finds     |
| `bun run typecheck`      | Checks the types                                                       |
| `bun run test`           | Unit tests                                                             |
| `bun run test:e2e`       | Browser tests, with a pretend Meet and a pretend Home Assistant        |
| `bun run test:hook`      | Proves that the guided check changes nothing for Meet's page           |
| `bun run test:ha`        | The integration, in a Home Assistant that exists only in memory        |
| `bun run test:ha:oldest` | The same, in the oldest Home Assistant that we support                 |
| `bun run test:site`      | The website: its types, and the pages that are built from it           |
| `bun run looks`          | Pictures of every page in every state, in `test-results/looks/`        |
| `bun run package`        | The zip for the store, see [Releasing](docs/release.md)                |

A pull request has to pass `bun run check`, `bun run test:ha:oldest` and the checks of Home Assistant itself, which run on GitHub.

Before you change how something works, read [the design](docs/design.md): it has the promises that every change must keep, and the
reasons behind most choices. Google moves buttons, and doesn't tell us first. When it has, start with
[what we know about Meet's page](docs/meet-evidence.md).

### Try your copy in a browser

1. `bun run dev` builds into `dist/`, and again on every change.
2. Open `chrome://extensions`, turn on **Developer mode** and leave it on.
3. Choose **Load unpacked** and pick `dist`. After a new build, press the reload button on the extension's card.

If your code is in WSL and your browser in Windows, copy `dist` to a Windows folder and load that one.

## Write or translate

[How Mind the Meeting speaks](docs/voice.md) is for every text, in every language. Translate what a sentence says, not its words. If a
joke doesn't survive, leave it out.

### Translate the extension

The texts are in `src/_locales/en/messages.json`. A new language needs one new folder with one file:

1. Copy `src/_locales/en` to a folder with the code of your language, such as `src/_locales/de` or `src/_locales/pt_BR`. Chrome
   has [a list of the codes](https://developer.chrome.com/docs/extensions/reference/api/i18n#locales).
2. Change `language` to the same code, with `-` in place of `_`.
3. Translate each `message`. Its `description` says where the text is shown. Leave the `placeholders` alone, and put each of them, such
   as `$NAME$`, where it belongs in your language. What is between `**` and `**` is bold.
4. `bun run test` finds most mistakes. To see the result, run `bun run build` and start your browser in that language.

What you leave out is shown in English. The report of the guided check always stays in English, because it is for us.

`check_matched_one` and `check_matched_other` are the same text for different numbers. If your language has more forms, add them:
`_zero`, `_two`, `_few` or `_many`. If it has only one, `_other` is enough.

### Translate the rest

- **The integration** has its texts in `custom_components/mind_the_meeting/translations`, and those of the invitation's page in
  `custom_components/mind_the_meeting/invitation_texts`. A new language needs one file in each, with Home Assistant's code for it, such
  as `de.json` or `zh-Hans.json`.
- **The website** has one file for each language in `site/src/texts`. [`site/README.md`](site/README.md) says what a new language needs.

### Add a text to the extension

Add it to `src/_locales/en/messages.json`. A page's HTML has only its name, in `data-i18n`, and code asks for it with `t('its_name')`.
Always write whole sentences, with a placeholder where something is filled in.

Other languages need more room. `bun run build --pseudo` adds a made-up translation with longer words, for a browser in Russian or
Hebrew, and a browser test looks at every page with it.

## Commits and pull requests

The first line of a commit is `type(scope): description`.

- Types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`.
- Scopes: `extension`, `integration`, `site`, `docs`, `ci`, `deps`, or none.

Leave out lines that credit a person or a tool, like `Co-authored-by`. A hook checks both, and another runs the style checks. Your
commits land on `main` as they are, so let each one make sense by itself.

If people will notice your change, add a line under **Unreleased** in [`CHANGELOG.md`](CHANGELOG.md), in words that they would use.

A new extension must work with the integration that people already have, and the other way round. The browser updates the extension by
itself, but Home Assistant waits until somebody agrees.
