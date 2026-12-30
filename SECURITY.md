# Security

Please do not open a public issue for a security problem. Report it in private, on GitHub:
[**Report a vulnerability**](https://github.com/brew-lab/mind-the-meeting/security/advisories/new).

You need a free GitHub account for it. Only the maintainers see the report, and we answer you there.

Tell us:

- what somebody could do with it, and how;
- which versions of the extension and the integration you tried;
- which Home Assistant and which browser you used.

Leave out keys, invitation links that still work and the address of your Home Assistant.

## Which versions get fixes

Only the newest one. The browser updates the extension by itself. Home Assistant offers updates of the integration under
**Settings > Updates**.

## What is known

These are consequences of how it works. [Sensors and automations](homeassistant/README.md) and the [design](docs/design.md) say more
about them, and you do not have to report them:

- Over plain `http`, others on the same network can read the messages and fake them. Away from home, the extension tries the same
  address, so another device that has it there receives the messages.
- Whoever has the link of an invitation can connect a browser, until that invitation is over. It works for 7 days, and ends when a
  browser is removed.
- Everyone who can sign in to a Home Assistant can see the sensors in it.
- Any website can ask whether the extension is there, from a page at the path of the invitation, and can open its window. Nothing is
  connected before the user has chosen **Connect** in it.
