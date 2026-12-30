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

**Short description** (112 characters, limit 132)

```text
Tells your own Home Assistant when you are in a Google Meet call, and whether your camera and microphone are on.
```

## Store listing

**Description.** Plain text, because the store shows no formatting.

```text
Mind the Meeting tells your own Home Assistant when you are in a Google Meet™ call, and whether your camera and microphone are on. A lamp by the door can then tell everybody else.

A closed door does not say why. It may mean that you are busy, that you are asleep, or that the wind did it. Mind the Meeting gives your home the facts, and your home can do something with them.


TRY IT FIRST

You need only this extension to see whether it reads your calls. Choose "Try it here first" on the page that opens, and start a call. Then open the extensions menu, the puzzle piece beside the address bar, and choose Mind the Meeting. It shows whether you are in a call, and whether your camera and microphone are on. Nothing is sent. It ends when you choose "Stop", connect it or close the browser.


TO TELL YOUR HOME

You need Home Assistant 2026.3 or newer, and the free Mind the Meeting integration in it. One person adds that, once.

1. Add the extension. Its starting page opens.
2. Follow that page to add the integration, or to ask the person who looks after such things in your home.
3. Open the link that is shown at the end and choose "Connect this computer". In the window that opens, type your name and choose "Connect".

Each person connects their own computer, and gets sensors of their own. They need no account for that.


WHAT IT READS AND SENDS

It reads nothing until you connect it or try it. Then it reads Meet's page, to see whether you are in a call or about to join one, and whether your camera and microphone are on.

Once you have connected it, it sends that, and the name you typed, to the Home Assistant that you connected it to. It sends nothing to us. Everyone who can sign in there can see it, and a history of it is kept there. What it sends is encrypted, also when the address starts with http. Others on the same network can then still see when it sends, which is during calls and at every change. You are told so before you connect.

It never sends or keeps meeting codes, other people's names, chat, sound or pictures. It has no analytics and no advertising. It stops reading when you disconnect.

Privacy policy: https://github.com/brew-lab/mind-the-meeting/blob/main/PRIVACY.md


WHAT IT CANNOT DO

- It only knows about calls in a tab of this browser. It does not see those on your phone or in other apps.
- It does not notice the mute switch on your headset.
- Meet's page can change at any time. When Mind the Meeting notices that it can no longer read it, it says "unknown", and not "off". A guided check shows, step by step, whether yours is read correctly.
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
| Screenshots | 1280 x 800, square corners | **Still to be made**, one to five, in this order                               |

1. The popup in a call: "In a call", camera on, microphone off. Next to it one line: "Tells your own Home Assistant."
2. The starting page with **Try it here first**.
3. The window that asks before it connects, with the address and what Home Assistant will know.
4. The sensors in Home Assistant.
5. The automation for a light.

Real screens of the product. If Google Meet is in a picture, it is a plain and unaltered screenshot of an empty meeting of your own, without
names, faces or a meeting code. No logo of Google, Meet or Home Assistant, and "Google Meet" never larger than our own name.

## Privacy

**Single purpose**

```text
Shows in the user's own Home Assistant whether they are in a Google Meet call, and whether their camera and microphone are on. Before connecting, the user can see the same in the extension's popup.
```

**Reason for `storage`**

```text
Keeps, on the user's computer, what the extension needs between calls: the addresses of the user's Home Assistant, the open half of its key, the name they typed, a key that the extension made so that their Home Assistant recognises this browser, whether sending is paused, the last state that was sent, and the result of the last guided check if they ran one.
```

**Reason for `alarms`**

```text
Repeats the state every 30 seconds during a call, so that Home Assistant notices when the browser is gone and does not go on showing a call that is over. Also tries again when Home Assistant did not answer, and ends a guided check that was forgotten after an hour.
```

**Reason for `scripting`**

```text
Starts reading Google Meet only after the user has connected the extension or chosen "Try it here first", and stops when they disconnect or choose "Stop". That is why the script is registered when it is needed and is not in the manifest. While the user runs the guided check, a second script notes on this computer when Meet opens, switches or stops cameras, microphones, screen sharing, sound and connections, but no sound or pictures, to find out why a call is read wrongly. If the user ticks a box for it, that script also shows Meet a pretend headset, which only listens. All scripts are part of the package.
```

**Reason for the host permission `https://meet.google.com/*`**

```text
Reads from Google Meet's page, mainly its buttons, whether the user is in a call or about to join one, and whether their camera and microphone are on. This is the purpose of the extension. It also asks the browser whether a Meet tab is making sound, yes or no, to notice a call that it could not recognise. It reads no other website, and it never clicks, mutes or types anything in Meet.
```

**Remote code**

```text
No, I am not using remote code.
```

**Data that is collected.** The question is about what the extension handles, and not only about what we receive. It sends to a server
that the user chose, so tick:

| Box                                 | Tick    | Why                                                                             |
| ----------------------------------- | ------- | ------------------------------------------------------------------------------- |
| Personally identifiable information | **Yes** | The name that the user types                                                    |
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
Mind the Meeting shows the user's Google Meet status in their own Home Assistant (home automation software that people run at home). You do not need a Home Assistant to test it.

WITHOUT HOME ASSISTANT
1. Install the extension. Its starting page opens by itself.
2. Choose "Try it here first", on that page or in the popup. Until you do, it reads nothing from Google Meet.
3. Open meet.google.com in the same browser and start a new meeting. Nobody else has to be in it.
4. Open the extensions menu, the puzzle piece beside the address bar, and choose Mind the Meeting. Pin it there, so that its button stays in the toolbar. The popup says "In the lobby" before you join and "In a call" after that, and shows the camera and the microphone.
5. Turn the camera and the microphone off and on in Meet. The popup follows, usually within a second.
6. Leave the call. After about two seconds the popup says "Not in a call".
7. Choose "Stop" in the popup. It stops reading. Nothing was sent in this mode.
Optional, while trying: "Guided check" in the popup goes through the same steps one by one.

WITH HOME ASSISTANT (2026.3 or newer)
Add the integration from https://github.com/brew-lab/mind-the-meeting. Home Assistant then shows a link. Open it, choose "Connect this computer", type a name and choose "Connect". The sensors follow the call.

ABOUT externally_connectable
Each person's Home Assistant has its own address, often in the home network, so the addresses cannot be listed. The pattern is limited to one path, the invitation page. Such a page can only ask whether the extension is installed and open the extension's own window. Nothing is connected or sent before the user sees the address in that window, types a name and chooses "Connect".

ABOUT http
Many home servers have no certificate, so an http address is possible. The extension encrypts every message itself, with the browser's own Web Crypto (ECDH, HKDF, AES-GCM), so that only the server that the user chose can read it. On another network, a device with the same address gets the question who is there, but no status. Over http, others on the network can still see when messages are sent. The extension says so before connecting, and so does the privacy policy.
```

**Short**

```text
No Home Assistant needed: 1. Install. The starting page opens. 2. Choose "Try it here first". 3. Start a meeting on meet.google.com, alone. 4. Click the puzzle piece beside the address bar, then Mind the Meeting. Turn camera and microphone on and off in Meet: the popup follows. 5. Choose "Stop". Nothing is sent in this mode. externally_connectable: each Home Assistant has its own address, so only the path is fixed. Such a page can only open our window, which asks the user first.
```

## GitHub's "About"

**Description** (150 characters)

```text
Browser extension and integration that tell your own Home Assistant when you are in a Google Meet call, and whether your camera and microphone are on.
```

**Website:** `https://brew-lab.github.io/mind-the-meeting/`

## More languages later

A translation in `src/_locales` brings the title and the short description into the store by itself. The description and the
screenshots are added for each language in the dashboard. The tiles cannot have a language, which is why they have few words. Keep the
™, and Google's sentence about its trademark, in every language.
