# Security

Please do not open a public issue for a security problem. Report it in private:

- on GitHub, with [Report a vulnerability](https://github.com/brew-lab/mind-the-meeting/security/advisories/new), or
- by email to `security@thisisbrew.com`.

Tell us what somebody could do with it and how, and which versions you tried.

Only the newest version gets fixes. The browser updates the extension by itself. Home Assistant offers updates of the
integration under **Settings > Updates**.

Some things are known. The [README](README.md) and [`docs/design.md`](docs/design.md) say more about them:

- Over plain `http`, others on the same network can read the messages and fake them.
- Whoever has the link of an invitation can connect a browser, until that invitation is over.
- Everyone who can sign in to a Home Assistant can see the sensors in it.
