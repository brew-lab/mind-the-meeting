# Mind the Meeting

![A closed door with a sign on it: "This door opens into a meeting." A red lamp is lit beside it.](docs/images/social.png)

Mind the Meeting tells your Home Assistant when you're in a Google Meet call, and whether your camera and microphone are on.
Home Assistant can tell a lamp by the door, and the lamp can tell everybody else. What the vacuum cleaner is told is up to you.

It's free and open source, and has two parts: a browser extension for everyone who takes calls, and an integration that is added to
Home Assistant once.

**The extension isn't in the Chrome Web Store yet.** Until it is, you can [load it by hand](#add-the-extension).

[Website](https://brew-lab.github.io/mind-the-meeting/) ·
[Sensors and automations](https://github.com/brew-lab/mind-the-meeting/blob/main/homeassistant/README.md)

## Try it first, without Home Assistant

1. [Add the extension](#add-the-extension). Its starting page opens by itself.
2. Choose **Try it here first**, and start a call in Google Meet.
3. Open your browser's extensions menu, the puzzle piece beside the address bar, and choose Mind the Meeting. Pin it there, and its
   button stays in sight.

You see whether Mind the Meeting noticed your call, your camera and your microphone. Nothing is sent, and it stops when you choose
**Stop** or close the browser.

## What you need

- **Google Meet in a browser tab**, on a computer, in Chrome, Edge or Brave, version 142 or newer. In
  Brave, the number of its Chromium version counts.
- **[Home Assistant](https://www.home-assistant.io/) 2026.3 or newer**, free software that controls the lights and devices in a home.
- **Something for Home Assistant to do with the news**, such as a lamp. A siren also works. We would ask the rest of the
  household first.

## Set it up

### Add the extension

It isn't in the Chrome Web Store yet. Until it is, build it yourself with [Git](https://git-scm.com) and [Bun](https://bun.sh), and
load it by hand. Don't use the zip under Releases: it's packed for the store, and your invitation can't find it.

1. Run this in a terminal:

   ```sh
   git clone https://github.com/brew-lab/mind-the-meeting.git
   cd mind-the-meeting
   bun install
   bun run build
   ```

2. Open `chrome://extensions` in your browser and turn on **Developer mode**. Leave it on, or the browser switches the extension
   off.
3. Choose **Load unpacked** and pick the folder `dist`. The starting page opens and leads you through the rest.

Your browser doesn't update an extension that you loaded by hand. When ours is in the store, remove yours and add that one. Open your
invitation again, type the same name and choose **Replace it**. Your sensors stay.

<!-- ha-marketplace:exclude-start -->

### Add the integration to Home Assistant

An administrator does this, once:
[**Add Mind the Meeting to Home Assistant**](https://my.home-assistant.io/redirect/hacs_repository/?owner=brew-lab&repository=mind-the-meeting&category=integration).

- **Home Assistant 2026.11 or newer** opens its Marketplace. Choose **Install**, and the set-up starts.
- **An older one** needs [HACS](https://hacs.xyz/). Choose **Download** there and restart Home Assistant. Then go to
  **Settings > Devices & services > Add integration** and choose **Mind the Meeting**.

Either way, you need a free GitHub account. Home Assistant asks you to connect it the first time. It also tells you that it doesn't
check what the community makes, and that includes Mind the Meeting.

<!-- ha-marketplace:exclude-end -->

### Connect them

At the end of the set-up, Home Assistant opens a page in a new tab. Open it in the browser you use for Meet. Choose **Connect this
computer** there, type any name you like and choose **Connect**. If no tab opens, go to
**Settings > Devices & services > Mind the Meeting** and choose **Connect a computer**.

The same page has an invitation for the people you live with. They connect their own computers, and need no account in your Home
Assistant.

Until the extension is in the store, somebody has to load it by hand on each of those computers first. You can probably guess who.

## Give it something to do

Home Assistant now has sensors for your calls. This automation turns a light red while your camera is on in a call:

1. [**Import it into Home Assistant**](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fbrew-lab%2Fmind-the-meeting%2Fblob%2Fmain%2Fhomeassistant%2Fmeeting-light.yaml).
2. Go to **Settings > Automations & scenes > Blueprints** and choose **Mind the Meeting light**.
3. Choose whose camera it follows, and a light with no other job, because the automation also turns it off.

[Sensors and automations](https://github.com/brew-lab/mind-the-meeting/blob/main/homeassistant/README.md) has the rest: automations
of your own, calls away from home, removing somebody, and what to do when something doesn't work.

## What it knows, and what it doesn't

| It knows                                       | It doesn't know                               |
| ---------------------------------------------- | --------------------------------------------- |
| Whether you're in a call, or about to join one | Which call it is, or who else is in it        |
| Whether your camera is on in Meet              | What anybody says, shows or types             |
| Whether your microphone is on in Meet          | That you used the mute switch on your headset |

It only sees calls in a tab of the browser you added it to. Calls on your phone and in other apps go unnoticed.

- **Google can change Meet at any time.** When Mind the Meeting notices that it can no longer read the page, it says "unknown",
  not "off", and shows a `!` on its button.
- **A light that is off promises nothing.** When the connection is lost during a call, Home Assistant clears the sensors after
  about two minutes. Your camera may still be on.

Before you rely on a lamp, do the **Guided check**. It takes you through a call of your own and shows whether Mind the Meeting
reads it correctly. [Here is how, and what else can go unnoticed](https://github.com/brew-lab/mind-the-meeting/blob/main/docs/limits.md).

## Privacy, in short

- It reads nothing from Meet until you connect it or choose **Try it here first**. It stops when you disconnect or choose **Stop**.
- It sends your call status and the name you typed to your own Home Assistant, and nothing to us. There are no accounts, no
  analytics and no advertising.
- It never sends or keeps meeting codes, other people's names, chat, sound or pictures.
- Everyone who can sign in to that Home Assistant can see when you're in a call, and it can keep a history. You can
  [keep your calls out of the history](https://github.com/brew-lab/mind-the-meeting/blob/main/homeassistant/README.md#keep-call-times-out-of-the-history).
- What it sends is encrypted. Others on your network can still see when it sends something, and guess that you're in a call. If the
  address of your Home Assistant starts with `http`, connect at home and not in a café, where a stranger could pose as it.

The [privacy policy](https://github.com/brew-lab/mind-the-meeting/blob/main/PRIVACY.md) has every detail.

<!-- ha-marketplace:exclude-start -->

## For developers

The extension is plain TypeScript, built with [Bun](https://bun.sh), with no runtime dependencies. The integration is Python.

- [Contributing](https://github.com/brew-lab/mind-the-meeting/blob/main/CONTRIBUTING.md): how to build it, test it, send a change
  and add a language.
- [Design](https://github.com/brew-lab/mind-the-meeting/blob/main/docs/design.md): how it works and why.
- [What we know about Meet's page](https://github.com/brew-lab/mind-the-meeting/blob/main/docs/meet-evidence.md): start here when
  Google has changed something.
- [Voice](https://github.com/brew-lab/mind-the-meeting/blob/main/docs/voice.md): how we write.

<!-- ha-marketplace:exclude-end -->

## Help and licence

If something doesn't work, start with
[Troubleshooting](https://github.com/brew-lab/mind-the-meeting/blob/main/homeassistant/README.md#troubleshooting). If that doesn't
help, [open an issue](https://github.com/brew-lab/mind-the-meeting/issues/new/choose).
Everybody can read issues, so leave out names, addresses and invitation links.

[MIT](https://github.com/brew-lab/mind-the-meeting/blob/main/LICENSE), made by [Brew Studio](https://thisisbrew.com/). Typeface:
Google Sans Flex, SIL Open Font License 1.1. Icons: Material Symbols by Google, Apache License 2.0.

Mind the Meeting is an independent project, not affiliated with or endorsed by Google or Home Assistant. Google Meet is a
trademark of Google LLC.
