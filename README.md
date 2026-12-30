# Mind the Meeting

![A closed door with a sign on it: "A closed door does not say why." A red lamp is lit beside it.](docs/images/social.png)

Mind the Meeting tells your Home Assistant when you are in a Google Meet call, and whether your camera and microphone are on.
Home Assistant can tell a lamp by the door, and the lamp can tell everybody else. What the vacuum cleaner is told is up to you.

It has two parts: a browser extension for each person who takes calls, and an integration that is added to Home Assistant once.
Both are free and open source.

**The extension is not in the Chrome Web Store yet.** Until it is, you can [load it by hand](#add-the-extension).

[Website](https://brew-lab.github.io/mind-the-meeting/) ·
[Sensors and automations](https://github.com/brew-lab/mind-the-meeting/blob/main/homeassistant/README.md)

## Try it first, without Home Assistant

You can see whether it reads your calls before you set anything up.

1. [Add the extension by hand](#add-the-extension). Its starting page opens by itself.
2. Choose **Try it here first**.
3. Start a call in Google Meet.
4. Open your browser's extensions menu, the puzzle piece beside the address bar, and choose Mind the Meeting. Pin it there too, so
   that its button stays in sight.

It shows whether you are in a call, and whether your camera and microphone are on. Nothing is sent. It stops when you choose
**Stop**, connect it to Home Assistant or close the browser.

## What you need

- **Google Meet in a browser tab**, on a computer, in Chrome, Edge or Brave. It has to be version 142 or newer. In Brave, the
  number of its Chromium version counts.
- **[Home Assistant](https://www.home-assistant.io/) 2026.3 or newer**, and somebody who is an administrator in it.
- **Something for Home Assistant to do with the news**, such as a lamp. A siren also works. We would ask the rest of the
  household first.

## Set it up

### Add the extension

It is not in the Chrome Web Store yet. Until it is, build it yourself with [Bun](https://bun.sh) and load it by hand:

1. Get the code, and run `bun install` and `bun run build` in its folder.
2. Open your browser's extensions page, `chrome://extensions`, and turn on **Developer mode**. Leave it on: without it, the browser
   switches the extension off.
3. Choose **Load unpacked** and pick the folder `dist`. The starting page opens, and leads you through the rest.

The browser does not update an extension that was loaded by hand. When it is in the store, remove yours, add that one, open the
invitation again, type the same name and choose **Replace it**.

<!-- ha-marketplace:exclude-start -->

### Add the integration to Home Assistant

The administrator does this, once:
[**Add Mind the Meeting to Home Assistant**](https://my.home-assistant.io/redirect/hacs_repository/?owner=brew-lab&repository=mind-the-meeting&category=integration).

- **Home Assistant 2026.11 or newer** opens its Marketplace. Choose **Install**, and the set-up starts.
- **An older one** needs [HACS](https://hacs.xyz/). Choose **Download** there and restart Home Assistant. Then go to
  **Settings > Devices & services > Add integration** and choose **Mind the Meeting**.

The first time, the Marketplace shows a notice: what is in it is made by the community, and not checked by Home Assistant. For
anything that is not in its own list, it also asks you to connect a free GitHub account. Mind the Meeting is not in that list yet.

<!-- ha-marketplace:exclude-end -->

### Connect them

At the end of the set-up, Home Assistant opens a page in a new tab. Do this in the browser that you use for Meet: choose **Connect
this computer** there, type a name for it and choose **Connect**. The name can be anything you like. If no tab opens, go to **Settings > Devices & services > Mind the
Meeting** and choose **Connect a computer**.

That page also has an invitation for the people you live with. They add the extension and connect their own computer. They need no
account in your Home Assistant.

## Give it something to do

Mind the Meeting adds sensors to Home Assistant, and leaves the rest to you. To start with, there is an automation that turns a
light red while your camera is on in a call:

1. [**Import it into Home Assistant**](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fbrew-lab%2Fmind-the-meeting%2Fblob%2Fmain%2Fhomeassistant%2Fmeeting-light.yaml).
2. Go to **Settings > Automations & scenes > Blueprints** and choose **Mind the Meeting light**.
3. Choose whose camera it follows, and a light with no other job. The automation also turns that light off.

[Sensors and automations](https://github.com/brew-lab/mind-the-meeting/blob/main/homeassistant/README.md) has the list of
sensors, calls away from home, removing somebody, and what to do when something does not work.

## What it can and cannot see

| It knows                                        | It does not know                              |
| ----------------------------------------------- | --------------------------------------------- |
| Whether you are in a call, or about to join one | Which call it is, or who else is in it        |
| Whether your camera is on in Meet               | What anybody says, shows or types             |
| Whether your microphone is on in Meet           | That you used the mute switch on your headset |

When it notices that it cannot tell, it says "unknown".

- **Only Google Meet, and only in this browser.** Calls on your phone, in another browser or in another app go unnoticed.
- **Google can change Meet at any time.** When Mind the Meeting notices that it can no longer read the page, it says "unknown",
  and not "off". Its button then shows a `!`, which you only see if you have pinned it.
- **When the browser closes or the computer sleeps**, Home Assistant clears the sensors after about two minutes.
- **A light that is off promises nothing.** It can also mean that the connection was lost.

[What it can and cannot see](https://github.com/brew-lab/mind-the-meeting/blob/main/docs/limits.md) is the whole list. It also
explains the guided check: eight steps in a call of your own that show whether your Meet is read correctly.

## Privacy, in short

- It reads nothing from Meet until you connect it or choose **Try it here first**. It stops when you disconnect or choose
  **Stop**.
- It sends your call status and the name you typed to the Home Assistant that you connect it to. It sends nothing to us, and we have
  no server that it could go to. There are no accounts, no analytics and no advertising.
- It never sends or keeps meeting codes, other people's names, chat, sound or pictures.
- Everyone who can sign in to that Home Assistant can see when you are in a call, and it can keep a history. You can
  [keep calls out of the history](https://github.com/brew-lab/mind-the-meeting/blob/main/homeassistant/README.md#keep-call-times-out-of-the-history).
- It encrypts what it sends, also when the address of your Home Assistant starts with `http`. Others on the same network can
  then still see when it sends, which is during calls and at every change. Connect on a network that you trust: somebody who
  can change the traffic at that moment could take the place of your Home Assistant.

The [privacy policy](https://github.com/brew-lab/mind-the-meeting/blob/main/PRIVACY.md) has every detail.

<!-- ha-marketplace:exclude-start -->

## For developers

Plain TypeScript, built with [Bun](https://bun.sh), with no runtime dependencies. The integration is Python.

```sh
bun install
bun run build   # into dist/, to load as an unpacked extension
bun run check   # every test, once Contributing has been followed
```

- [Contributing](https://github.com/brew-lab/mind-the-meeting/blob/main/CONTRIBUTING.md): what the tests need, how to send a
  change, and how to add a language. The texts are in English so far.
- [Design](https://github.com/brew-lab/mind-the-meeting/blob/main/docs/design.md): what it promises, how it works and why.
- [What we know about Meet's page](https://github.com/brew-lab/mind-the-meeting/blob/main/docs/meet-evidence.md): start here when
  Google has changed something.
- [Voice](https://github.com/brew-lab/mind-the-meeting/blob/main/docs/voice.md): how we write.

<!-- ha-marketplace:exclude-end -->

## Help and licence

Something does not work, or the status is wrong? [Open an issue](https://github.com/brew-lab/mind-the-meeting/issues/new/choose).
Issues are public, so leave out names, addresses and invitation links.

[MIT](https://github.com/brew-lab/mind-the-meeting/blob/main/LICENSE), made by [Brew Studio](https://thisisbrew.com/). Typeface:
Google Sans Flex, SIL Open Font License 1.1. Icons: Material Symbols by Google, Apache License 2.0.

Mind the Meeting is an independent project, not affiliated with or endorsed by Google or Home Assistant. Google Meet is a
trademark of Google LLC.
