# Contributing

Thank you for looking. OnAir is small and wants to stay small, so for anything bigger than a repair, open an issue first.

If OnAir reads a call wrongly, you do not have to know any code to help: send us
[the report of the guided check](https://github.com/brew-lab/onair/issues/new?template=wrong_status.yml).

## Set up

You need [Bun](https://bun.sh) and [uv](https://docs.astral.sh/uv/). uv gets Python and Home Assistant by itself.

```sh
bun install
bunx playwright install chromium
bun run check
```

`bun run check` runs everything that a pull request has to pass, except the two checks of Home Assistant itself. The
[README](README.md) has the separate commands, and `bun run lint:fix` repairs most of what the style checks find.
`bun run test:ha:oldest` and `bun run test:ha:beta` try the integration on other versions of Home Assistant.

[`docs/design.md`](docs/design.md) has the promises that every change must keep, and the reasons behind most choices.
[`docs/meet-evidence.md`](docs/meet-evidence.md) has what is known about Meet's page.

## Commits and pull requests

The first line of a commit is `type(scope): description`.

- Types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`.
- Scopes: `extension`, `integration`, `site`, `docs`, `ci`, `deps`, or none.

No lines that credit a person or a tool, like `Co-authored-by`. A hook checks both, and runs the style checks. Your commits land
on `main` as they are, so let each one make sense by itself.

If people who use OnAir will notice the change, add a line under **Unreleased** in [`CHANGELOG.md`](CHANGELOG.md), in words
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
