# Security

Please report a security problem in private, not in a public issue:
[**Report a vulnerability**](https://github.com/brew-lab/mind-the-meeting/security/advisories/new).

You need a free GitHub account. Only the maintainers see your report, and we answer you there.

Tell us:

- what somebody could do with it, and how;
- which versions of the extension and the integration you tried;
- which Home Assistant and which browser you used.

Leave out keys, the address of your Home Assistant, and invitation links that still work.

## Which versions get fixes

Only the newest one. Your browser updates the extension by itself, and Home Assistant offers updates of the integration under
**Settings > Updates**. A part that you added by hand, you also have to update by hand.

## What we already know

These follow from how it works, so you don't have to report them. [Sensors and automations](homeassistant/README.md) and the
[design](docs/design.md) say more.

- Messages are encrypted, also over plain `http`. Others on the same network can still see when they are sent, which is during
  calls and at every change, and the open half of the browser's key.
- Away from home, the extension also tries your home address, and asks whatever answers there who it is.
- Home Assistant's own pages are not encrypted over plain `http`. Whoever listens can read a login, and an invitation while it is
  shown.
- Somebody who can change the traffic while a browser connects over plain `http` can take the place of Home Assistant.
- Whoever can read the files or a backup of Home Assistant finds the integration's key there. With it, they can read messages that
  they recorded, and fake the sensors. Whoever can read the files of a browser can do the same for that browser.
- Whoever has the link of an invitation can connect a browser. An invitation works for 7 days, and for 7 more each time somebody
  chooses **Connect a computer** in Home Assistant. It ends when a computer is removed there.
- Everyone who can sign in to a Home Assistant can see its sensors.
- Any website can find out that you have the extension, and can open its window, from a page at the path of the invitation. Nothing
  is connected until you choose **Connect** in that window.
