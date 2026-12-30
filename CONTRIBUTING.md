# Contributing

Thank you for looking. Mind the Meeting is small and wants to stay small, so for anything bigger than a repair, open an issue first.

If Mind the Meeting reads a call wrongly, you do not have to know any code to help: send us
[the report of the guided check](https://github.com/brew-lab/mind-the-meeting/issues/new?template=wrong_status.yml).

## Set up

You need [Bun](https://bun.sh) and [uv](https://docs.astral.sh/uv/). uv gets Python and Home Assistant by itself. You do
not need Node, but if you have it, the website wants 22.23.4 or newer.

```sh
bun install
bun install --cwd site
bunx playwright install chromium
bun run check
```

`bun run check` runs everything that a pull request has to pass, except the two checks of Home Assistant itself. The
separate commands are below, and `bun run lint:fix` repairs most of what the style checks find.
`bun run test:ha:oldest` and `bun run test:ha:beta` try the integration on other versions of Home Assistant.

[`docs/design.md`](docs/design.md) has the promises that every change must keep, and the reasons behind most choices.
[`docs/meet-evidence.md`](docs/meet-evidence.md) has what is known about Meet's page.

### Try your copy in a browser

1. `bun run dev` builds into `dist/`, and again on every change.
2. Open `chrome://extensions`, turn on **Developer mode** and leave it on.
3. Choose **Load unpacked** and pick `dist`. After a new build, press the reload button on the extension's card.

With the code in WSL and the browser on Windows, copy `dist` to a folder of Windows and load that one.

| Command             | What it does                                                    |
| ------------------- | --------------------------------------------------------------- |
| `bun run typecheck` | Checks the types                                                |
| `bun run test`      | Unit tests                                                      |
| `bun run test:e2e`  | Browser tests, with a pretend Meet and a pretend Home Assistant |
| `bun run test:hook` | Proves that the guided check changes nothing for Meet's page    |
| `bun run test:ha`   | The integration, in a Home Assistant that exists only in memory |
| `bun run test:site` | The website: its types, and the pages that are built from it    |
| `bun run looks`     | Pictures of every page in every state, in `test-results/looks/` |
| `bun run package`   | The zip for the store, see [Releasing](docs/release.md)         |

## Translating

The extension's texts are in `src/_locales/en/messages.json`. A new language needs one new folder with one file:

1. Copy `src/_locales/en` to a folder with the code of your language, such as `src/_locales/de` or `src/_locales/pt_BR`. Chrome
   has [a list of the codes](https://developer.chrome.com/docs/extensions/reference/api/i18n#locales).
2. Change `language` to the same code, with `-` in place of `_`.
3. Translate each `message`. Its `description` says where the text is shown. Keep the `placeholders` as they are, and use each of
   them, such as `$NAME$`, where it belongs in your language. What is between `**` and `**` is bold.
4. `bun run test` finds most mistakes. To see the result, `bun run build` and start your browser in that language.

- What you leave out is shown in English.
- `check_matched_one` and `check_matched_other` are the same text for different numbers. If your language has more forms, add them:
  `_zero`, `_two`, `_few` or `_many`. If it has only one, `_other` is enough.
- Times, dates and numbers come from the browser, in your language.
- The report of the guided check stays in English, because it is for us.

When you add a text to a page: the HTML has only its name, in `data-i18n`, and code asks for it with `t('its_name')`. Always write
whole sentences, with a placeholder where something is filled in. `bun run build --pseudo` adds a made-up translation with longer
words, for a browser in Russian or Hebrew, and a browser test looks at every page with it.

The integration's texts are in `custom_components/mind_the_meeting/translations`, and those of the invitation's page in
`custom_components/mind_the_meeting/invitation_texts`. A new language needs one file in each, with Home Assistant's code for it, such as
`de.json` or `zh-Hans.json`.

The website's texts are in `site/src/texts`, also one file for each language. [`site/README.md`](site/README.md) says how to look at the
website and what a new language needs.

## Commits and pull requests

The first line of a commit is `type(scope): description`.

- Types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`.
- Scopes: `extension`, `integration`, `site`, `docs`, `ci`, `deps`, or none.

No lines that credit a person or a tool, like `Co-authored-by`. A hook checks both, and runs the style checks. Your commits land
on `main` as they are, so let each one make sense by itself.

If people who use Mind the Meeting will notice the change, add a line under **Unreleased** in [`CHANGELOG.md`](CHANGELOG.md), in words
that they would use.

The two halves are updated at different times: the browser updates the extension by itself, and Home Assistant waits for
somebody to agree. So a new extension must work with the integration that people already have, and the other way round.

## Releasing

1. On a branch: `bun run bump minor`, or `patch`, or `major`. It moves what is under **Unreleased** below the new version, and
   puts that version in all three files that need it.
2. Commit it as `chore: release 0.4.0`, open a pull request and merge it.

The rest happens by itself. When all checks have passed on `main`, the version is tagged and released on GitHub with the
extension's zip, and the zip goes to the Chrome Web Store for review. If only the extension changed, the release is marked as a
pre-release, so that Home Assistant does not ask everybody to update and restart for nothing.
