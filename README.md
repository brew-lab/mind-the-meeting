# Mind the Meeting

A browser extension that tells Home Assistant whether you are in a Google Meet call, whether your camera is on and whether
your microphone is live. Use it to light a lamp outside your door, pause the vacuum, or whatever else should know.

It has two halves: the extension, for everyone who takes calls, and an integration that is added to Home Assistant once.
There is no desktop app, no MQTT broker and no YAML to paste. Several people can share one Home Assistant, each with sensors
of their own.

> **Not released yet.** Neither half can be installed from a store, so for now both are set up by hand, as below.
> [`docs/release.md`](docs/release.md) has what is left to do.
>
> **Checked on one real Meet call so far**, in Brave with nobody else in it: every step was read correctly. Everything else is
> tested against a pretend Meet page. Do the [guided check](#4-do-the-guided-check) before you rely on it.

## Set it up

Did you try an earlier version? Remove that extension from the browser and delete every Mind the Meeting entry in Home Assistant first.
This version does not take over their settings.

### 1. Load the extension

You need [Bun](https://bun.sh).

```sh
bun install
bun run build
```

Built in WSL, with the browser on Windows? Copy the result to a Windows folder and load that one. A browser that cannot
read the folder when it starts drops the extension without a word.

```sh
mkdir -p /mnt/c/Users/<you>/mind-the-meeting && cp -r dist/. /mnt/c/Users/<you>/mind-the-meeting/
```

1. Open `brave://extensions` or `chrome://extensions`.
2. Turn on **Developer mode**, and leave it on: without it the browser switches Mind the Meeting off.
3. Choose **Load unpacked** and pick the `dist` folder, or your copy of it. Mind the Meeting's starting page opens.
4. Open the puzzle piece in the toolbar and pin Mind the Meeting, so that you can see its button and its warnings.

The browser runs the extension from that folder, so leave it where it is. After a new build, copy it again if you use a copy,
and press the reload button on the extension's card.

It needs Chrome 142 or newer, or a Brave or Edge of that age. The tests have been run in Chromium 161 on Linux.

### 2. Add the integration to Home Assistant

Only one person does this, once. It needs Home Assistant 2026.3 or newer.

1. Copy the folder [`custom_components/mind_the_meeting`](custom_components/mind_the_meeting) into the `custom_components` folder next to your
   `configuration.yaml`, and restart Home Assistant. Make that folder if it isn't there.
2. Go to **Settings > Devices & services > Add integration** and choose **Mind the Meeting**. The button **Add Mind the Meeting to
   Home Assistant** on the starting page only works once Mind the Meeting is released, but **Already installed? Connect a computer** goes
   to the right place.

### 3. Connect, and invite the others

At the end, Home Assistant shows **Connect a computer or invite someone**. That link opens a page with two buttons:

- **Connect this computer** opens Mind the Meeting's window. It shows which Home Assistant it is and what that will know. Type your
  name, choose **Connect**, and your sensors are there.
- **Copy an invitation for someone else** copies a message for the people you live with. They open the link in it, add the
  extension if they don't have it yet, and connect in the same way. They need no account in your Home Assistant.

[`homeassistant/README.md`](homeassistant/README.md) explains the sensors, has a ready-made light automation, and covers calls
away from home, removing someone and keeping call times out of the history.

### 4. Do the guided check

Click the Mind the Meeting button in the toolbar and choose **Guided check**. It takes you through a call of your own in eight steps:
before joining, joined, muted, unmuted, camera off, camera on, Meet in the background, left. After each one it shows whether
Mind the Meeting noticed.

Choose **Save report** at the end, also when every step matches. The report says what was seen and which of Meet's known
buttons were found, without meeting codes, names or words from the page. It is what the reader can be repaired from, and what
settles the assumptions in [`docs/meet-evidence.md`](docs/meet-evidence.md).

## What it can and cannot see

It looks at the buttons on Meet's own page.

| It reports                    | Meaning                                                                  |
| ----------------------------- | ------------------------------------------------------------------------ |
| In a call                     | You have joined. Waiting to be let in counts as the lobby, not as a call |
| Camera, microphone: on or off | What Meet is set to send. In the lobby: what you would join with         |
| Unknown                       | It could not tell. Treat it as "maybe on"                                |

- **Only Meet, only in this browser.** Not Teams or Zoom, not Meet on your phone, not other browsers or profiles. The call
  needs its own Meet tab: one in the side panel of Docs, Sheets or Slides is not seen.
- **Not the hardware.** A mute switch on your headset, or muting in your system's settings, is invisible to it.
- **Google can change Meet at any time.** If a call can no longer be recognised, Mind the Meeting says "unknown" and shows a `!` on its
  button. It notices this by sound: 20 seconds of it in all from a meeting tab without a call being found, with no quiet
  minute in between. A silent call that it cannot recognise can go unnoticed.
- **It can only read what Meet has drawn.** While the Meet tab is hidden and its floating window is closed, a change of
  microphone or camera made elsewhere may show only when you return to the tab.
- **When the connection is lost for about ten seconds**, Meet takes the call off its page until it is back. Mind the Meeting says
  "unknown" meanwhile. This comes from Meet's code and has not been seen on a real call.
- **If the browser closes or the laptop sleeps**, Home Assistant clears the sensors by itself after two minutes.
- **Leaving a call** is reported after about two seconds, because Meet's page sometimes redraws itself. The rest is usually
  reported within a second.

## Privacy

- It reads nothing from Meet until you connect it, unless you try it first, and stops when you disconnect. **Try it here
  first** shows your calls only in your browser and sends nothing. It ends when you stop it or close the browser.
- It sends one small message, only to the Home Assistant that you confirmed: the phase, camera, microphone, whether Meet could
  be read, and the time. It goes out on every change and every 30 seconds while Meet is open in a lobby or call.
- It never stores or sends meeting codes, titles, names of other people, addresses of pages, words from the page, sound or
  pictures.
- It only looks at Meet. It never clicks, mutes or types there.
- Everyone who can sign in to that Home Assistant can see your sensors, and it keeps a history that shows when you were in
  calls. You can [turn that off](homeassistant/README.md#keep-call-times-out-of-the-history).
- Over plain `http`, others on the same network can read the messages and fake them. Mind the Meeting says so before you connect.
- There is no account, no analytics and no other server. The links on the starting page go through `my.home-assistant.io`,
  Home Assistant's own page that sends you on to your Home Assistant, and only when you choose them.

The browser asks for access to `meet.google.com`, to read the page. It asks for nothing else.
[`docs/privacy.md`](docs/privacy.md) is the full privacy policy.

## Develop

```sh
bun run dev         # build into dist/, again on every change
bun run check       # everything below side by side, about 1.5 minutes
bun run typecheck
bun run test        # unit tests
bun run test:hook   # proves that the guided check's page hook changes nothing for the page
bun run test:ha     # the integration, in a Home Assistant that exists only in memory
bun run test:e2e    # browser tests
bun run looks       # pictures of every page in every state, to look at, in test-results/looks/
bun run package     # the zip for the Chrome Web Store, see docs/release.md
bunx prettier --write .
```

The browser tests need Playwright's Chromium once: `bunx playwright install chromium`. They use a pretend Meet, a pretend
Home Assistant, and synthetic microphones and cameras. They never touch your real devices or the internet. The tests of the
integration need [uv](https://docs.astral.sh/uv/), which downloads Home Assistant the first time.

- [`docs/design.md`](docs/design.md): what it promises, how it works and why.
- [`docs/meet-evidence.md`](docs/meet-evidence.md): what is known about Meet's page, and how. When Meet changes, start here
  and in `src/content/read.ts` and `src/content/toggles.ts`.
- [`docs/release.md`](docs/release.md): what is left before others can install it, and the texts for the store.

The font is [Google Sans Flex](static/fonts/OFL.txt), under the SIL Open Font License 1.1. The icons are Google's
[Material Symbols](static/symbols/LICENSE.txt), under the Apache License 2.0. Google has nothing to do with Mind the Meeting.
