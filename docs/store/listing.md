# The Chrome Web Store, field by field

Paste what is in the boxes. The order is that of the dashboard's tabs. `{{STORE_URL}}` is not used here.

Before pasting: the release from which the zip comes is on GitHub, the repository is public, and every link below opens in a private
window.

## Package

These two come from the package and cannot be typed in the dashboard. They are `extension_name` and `extension_description` in
`src/_locales/en/messages.json`.

**Title** (33 characters, limit 75)

```text
Mind the Meeting for Google Meet™
```

**Short description** (130 characters, limit 132)

```text
Tells your Home Assistant when you're in a Google Meet call, and whether your camera and microphone are on, so a lamp can show it.
```

## Store listing

**Description.** Plain text, because the store shows no formatting.

```text
Mind the Meeting tells your own Home Assistant when you're in a Google Meet™ call, and whether your camera and microphone are on. A lamp by the door can then tell everybody else.

A closed door can mean that you're in a call, that you're asleep, or that the wind did it.


TRY IT FIRST

Choose "Try it here first" on the page that opens, and start a call. Then open the extensions menu, the puzzle piece beside the address bar, and choose Mind the Meeting. You see whether it noticed your call, your camera and your microphone. Nothing is sent, and it stops when you choose "Stop" or close the browser.


CONNECT IT TO YOUR HOME

You need Home Assistant 2026.3 or newer, free software that controls the lights and devices in a home.

1. Add the extension. Its starting page opens, and shows you how to add Mind the Meeting to Home Assistant too. If somebody else looks after yours, that page has a message you can send them.
2. Home Assistant then opens a page in a new tab, or they send you a link to it. Choose "Connect this computer" there, type any name you like and choose "Connect".

Everybody connects their own computer, and needs no account in Home Assistant for it.


WHAT IT READS AND SENDS

Nothing is read until you connect it or try it, and nothing is sent until you connect it.

Then it looks at Google Meet's page, and tells your own Home Assistant whether you're in a call or about to join one, whether your camera and microphone are on, and the name you typed. It tells us nothing. Everyone who can sign in to that Home Assistant can see it, and it can keep a history.

What it sends is encrypted, even when the address of your Home Assistant starts with http. Others on your network can still see when something is sent, and guess that you're in a call.

Meeting codes, other people's names, chat, sound and pictures are never sent or kept. There are no analytics and no advertising. It stops reading when you disconnect.

Privacy policy, with every detail: https://github.com/brew-lab/mind-the-meeting/blob/main/PRIVACY.md


WHAT IT CAN'T DO

- It can't see calls on your phone, in another browser or in other apps.
- It can't tell that you used the mute switch on your headset.
- It can't always read Meet, because Google can change the page at any time. When Mind the Meeting notices, it says that it can't tell, instead of "off". The guided check shows whether it reads your calls correctly.
- It never mutes, clicks or types anything for you.


Free and open source, under the MIT licence: https://github.com/brew-lab/mind-the-meeting

Google Meet is a trademark of Google LLC. Use of this trademark is subject to Google Permissions. Mind the Meeting is an independent project, not affiliated with or endorsed by Google or Home Assistant.
```

| Field          | Answer                                                                                          |
| -------------- | ----------------------------------------------------------------------------------------------- |
| Category       | Workflow & Planning                                                                             |
| Language       | English                                                                                         |
| Homepage URL   | `https://brew-lab.github.io/mind-the-meeting/`                                                  |
| Support URL    | `https://github.com/brew-lab/mind-the-meeting/issues`                                           |
| Official URL   | None. It needs a website that is verified in Google's Search Console                            |
| Mature content | No                                                                                              |
| Video          | None yet. Optional. One of the whole way, from the invitation to a light, would help a reviewer |

**Pictures**

| What        | Size, PNG                  | File                                                                           |
| ----------- | -------------------------- | ------------------------------------------------------------------------------ |
| Icon        | 128 x 128                  | In the package. `static/icons/128.png`                                         |
| Small tile  | 440 x 280                  | `docs/store/tile-440x280.png`. Extensions without one are shown after the rest |
| Marquee     | 1400 x 560                 | `docs/store/marquee-1400x560.png`. Optional                                    |
| Screenshots | 1280 x 800, square corners | The five `docs/store/screenshot-*.png`, in the order of their numbers          |

`bun scripts/images.ts` draws all of them. The screens in `brand/images/screens/` are photographs of the extension and of a real Home
Assistant, at double size. After a change that shows, take them again.

Real screens of the product. If Google Meet is in a picture, it is a plain and unaltered screenshot of an empty meeting of your own, without
names, faces or a meeting code. No logo of Google, Meet or Home Assistant, and "Google Meet" never larger than our own name.

## Privacy

**Single purpose**

```text
Shows in the user's own Home Assistant whether they are in a Google Meet call, and whether their camera and microphone are on. Before connecting, the user can see the same in the extension's popup.
```

**Reason for `storage`**

```text
Keeps on the user's computer what the extension needs between calls: the addresses of the user's Home Assistant, the open half of its key, the name the user typed, the key that the extension made so that their Home Assistant recognises this browser, whether sending is paused, whether the user is only trying it, the last state that was sent and whether it arrived, whether the starting page was shown, and the report of the last guided check if they ran one. Until the browser closes, it also keeps what each open Meet tab last showed, such as "in a call, camera on", an invitation that the user opened, and which address answered last.
```

**Reason for `alarms`**

```text
Every 30 seconds while the user is in a call, about to join one, or the extension cannot tell, it reads Meet again and repeats the state. When the repeats stop, Home Assistant notices that the browser is gone, and does not go on showing a call that is over. Also tries again when Home Assistant did not answer, and ends a forgotten guided check after an hour.
```

**Reason for `scripting`**

```text
Reads Google Meet only after the user has connected the extension or chosen "Try it here first", and stops when they disconnect or choose "Stop". That is why the script is not in the manifest: it is registered when it is needed, and added to Meet tabs that are already open. During the guided check, which the user starts, a second script in Meet's page notes when Meet opens, switches or stops cameras, microphones, screen sharing, sound and connections, but no sound or pictures. A third passes these notes to the extension. They help to find out why a call is read wrongly, and stay on this computer unless the user shares the report. All scripts are part of the package.
```

**Reason for the host permission `https://meet.google.com/*`**

```text
Reads Google Meet's page, mainly its buttons, to tell whether the user is in a call or about to join one, and whether their camera and microphone are on. This is the purpose of the extension. It also looks at the tab's address, to recognise a meeting, and asks the browser whether the tab is making sound, yes or no, to notice a call that it could not recognise. It does not keep the address. It reads no other website, and it never clicks, mutes or types anything in Meet.
```

**Remote code**

```text
No, I am not using remote code.
```

**Data that is collected.** The question is about what the extension handles, and not only about what we receive. It sends to a server
that the user chose, so tick:

| Box                                 | Tick    | Why                                                                             |
| ----------------------------------- | ------- | ------------------------------------------------------------------------------- |
| Personally identifiable information | **Yes** | The name that the user types, which can be anything                             |
| Website content                     | **Yes** | The state that is read from Meet's page                                         |
| Other user data, from January 2027  | **Yes** | The call status. Use the text below                                             |
| Authentication information          | No      | The key is made by the extension. It is not a password or a sign-in of the user |
| Personal communications             | No      | It reads nothing that people say or write                                       |
| Web history                         | No      | It looks at Meet's address to recognise a meeting. It does not keep or send it  |
| User activity                       | No      | It does not record clicks, keys or the mouse                                    |
| Location, health, financial         | No      |                                                                                 |

If the form has a box **I do not collect any user data**, leave it empty.

Explanation for **Other user data**:

```text
Whether the user is in a Google Meet call or about to join one, whether camera and microphone are on, and when. Sent to the Home Assistant that the user chose, to show it there. The maker receives nothing.
```

**Certifications.** Tick all three. They are true:

- not sold or given to third parties, outside the approved uses;
- not used for anything that has nothing to do with the single purpose;
- not used to judge creditworthiness or for lending.

**Privacy policy URL**

```text
https://github.com/brew-lab/mind-the-meeting/blob/main/PRIVACY.md
```

## Distribution

Free, public, all regions.

## Test instructions

No user name and no password. If the field takes less than the long text, use the short one.

**Long**

```text
Mind the Meeting shows the user's Google Meet status in their own Home Assistant (home automation software that people run at home). You can test it without a Home Assistant.

WITHOUT HOME ASSISTANT
1. Install the extension. Its starting page opens by itself.
2. Choose "Try it here first". Until you do, it reads nothing from Google Meet.
3. Open meet.google.com in the same browser and start a new meeting. You can be alone in it.
4. Open the extensions menu, the puzzle piece beside the address bar, and choose Mind the Meeting. Pin it there, so that its button stays in the toolbar. The popup says "About to join" before you join and "In a call" after that, and shows the camera and the microphone.
5. Turn the camera and the microphone off and on in Meet. If the popup has closed, open it again. It shows the change, usually within a second.
6. Leave the call. After about two seconds the popup says "Not in a call".
7. Choose "Stop" in the popup. It stops reading. Nothing was sent in this mode.
Optional, before you choose "Stop": "Guided check" in the popup goes through the same steps one by one.

WITH HOME ASSISTANT (2026.3 or newer)
Add the integration from https://github.com/brew-lab/mind-the-meeting. Home Assistant then opens a page in a new tab. Choose "Connect this computer", type a name and choose "Connect". The sensors follow the call.

ABOUT externally_connectable
Each person's Home Assistant has its own address, often in the home network, so the addresses cannot be listed. The pattern is limited to one path, the invitation page. Such a page can only ask whether the extension is installed, and open the extension's own window. Nothing is connected or sent before the user sees the address in that window, types a name and chooses "Connect".

ABOUT http
Many home servers have no certificate, so an http address is possible. The extension encrypts every message itself, with the browser's own Web Crypto (ECDH, HKDF, AES-GCM), so that only the server that the user chose can read it. On another network, a device with the same address is asked who it is, and is told no status. Over http, others on the network can still see when messages are sent. The extension says so before connecting, and so does the privacy policy.
```

**Short**

```text
No Home Assistant needed: 1. Install. The starting page opens. 2. Choose "Try it here first". 3. Start a meeting on meet.google.com, alone. 4. Click the puzzle piece beside the address bar, then Mind the Meeting. Turn camera and microphone on and off in Meet: the popup shows it. 5. Choose "Stop". Nothing is sent in this mode. externally_connectable: each Home Assistant has its own address, so only the path is fixed. Such a page can only open our window, which asks the user first.
```

## GitHub's "About"

**Description** (149 characters)

```text
Browser extension and integration that tell your own Home Assistant when you're in a Google Meet call, and whether your camera and microphone are on.
```

**Website:** `https://brew-lab.github.io/mind-the-meeting/`

## More languages later

A translation in `src/_locales` brings the title and the short description into the store by itself. The description and the
screenshots are added for each language in the dashboard. The tiles cannot have a language, which is why they have few words. Keep the
™, and Google's sentence about its trademark, in every language.
